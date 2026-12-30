// Runs every database script in order on a real Postgres engine, then tries to reach one family's data from another.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { after, beforeEach, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const folder = new URL('../supabase/migrations/', import.meta.url)
const NAME = '20270101000000_family_accounts.sql'
const script = readFileSync(new URL(NAME, folder), 'utf8')
const earlier = readdirSync(folder).sort().filter((name) => name < NAME).map((name) => readFileSync(new URL(name, folder), 'utf8'))
const uuid = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [OWNER, ADULT, OTHER, NOBODY] = [1, 2, 3, 4].map((n) => uuid(1, n))
const [HOME, THEIRS] = [uuid(2, 1), uuid(2, 2)]
const [MAYA, SAM] = [uuid(3, 1), uuid(3, 2)]
const LISTS = ['tasks', 'meals', 'groceries', 'saved_meals', 'task_history']
const ALL = ['hubs', 'hub_members', 'hub_accounts', ...LISTS]
const db = new PGlite()
const rows = async (sql, values) => (await db.query(sql, values)).rows
const count = async (sql) => (await db.query(sql)).affectedRows

const admin = () => db.exec('reset role')
/** Runs something as one signed-in person, or as a stranger if there's nobody. */
async function as(user, run) {
  await db.exec(`reset role; select set_config('test.uid', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`)
  try { return await run() } finally { await admin() }
}
const newRow = (table, hub) => ({
  tasks: `insert into tasks (hub_id, title) values ('${hub}', 'New')`,
  meals: `insert into meals (hub_id, title, day_of_week) values ('${hub}', 'New', 'Mon')`,
  groceries: `insert into groceries (hub_id, item_name) values ('${hub}', 'New')`,
  saved_meals: `insert into saved_meals (hub_id, title) values ('${hub}', 'New')`,
  task_history: `insert into task_history (hub_id, task_id, title) values ('${hub}', gen_random_uuid(), 'New')`,
}[table])
const person = (id, name, is_new = false) => ({ id, name, color: '#336699', avatar: 'x', is_new })
const save = (user, { family = 'Rivera', members = [], removed = [], hub } = {}) => as(user, async () => (await rows(
  `select save_hub(p_family_name => $1, p_weather_location => 'Atlanta, GA', p_members => $2, p_removed_ids => $3${hub === undefined ? '' : `, p_hub_id => ${hub ? `'${hub}'` : 'null'}`}) as id`,
  [family, JSON.stringify(members), removed],
))[0].id)
const addAdult = (user = ADULT, hub = HOME) => db.exec(`insert into hub_accounts (user_id, hub_id, role) values ('${user}', '${hub}', 'adult')`)

async function start(extra = '') {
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
  await db.exec(`
    insert into saved_meals (hub_id, title) values ('${HOME}', 'Ours'), ('${THEIRS}', 'Theirs');
    insert into task_history (hub_id, task_id, title) values ('${HOME}', gen_random_uuid(), 'Ours'), ('${THEIRS}', gen_random_uuid(), 'Theirs');
  ` + extra)
}
const upgrade = async () => (await db.exec(script)).at(-1).rows

beforeEach(async () => { await start(); await upgrade() })
after(() => db.close())

test('each family keeps everything, and its owner keeps access', async () => {
  assert.deepEqual(await rows('select user_id, hub_id, role from hub_accounts order by user_id'), [
    { user_id: OWNER, hub_id: HOME, role: 'owner' }, { user_id: OTHER, hub_id: THEIRS, role: 'owner' },
  ])
  assert.equal((await rows('select * from tasks')).length, 3)
  for (const [user, hub] of [[OWNER, HOME], [OTHER, THEIRS]]) {
    await as(user, async () => {
      assert.deepEqual((await rows('select id from hubs')).map((r) => r.id), [hub])
      for (const table of ALL.slice(1)) assert.deepEqual([...new Set((await rows(`select hub_id from ${table}`)).map((r) => r.hub_id))], [hub], table)
      // The app that's live today asks this way
      assert.equal((await rows(`select * from hubs where owner_id = '${user}'`)).length, 1)
    })
  }
})

