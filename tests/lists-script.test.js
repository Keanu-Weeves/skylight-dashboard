// Runs both database scripts on a real Postgres engine, with the tables set up like the live ones.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, beforeEach, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const read = (name) => readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
const first = read('20261229000000_protect_family_data.sql')
const script = read('20261230000000_tasks_and_kitchen.sql')
const ME = '00000000-0000-4000-8000-000000000001'
const THEM = '00000000-0000-4000-8000-000000000002'
const HUB = '20000000-0000-4000-8000-000000000001'
const THEIRS = '20000000-0000-4000-8000-000000000002'
const MAYA = '10000000-0000-4000-8000-000000000001'
const db = new PGlite()
const rows = async (sql, values) => (await db.query(sql, values)).rows
const mine = (table) => `create policy mine on ${table} to authenticated using (hub_id in (select id from hubs where owner_id = auth.uid()));`

beforeEach(async () => {
  await db.exec(`
    reset role;
    drop schema public cascade; create schema public;
    drop schema if exists auth cascade; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    do $$ begin create role anon; create role authenticated; exception when duplicate_object then null; end $$;
    grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    create table hubs (id uuid primary key default gen_random_uuid(), owner_id uuid not null, family_name text not null, created_at timestamptz not null default now(), weather_location text);
    create table hub_members (id uuid primary key default gen_random_uuid(), hub_id uuid not null references hubs, name text not null, color text not null, avatar text not null, created_at timestamptz not null default now());
    create table tasks (id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), hub_id uuid references hubs, title text not null, is_completed bool default false, assigned_to uuid references hub_members, frequency text);
    create table meals (id uuid primary key default gen_random_uuid(), created_at timestamptz default now(), hub_id uuid references hubs, day_of_week text not null, title text not null, emoji text);
    create table groceries (id uuid primary key default gen_random_uuid(), created_at timestamptz default now(), hub_id uuid references hubs, item_name text not null, category text, is_checked bool default false);
    alter table hubs enable row level security; create policy mine on hubs to authenticated using (owner_id = auth.uid());
    ${['hub_members', 'tasks', 'meals', 'groceries'].map((t) => `alter table ${t} enable row level security; ${mine(t)}`).join('\n')}
    insert into hubs (id, owner_id, family_name) values ('${HUB}', '${ME}', 'Rivera'), ('${THEIRS}', '${THEM}', 'Other');
    insert into hub_members (id, hub_id, name, color, avatar) values ('${MAYA}', '${HUB}', 'Maya', '#336699', 'x');
    insert into meals (hub_id, day_of_week, title) select '${HUB}', d, d || ' dinner' from unnest(array['Sun','Mon','Tue','Wed','Thu','Fri','Sat','Someday']) d;
  `)
  await db.exec(first)
})
after(() => db.close())

const as = (user) => db.exec(`reset role; select set_config('test.uid', '${user}', false); set role authenticated;`)
const addTask = async (more = '') => (await rows(`insert into tasks (hub_id, title, frequency, assigned_to) values ('${HUB}', 'Bins', 'daily', '${MAYA}') returning id ${more}`))[0].id
const check = (id, on = true) => db.query('update tasks set is_completed = $2 where id = $1', [id, on])
const history = () => rows('select title, assigned_to, completed_at from task_history order by completed_at')

test('running it twice changes nothing more', async () => {
  await db.exec(script)
  const once = await rows('select * from meals order by id')
  await db.exec(script)
  assert.deepEqual(await rows('select * from meals order by id'), once)
})

test('weekday meals get their next real date within seven days', async () => {
  await db.exec(script)
  const found = await rows(`select day_of_week, to_char(planned_on, 'Dy') as day, planned_on - (now() at time zone 'America/Chicago')::date as ahead from meals`)
  for (const { day_of_week, day, ahead } of found) {
    if (day_of_week === 'Someday') assert.equal(day, null)
    else assert.ok(day === day_of_week && ahead >= 0 && ahead < 7, `${day_of_week} ${day} ${ahead}`)
  }
})

test('tasks finished before the script are in the history, once', async () => {
  const id = await addTask()
  await check(id)
  await db.exec(script)
  await db.exec(script)
  assert.equal((await history()).length, 1)
})

