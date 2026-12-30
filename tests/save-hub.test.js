// Runs the real database script on a real Postgres engine, set up like the live tables.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, beforeEach, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const script = readFileSync(new URL('../supabase/migrations/20261229000000_protect_family_data.sql', import.meta.url), 'utf8')
const weekScript = readFileSync(new URL('../supabase/migrations/20261231000000_week_start.sql', import.meta.url), 'utf8')
const ME = '00000000-0000-4000-8000-000000000001'
const THEM = '00000000-0000-4000-8000-000000000002'
const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const db = new PGlite()

const tables = (onDelete) => `
  reset role;
  drop schema public cascade; create schema public;
  drop schema if exists auth cascade; create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  do $$ begin create role anon; create role authenticated; exception when duplicate_object then null; end $$;
  grant usage on schema auth, public to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
  create table hubs (id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users, family_name text not null,
    created_at timestamptz not null default now(), weather_location text);
  create table hub_members (id uuid primary key default gen_random_uuid(), hub_id uuid not null references hubs, name text not null,
    color text not null, avatar text not null, created_at timestamptz not null default now());
  create table tasks (id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), hub_id uuid references hubs,
    title text not null, is_recurring bool, is_completed bool default false, assigned_to uuid references hub_members ${onDelete}, frequency text);
  insert into auth.users values ('${ME}'), ('${THEM}');`

const start = async (onDelete = '', before = '') => {
  await db.exec(tables(onDelete) + before)
  await db.exec(script)
  await db.exec(weekScript)
}
const as = async (user, role = 'authenticated') => {
  await db.exec(`reset role; select set_config('test.uid', '${user ?? ''}', false); set role ${role};`)
}
const save = async (members, removed = [], family = 'Rivera', user = ME) => {
  await as(user)
  try {
    return (await db.query('select save_hub($1, $2, $3, $4) as id', [family, 'Atlanta, GA', JSON.stringify(members), removed])).rows[0].id
  } finally {
    await db.exec('reset role')
  }
}
const rows = async (sql) => (await db.query(sql)).rows
const names = async () => (await rows('select name from hub_members order by created_at, id')).map((r) => r.name)
const person = (n, name, more = {}) => ({ id: id(n), name, color: '#336699', avatar: '🦊', is_new: true, ...more })

beforeEach(() => start())
after(() => db.close())

test('sets up a hub with its members in the order they were typed', async () => {
  await save([person(3, 'Maya'), person(1, 'Leo'), person(2, 'Ava')])
  assert.deepEqual(await names(), ['Maya', 'Leo', 'Ava'])
})

test('saving again keeps every id, so tasks keep their person', async () => {
  const hub = await save([person(1, 'Maya'), person(2, 'Leo')])
  await db.query('insert into tasks (hub_id, title, assigned_to) values ($1, $2, $3)', [hub, 'Bins', id(2)])
  assert.equal(await save([person(1, 'Maya', { is_new: false }), person(2, 'Leonardo', { is_new: false })], [], 'The Riveras'), hub)
  assert.deepEqual(await names(), ['Maya', 'Leonardo'])
  assert.equal((await rows('select assigned_to from tasks'))[0].assigned_to, id(2))
  assert.equal((await rows('select family_name from hubs'))[0].family_name, 'The Riveras')
})

for (const rule of ['', 'on delete set null', 'on delete cascade']) {
  test(`removing someone keeps their tasks, unassigned (foreign key: ${rule || 'no action'})`, async () => {
    await start(rule)
    const hub = await save([person(1, 'Maya'), person(2, 'Leo')])
    await db.query('insert into tasks (hub_id, title, assigned_to) values ($1, $2, $3)', [hub, 'Bins', id(2)])
    await save([person(1, 'Maya', { is_new: false })], [id(2)])
    assert.deepEqual(await names(), ['Maya'])
    assert.deepEqual(await rows('select title, assigned_to from tasks'), [{ title: 'Bins', assigned_to: null }])
  })
}

test('a bad row undoes the whole save', async () => {
  await save([person(1, 'Maya'), person(2, 'Leo')])
  await assert.rejects(save([person(1, 'Changed', { is_new: false }), person(3, '  ')], [id(2)], 'Changed'))
  assert.deepEqual(await names(), ['Maya', 'Leo'])
  assert.equal((await rows('select family_name from hubs'))[0].family_name, 'Rivera')
})