for (const table of LISTS) test(`${table}: owner and adult share it, and no other family can touch it`, async () => {
  await addAdult()
  for (const user of [OWNER, ADULT]) await as(user, async () => {
    assert.equal(await count(newRow(table, HOME)), 1)
    assert.ok(await count(`update ${table} set hub_id = hub_id`) >= 2)
    assert.equal(await count(`update ${table} set hub_id = hub_id where hub_id is distinct from '${HOME}'`), 0)
    assert.equal(await count(`delete from ${table} where hub_id = '${THEIRS}'`), 0)
    await assert.rejects(db.query(newRow(table, THEIRS)), /row-level security/)
    await assert.rejects(db.query(`update ${table} set hub_id = '${THEIRS}'`), /row-level security/) // giving rows away
    if (table !== 'task_history' && table !== 'saved_meals') await assert.rejects(db.query(`update ${table} set hub_id = null`), /row-level security/)
    assert.equal(await count(`delete from ${table} where hub_id = '${HOME}' and ${table === 'groceries' ? 'item_name' : 'title'} = 'New'`), 1)
  })
  assert.equal((await rows(`select * from ${table} where hub_id = '${THEIRS}'`)).length, 1)
})

test('someone signed in without a family sees nothing and can add nothing', async () => {
  await as(NOBODY, async () => {
    for (const table of ALL) assert.equal((await rows(`select * from ${table}`)).length, 0, table)
    for (const table of LISTS) await assert.rejects(db.query(newRow(table, HOME)), /row-level security/)
  })
})

test('strangers are refused everywhere', async () => {
  await as(null, async () => {
    for (const table of ALL) await assert.rejects(db.query(`select * from ${table}`), /permission denied/, table)
    await assert.rejects(db.query('select * from private.my_hubs()'), /permission denied/)
    await assert.rejects(db.query(`select save_hub('x', 'y', '[]')`), /permission denied/)
  })
})

test('nobody can let themselves into a family, change their role or take a family over', async () => {
  await addAdult()
  const attempts = [
    `insert into hub_accounts (user_id, hub_id, role) values ('${NOBODY}', '${HOME}', 'adult')`,
    `update hub_accounts set role = 'owner'`, `update hub_accounts set hub_id = '${THEIRS}'`, 'delete from hub_accounts', 'truncate hub_accounts',
    `update hubs set owner_id = '${ADULT}'`, `insert into hubs (owner_id, family_name) values ('${NOBODY}', 'x')`, 'delete from hubs',
    `insert into hub_members (hub_id, name, color, avatar) values ('${HOME}', 'x', 'x', 'x')`, `update hub_members set hub_id = '${THEIRS}'`, 'delete from hub_members',
  ]
  for (const user of [NOBODY, ADULT, OTHER, OWNER]) for (const sql of attempts) await assert.rejects(as(user, () => db.query(sql)), /permission denied/, sql)
})

test('a policy that opens a table by mistake still shows no other family', async () => {
  for (const table of ALL) await db.exec(`create policy "Oops" on ${table} for all to public using (true) with check (true)`)
  await as(OWNER, async () => {
    for (const table of ALL.slice(1)) assert.ok((await rows(`select hub_id from ${table}`)).every((r) => r.hub_id === HOME), table)
    assert.equal((await rows('select * from hubs')).length, 1)
    await assert.rejects(db.query(newRow('tasks', THEIRS)), /row-level security/)
  })
})

test('access ends the moment someone is taken out of a family', async () => {
  await addAdult()
  assert.equal(await as(ADULT, async () => (await rows('select * from tasks')).length), 1)
  await db.exec(`delete from hub_accounts where user_id = '${ADULT}'`)
  await as(ADULT, async () => { for (const table of ALL) assert.equal((await rows(`select * from ${table}`)).length, 0, table) })
})

test('one account, one family, one owner', async () => {
  await addAdult()
  await assert.rejects(addAdult(ADULT, THEIRS), /duplicate key/)
  await assert.rejects(db.exec(`insert into hub_accounts values ('${NOBODY}', '${HOME}', 'owner')`), /duplicate key/)
  await assert.rejects(db.exec(`insert into hub_accounts values ('${NOBODY}', '${HOME}', 'boss')`), /check constraint/)
  await assert.rejects(db.exec(`insert into hub_accounts values ('${uuid(9, 9)}', '${HOME}', 'adult')`), /foreign key/)
})

test('deleting an account or a family takes its access with it', async () => {
  await addAdult()
  await db.exec(`delete from auth.users where id = '${ADULT}'`)
  assert.equal((await rows('select * from hub_accounts')).length, 2)
  await db.exec(`delete from tasks; delete from meals; delete from groceries; delete from hub_members; delete from hubs where id = '${THEIRS}'`)
  assert.deepEqual((await rows('select user_id from hub_accounts')).map((r) => r.user_id), [OWNER])
})