test('checking off is remembered, and unchecking forgets only that time', async () => {
  await db.exec(script)
  await as(ME)
  const id = await addTask()
  await check(id)
  await db.exec(`update task_history set completed_at = completed_at - interval '1 day'`)
  await db.exec(`reset role; alter table tasks disable trigger user; update tasks set completed_at = completed_at - interval '1 day'; alter table tasks enable trigger user;`)
  await as(ME)
  await check(id) // the routine again, a day later
  assert.equal((await history()).length, 2)
  await check(id, false)
  const left = await history()
  assert.equal(left.length, 1)
  assert.deepEqual([left[0].title, left[0].assigned_to], ['Bins', MAYA])
})

test('two screens checking the same task at once count once, and it can still be unchecked', async () => {
  await db.exec(script)
  await as(ME)
  const id = await addTask()
  await check(id)
  await check(id)
  assert.equal((await history()).length, 1)
  await check(id, false)
  assert.equal((await history()).length, 0)
})

test('bringing back a deleted task keeps when it was done, and its history', async () => {
  await db.exec(script)
  await as(ME)
  const id = await addTask()
  await check(id)
  await db.query('delete from tasks where id = $1', [id])
  assert.equal((await history()).length, 1)
  await db.query(`insert into tasks (id, hub_id, title, frequency, is_completed, completed_at) values ($1, '${HUB}', 'Bins', 'daily', true, '2026-01-02T03:04:05Z')`, [id])
  assert.equal((await rows('select completed_at from tasks'))[0].completed_at.toISOString(), '2026-01-02T03:04:05.000Z')
  assert.equal((await history()).length, 1)
  await check(id, false) // its time no longer matches the history exactly, and it still has to be forgotten
  assert.equal((await history()).length, 0)
})

test('one family cannot read or write another family history or favorites', async () => {
  await db.exec(script)
  await as(ME)
  await check(await addTask())
  await db.query(`insert into saved_meals (hub_id, title) values ('${HUB}', 'Tacos')`)
  await as(THEM)
  assert.equal((await history()).length, 0)
  assert.equal((await rows('select * from saved_meals')).length, 0)
  await assert.rejects(db.query(`insert into saved_meals (hub_id, title) values ('${HUB}', 'Mine now')`), /row-level security/)
  await assert.rejects(db.query(`insert into task_history (hub_id, task_id, title) values ('${HUB}', gen_random_uuid(), 'x')`), /row-level security/)
  await db.exec('reset role; set role anon')
  await assert.rejects(db.query('select * from task_history'), /permission denied/)
})

test('a favorite is kept once, however it is typed', async () => {
  await db.exec(script)
  await as(ME)
  await db.query(`insert into saved_meals (hub_id, title) values ('${HUB}', 'Tacos')`)
  await assert.rejects(db.query(`insert into saved_meals (hub_id, title) values ('${HUB}', 'tacos')`), /duplicate key/)
})

test('removing a person in Settings keeps the dinners they were cooking', async () => {
  await db.exec(script)
  await as(ME)
  await db.query(`update meals set cook_id = '${MAYA}' where day_of_week = 'Mon'`)
  await db.query(`select save_hub('Rivera', 'Atlanta', '[]', array['${MAYA}']::uuid[])`)
  assert.deepEqual(await rows(`select cook_id from meals where day_of_week = 'Mon'`), [{ cook_id: null }])
})

test('a task from before hubs were required can still be checked off', async () => {
  await db.exec(script)
  const [{ id }] = await rows(`insert into tasks (title, frequency) values ('Old', 'daily') returning id`)
  await check(id)
  assert.equal((await history()).length, 0)
})

test('a routine that becomes a one-off keeps the times it was done', async () => {
  await db.exec(script)
  await as(ME)
  const id = await addTask()
  await check(id)
  await db.query(`update tasks set is_completed = false, completed_at = null, frequency = 'one-off' where id = $1`, [id])
  assert.equal((await rows('select completed_at from tasks'))[0].completed_at, null)
  assert.equal((await history()).length, 1)
})
