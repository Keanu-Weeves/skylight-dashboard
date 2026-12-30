// Runs every database script in order, then checks that connected Google accounts and calendars stay inside their family.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { after, before, beforeEach, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const folder = new URL('../supabase/migrations/', import.meta.url)
const NAME = '20270102000000_shared_calendars.sql'
const read = (name) => readFileSync(new URL(name, folder), 'utf8')
const script = read(NAME)
const earlier = readdirSync(folder).sort().filter((name) => name < NAME).map(read)
const uuid = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [OWNER, ADULT, OTHER, NOBODY] = [1, 2, 3, 4].map((n) => uuid(1, n))
const [HOME, THEIRS] = [uuid(2, 1), uuid(2, 2)]
const [MAYA, SAM] = [uuid(3, 1), uuid(3, 2)]
const db = new PGlite()
const rows = async (sql, values) => (await db.query(sql, values)).rows
async function as(user, run) {
  await db.exec(`reset role; select set_config('test.uid', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`)
  try { return await run() } finally { await db.exec('reset role') }
}
const add = (user, google = 'g1', { secret = 'sealed', onlyNew = false } = {}) => as(user, async () => (await rows(
  'select add_google_account($1, $2, $3, $4, $5, $6) as id', [google, `${google}@test`, secret, `${google}@test`, 'Main', onlyNew],
))[0].id)
const accounts = () => rows('select google_id, secret, hub_id from google_accounts order by hub_id, google_id')
const calendars = () => rows('select google_calendar_id, hub_id, person_id from shared_calendars order by hub_id, google_calendar_id')

before(async () => {
  await db.exec(`
    reset role;
    drop schema if exists private cascade;
    drop schema public cascade; create schema public;
    drop schema if exists auth cascade; create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    do $$ begin create role anon; create role authenticated; exception when duplicate_object then null; end $$;
    grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated; -- as Supabase does
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    create table hubs (id uuid primary key default gen_random_uuid(), owner_id uuid not null, family_name text not null, created_at timestamptz not null default now(), weather_location text);
    create table hub_members (id uuid primary key default gen_random_uuid(), hub_id uuid not null references hubs, name text not null, color text not null, avatar text not null, created_at timestamptz not null default now());
    create table tasks (id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), hub_id uuid references hubs, title text not null, is_completed bool default false, assigned_to uuid references hub_members, frequency text);
    create table meals (id uuid primary key default gen_random_uuid(), created_at timestamptz default now(), hub_id uuid references hubs, day_of_week text not null, title text not null, emoji text);
    create table groceries (id uuid primary key default gen_random_uuid(), created_at timestamptz default now(), hub_id uuid references hubs, item_name text not null, category text, is_checked bool default false);
    alter table hubs enable row level security; alter table hub_members enable row level security;
    create policy "Anyone can read" on hubs for select using (true);
    create policy "Owners" on hubs for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
    create policy "Too open" on hub_members for all to public using (true) with check (true);
    insert into auth.users values ('${OWNER}'), ('${ADULT}'), ('${OTHER}'), ('${NOBODY}');
    insert into hubs (id, owner_id, family_name) values ('${HOME}', '${OWNER}', 'Rivera'), ('${THEIRS}', '${OTHER}', 'Other');
    insert into hub_members (id, hub_id, name, color, avatar) values ('${MAYA}', '${HOME}', 'Maya', '#336699', 'x'), ('${SAM}', '${THEIRS}', 'Sam', '#336699', 'x');
    insert into tasks (hub_id, title) values ('${HOME}', 'Ours'), ('${THEIRS}', 'Theirs'), (null, 'Lost');
    insert into meals (hub_id, title, day_of_week) values ('${HOME}', 'Ours', 'Mon'), ('${THEIRS}', 'Theirs', 'Mon');
    insert into groceries (hub_id, item_name) values ('${HOME}', 'Ours'), ('${THEIRS}', 'Theirs');
  `)
  for (const sql of earlier) await db.exec(sql)
  await db.exec(script)
  await db.exec(`insert into hub_accounts values ('${ADULT}', '${HOME}', 'adult')`)
})
beforeEach(() => db.exec('reset role; delete from google_accounts'))
after(() => db.close())

test('connecting saves the account with its main calendar, once', async () => {
  const id = await add(OWNER)
  assert.equal(await add(ADULT, 'g1', { secret: 'newer' }), id)
  assert.deepEqual(await accounts(), [{ google_id: 'g1', secret: 'newer', hub_id: HOME }])
  assert.equal((await calendars()).length, 1)
})