// --- Saving settings ---
test('an adult saves the shared family, and never starts a second one', async () => {
  await addAdult()
  assert.equal(await save(ADULT, { family: 'The Riveras', members: [person(MAYA, 'May')], hub: HOME }), HOME)
  assert.deepEqual(await rows('select family_name, owner_id from hubs order by id'), [{ family_name: 'The Riveras', owner_id: OWNER }, { family_name: 'Other', owner_id: OTHER }])
  assert.equal((await rows(`select name from hub_members where id = '${MAYA}'`))[0].name, 'May')
  assert.equal((await rows('select * from hub_accounts')).length, 3)
})

test('a new account starts its own family, and repeating the first save is harmless', async () => {
  const mine = { family: 'New', members: [person(uuid(3, 9), 'Ana', true)] }
  const hub = await save(NOBODY, mine)
  assert.equal(await save(NOBODY, mine), hub) // the first answer was lost
  assert.equal(await save(NOBODY, { ...mine, hub: null }), hub)
  assert.deepEqual(await rows(`select hub_id, role from hub_accounts where user_id = '${NOBODY}'`), [{ hub_id: hub, role: 'owner' }])
  assert.equal((await rows(`select * from hub_members where hub_id = '${hub}'`)).length, 1)
  await as(NOBODY, async () => assert.equal((await rows('select * from hub_members')).length, 1))
})

test('a setup screen left open cannot overwrite a family that was joined since', async () => {
  await addAdult()
  await assert.rejects(save(ADULT, { family: 'Oops' }), /already belong/)
  assert.equal((await rows(`select family_name from hubs where id = '${HOME}'`))[0].family_name, 'Rivera')
})

test('a Settings screen left open after leaving a family saves nothing', async () => {
  await addAdult()
  await db.exec(`delete from hub_accounts where user_id = '${ADULT}'`)
  await assert.rejects(save(ADULT, { family: 'Oops', hub: HOME }), /no longer belong/)
  await assert.rejects(save(OTHER, { family: 'Oops', hub: HOME }), /no longer belong/)
  await assert.rejects(save(NOBODY, { family: 'Oops', hub: uuid(9, 9) }), /no longer belong/)
  assert.deepEqual((await rows('select family_name from hubs order by id')).map((r) => r.family_name), ['Rivera', 'Other'])
})

test('an owner who was taken out does not get back in by saving', async () => {
  await db.exec(`delete from hub_accounts where user_id = '${OWNER}'`)
  await assert.rejects(save(OWNER), /no longer belong/)
  assert.equal((await rows('select * from hub_accounts')).length, 1)
})

test('saving cannot change, take or remove another family’s people', async () => {
  await save(OWNER, { members: [person(SAM, 'Taken', true)], removed: [SAM], hub: HOME })
  await save(OWNER, { members: [person(SAM, 'Taken')], hub: HOME })
  assert.deepEqual(await rows(`select name, hub_id from hub_members where id = '${SAM}'`), [{ name: 'Sam', hub_id: THEIRS }])
})

test('a refused save leaves no half-made family', async () => {
  for (const bad of [{ family: ' ' }, { members: {} }, { members: [null] }, { members: [person(uuid(3, 9), ' ', true)] }]) await assert.rejects(save(NOBODY, bad))
  assert.equal((await rows('select * from hubs')).length, 2)
  assert.equal((await rows('select * from hub_accounts')).length, 2)
})

test('checking off a task still keeps its history, for an adult too', async () => {
  await addAdult()
  await as(ADULT, () => db.exec(`update tasks set is_completed = true where title = 'Ours'`))
  assert.equal((await rows(`select * from task_history where hub_id = '${HOME}'`)).length, 2)
})