test('refuses blank and malformed input', async () => {
  await assert.rejects(save([], [], '   '))
  await assert.rejects(save([], [], null))
  for (const members of [{}, 'x', 5, null, [null], ['x'], [[]], [{ ...person(1, 'Maya'), name: null }], [{ ...person(1, 'Maya'), id: 'nope' }]]) {
    await assert.rejects(save(members), JSON.stringify(members))
  }
  assert.equal((await rows('select * from hubs')).length, 0)
})

test('sending the same new person twice adds them once', async () => {
  await save([person(1, 'Maya')])
  await save([person(1, 'Maya')])
  assert.deepEqual(await names(), ['Maya'])
})

test('a screen with an old copy of the form cannot drop or revive people', async () => {
  await save([person(1, 'Maya'), person(2, 'Leo')])
  await save([person(1, 'Maya', { is_new: false }), person(3, 'Ava')], [id(2)]) // the first screen
  await save([person(1, 'Maya', { is_new: false }), person(2, 'Leo', { is_new: false })]) // the older one
  assert.deepEqual(await names(), ['Maya', 'Ava'])
})

test('missing colors and avatars get a default', async () => {
  await save([person(1, 'Maya', { color: 'red;x', avatar: ' ' })])
  assert.deepEqual(await rows('select color, avatar from hub_members'), [{ color: '#4a82a6', avatar: '👤' }])
})

test('cannot change, take or remove another family’s people', async () => {
  await save([person(9, 'Theirs')], [], 'Theirs', THEM)
  await save([person(9, 'Taken'), person(1, 'Maya')], [id(9)])
  await save([person(9, 'Taken', { is_new: false })])
  assert.deepEqual(await rows(`select m.name, h.owner_id from hub_members m join hubs h on h.id = m.hub_id where m.id = '${id(9)}'`), [{ name: 'Theirs', owner_id: THEM }])
})

test('needs someone signed in', async () => {
  await assert.rejects(save([], [], 'Rivera', null), /sign in/i)
  await as(ME, 'anon')
  await assert.rejects(db.query("select save_hub('x', 'y', '[]', '{}')"), /permission denied/)
})

test('an account cannot have two hubs, and the script stops before changing anything if one does', async () => {
  await save([])
  await assert.rejects(db.query('insert into hubs (owner_id, family_name) values ($1, $2)', [ME, 'Second']))
  const two = `insert into hubs (owner_id, family_name) values ('${ME}', 'One'), ('${ME}', 'Two');`
  await assert.rejects(start('', two), /more than one hub/)
  await db.exec('rollback')
  assert.equal((await rows("select 1 from information_schema.columns where table_name = 'tasks' and column_name = 'completed_at'")).length, 0)
  assert.equal((await rows('select * from hubs')).length, 2)
})

test('checking a task records when, including when an old check is renewed', async () => {
  const hub = await save([])
  await db.query("insert into tasks (hub_id, title, frequency) values ($1, 'Dog', 'daily')", [hub])
  const at = async () => (await rows('select completed_at from tasks'))[0].completed_at
  assert.equal(await at(), null)
  await db.exec('update tasks set is_completed = true')
  assert.ok(await at())
  await db.exec("update tasks set completed_at = '2020-01-01'")
  await db.exec("update tasks set title = 'Feed the dog'")
  assert.equal((await at()).getUTCFullYear(), 2020)
  await db.exec('update tasks set is_completed = true')
  assert.ok((await at()).getUTCFullYear() > 2020)
  await db.exec('update tasks set is_completed = false')
  assert.equal(await at(), null)
})

test('running the script again is harmless, and tasks already checked get a time', async () => {
  await start('', `insert into hubs (id, owner_id, family_name) values ('${id(50)}', '${ME}', 'Rivera'); insert into tasks (hub_id, title, is_completed) values ('${id(50)}', 'Old', true);`)
  const first = (await rows('select completed_at from tasks'))[0].completed_at
  assert.ok(first)
  await db.exec(script)
  assert.deepEqual((await rows('select completed_at from tasks'))[0].completed_at, first)
})

test('the week start is saved, kept when it is not sent, and checked', async () => {
  const send = async (week) => {
    await as(ME)
    try { await db.query(`select save_hub(p_family_name => 'Rivera', p_weather_location => '', p_members => '[]'${week === undefined ? '' : `, p_week_starts_on => ${week}::smallint`})`) } finally { await db.exec('reset role') }
    return (await rows('select week_starts_on from hubs'))[0].week_starts_on
  }
  assert.equal(await send(), 0)
  assert.equal(await send(1), 1)
  assert.equal(await send(), 1) // the previous app, still open on another screen
  await assert.rejects(send(3), /week_starts_on/)
  await db.exec(weekScript)
  assert.equal(await send(), 1)
})