test('reconnecting does not bring back a calendar someone stopped sharing', async () => {
  await add(OWNER)
  await db.exec('delete from shared_calendars')
  await add(OWNER, 'g1', { secret: 'newer' })
  assert.equal((await calendars()).length, 0)
})

test('disconnecting forgets everything, and signing in does not undo it', async () => {
  const id = await add(OWNER)
  assert.equal(await as(ADULT, async () => (await rows('select disconnect_google_account($1) as s', [id]))[0].s), 'sealed')
  assert.deepEqual(await accounts(), [{ google_id: 'g1', secret: null, hub_id: HOME }])
  assert.equal((await calendars()).length, 0)
  assert.equal(await add(OWNER, 'g1', { onlyNew: true }), null)
  assert.equal((await accounts())[0].secret, null)
  assert.equal(await add(OWNER), id) // choosing Connect does
  assert.equal((await calendars()).length, 1)
})

test('signing in adds a new account, and renews one that is connected', async () => {
  const id = await add(OWNER, 'g1', { onlyNew: true })
  assert.ok(id)
  assert.equal(await add(OWNER, 'g1', { onlyNew: true, secret: 'newer' }), id)
  assert.equal((await accounts())[0].secret, 'newer')
})

test('two families can connect the same Google account without sharing anything', async () => {
  const [mine, theirs] = [await add(OWNER), await add(OTHER, 'g1', { secret: 'theirs' })]
  assert.notEqual(mine, theirs)
  await as(OTHER, async () => {
    for (const table of ['google_accounts', 'shared_calendars']) assert.deepEqual((await rows(`select hub_id from ${table}`)).map((r) => r.hub_id), [THEIRS])
    assert.equal((await rows('select disconnect_google_account($1) as s', [mine]))[0].s, null)
    assert.equal((await db.query(`update google_accounts set secret = 'x' where id = '${mine}'`)).affectedRows, 0)
    assert.equal((await db.query(`delete from shared_calendars where account_id = '${mine}'`)).affectedRows, 0)
    const share = (hub) => db.query(`insert into shared_calendars (hub_id, account_id, google_calendar_id, name) values ('${hub}', '${mine}', 'x', 'x')`)
    await assert.rejects(share(HOME), /row-level security/)
    await assert.rejects(share(THEIRS), /foreign key/) // their own family with someone else's account
    await assert.rejects(db.query(`update shared_calendars set hub_id = '${HOME}'`), /row-level security|foreign key/)
  })
  assert.equal((await accounts()).find((a) => a.hub_id === HOME).secret, 'sealed')
  assert.equal((await calendars()).length, 2)
})

test('strangers and people without a family get nothing', async () => {
  await add(OWNER)
  await as(null, async () => {
    for (const table of ['google_accounts', 'shared_calendars']) await assert.rejects(db.query(`select * from ${table}`), /permission denied/)
    await assert.rejects(db.query(`select disconnect_google_account('${uuid(9, 9)}')`), /permission denied/)
  })
  await assert.rejects(add(null), /permission denied/)
  await as(NOBODY, async () => assert.equal((await rows('select * from google_accounts')).length, 0))
  await assert.rejects(add(NOBODY), /Set up your family/)
})

test('a calendar belongs to someone in the family, and outlives them', async () => {
  await add(OWNER)
  await as(OWNER, async () => {
    await assert.rejects(db.query(`update shared_calendars set person_id = '${SAM}'`), /not in this family/)
    await assert.rejects(db.query(`update shared_calendars set detail = 'everything'`), /check constraint/)
    await db.query(`update shared_calendars set person_id = '${MAYA}'`)
    await db.query(`select save_hub('Rivera', '', '[]', array['${MAYA}']::uuid[], null, '${HOME}')`)
  })
  assert.equal((await calendars())[0].person_id, null)
})

test('running it again keeps everything, and the result tells the truth', async () => {
  await add(OWNER)
  const result = (await db.exec(script)).at(-1).rows
  assert.ok(result.length === 3 && result.every((r) => r.ok))
  assert.deepEqual([(await accounts()).length, (await calendars()).length], [1, 1])
  await db.exec('grant select on google_accounts to anon')
  assert.ok((await db.exec(script.slice(script.lastIndexOf('commit;') + 7))).at(-1).rows.some((r) => !r.ok))
  await db.exec(script)
})