test('a task or meal cannot be given to someone in another family', async () => {
  await as(OWNER, async () => {
    await assert.rejects(db.query(`insert into tasks (hub_id, title, assigned_to) values ('${HOME}', 'x', '${SAM}')`), /not in this family/)
    await assert.rejects(db.query(`insert into tasks (hub_id, title, assigned_to) values ('${HOME}', 'x', '${uuid(9, 9)}')`), /not in this family/)
    await assert.rejects(db.query(`update tasks set assigned_to = '${SAM}'`), /not in this family/)
    await assert.rejects(db.query(`update meals set cook_id = '${SAM}'`), /not in this family/)
    assert.equal(await count(`update tasks set assigned_to = '${MAYA}', is_completed = true`), 1)
    assert.equal(await count(`update meals set cook_id = '${MAYA}'`), 1)
  })
  await save(OWNER, { removed: [MAYA], hub: HOME })
  assert.deepEqual(await rows(`select assigned_to from tasks where hub_id = '${HOME}'`), [{ assigned_to: null }])
  assert.deepEqual(await rows(`select cook_id from meals where hub_id = '${HOME}'`), [{ cook_id: null }])
})

test('a task that already points at the wrong person can still be finished and edited', async () => {
  await start(`update tasks set assigned_to = '${SAM}' where title = 'Ours'`)
  await upgrade()
  await as(OWNER, async () => {
    assert.equal(await count(`update tasks set is_completed = true where title = 'Ours'`), 1)
    assert.equal(await count(`update tasks set title = 'Ours still', assigned_to = '${SAM}' where title = 'Ours'`), 1)
    assert.equal(await count(`update tasks set assigned_to = null where title = 'Ours still'`), 1)
  })
})

test('a family made by any other route still has its owner', async () => {
  await db.exec(`insert into hubs (owner_id, family_name) values ('${NOBODY}', 'By hand')`)
  assert.equal(await as(NOBODY, async () => (await rows('select * from hubs')).length), 1)
  await addAdult()
  await assert.rejects(db.exec(`insert into hubs (owner_id, family_name) values ('${ADULT}', 'Second')`), /duplicate key/) // already in a family
  assert.equal((await rows('select * from hubs')).length, 3)
})

// --- Running the script ---
test('running it again changes nothing, and does not let anyone back in', async () => {
  await addAdult()
  const before = await rows('select * from hub_accounts order by user_id')
  await upgrade()
  assert.deepEqual(await rows('select * from hub_accounts order by user_id'), before)
  await db.exec(`update hub_accounts set role = 'adult' where user_id = '${OWNER}'; update hub_accounts set role = 'owner' where user_id = '${ADULT}'; delete from hub_accounts where user_id = '${OWNER}'`)
  await upgrade()
  assert.deepEqual((await rows(`select user_id from hub_accounts where hub_id = '${HOME}'`)).map((r) => r.user_id), [ADULT])
})

test('a family whose account was deleted does not stop the script', async () => {
  await start(`delete from auth.users where id = '${OTHER}'`)
  assert.ok((await upgrade()).every((r) => r.ok))
  assert.equal((await rows('select * from hub_accounts')).length, 1)
})

test('it stops with nothing changed if an earlier script is missing', async () => {
  await start('drop table saved_meals')
  await assert.rejects(upgrade(), /earlier scripts/)
  await db.exec('rollback')
  assert.equal((await rows(`select to_regclass('public.hub_accounts') as t`))[0].t, null)
  assert.equal((await rows(`select 1 from pg_policies where policyname = 'Too open'`)).length, 1)
})

test('the result at the end tells the truth', async () => {
  const wrong = async () => (await upgrade()).filter((r) => !r.ok).map((r) => r.check)
  assert.deepEqual(await wrong(), [])
  await db.exec('create table diary (id int)')
  await db.exec('create view all_tasks as select * from tasks; create view safe with (security_invoker = true) as select * from tasks; create materialized view copy as select * from tasks')
  await db.exec('create table internal (id int); revoke all on internal from anon, authenticated') // nobody can reach it
  assert.deepEqual(await wrong(), ['No other table or view is open: all_tasks, copy, diary'])
  await db.exec('alter table diary enable row level security; drop view all_tasks; drop materialized view copy')
  // Its last statement alone, so the script can't repair these first
  const check = script.slice(script.lastIndexOf('commit;') + 7)
  const after = async (sql) => { await db.exec(sql); return (await db.exec(check)).at(-1).rows.filter((r) => !r.ok).length }
  assert.equal(await after('select 1'), 0)
  assert.ok(await after('alter table tasks disable row level security'))
  await upgrade()
  assert.ok(await after('grant select on meals to anon'))
  await upgrade()
  assert.ok(await after('grant insert on hub_accounts to authenticated'))
  await upgrade()
  assert.ok(await after(`delete from hub_accounts where hub_id = '${THEIRS}'`))
})
