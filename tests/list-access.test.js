// Runs the access script on a real Postgres engine, starting from tables the app isn't allowed to use.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const script = readFileSync(new URL('../supabase/migrations/20261230100000_restore_list_access.sql', import.meta.url), 'utf8')
const [ME, THEM, HUB, THEIRS] = [1, 2, 3, 4].map((n) => `00000000-0000-4000-8000-00000000000${n}`)
const TABLES = ['tasks', 'meals', 'groceries']
const db = new PGlite()
const as = (user) => db.exec(`reset role; select set_config('test.uid', '${user}', false); set role authenticated;`)

before(async () => {
  await db.exec(`
    create schema auth; create role anon; create role authenticated;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    create table hubs (id uuid primary key, owner_id uuid not null);
    create table hub_members (id uuid); create table saved_meals (id uuid); create table task_history (id uuid);
    ${TABLES.map((t) => `create table ${t} (id uuid primary key default gen_random_uuid(), hub_id uuid references hubs);`).join('\n')}
    alter table hubs enable row level security; create policy mine on hubs to authenticated using (owner_id = auth.uid());
    grant select on hubs to authenticated;
    insert into hubs values ('${HUB}', '${ME}'), ('${THEIRS}', '${THEM}');
    ${TABLES.map((t) => `insert into ${t} (hub_id) values ('${HUB}'), ('${THEIRS}'), (null);`).join('\n')}
    create policy "Too open" on tasks for all to public using (true) with check (true);
  `)
  await as(ME)
  await assert.rejects(db.query('select * from tasks'), /permission denied/)
  await db.exec('reset role')
  await db.exec(script)
  await db.exec(script)
})
after(() => db.close())

for (const t of TABLES) test(`${t}: a family can use its own, and nobody else's`, async () => {
  await as(ME)
  assert.deepEqual((await db.query(`select hub_id from ${t}`)).rows, [{ hub_id: HUB }]) // even with a policy that allows everything
  const [{ id }] = (await db.query(`insert into ${t} (hub_id) values ('${HUB}') returning id`)).rows
  assert.equal((await db.query(`update ${t} set hub_id = hub_id where id = '${id}'`)).affectedRows, 1)
  await assert.rejects(db.query(`insert into ${t} (hub_id) values ('${THEIRS}')`), /row-level security/)
  await assert.rejects(db.query(`update ${t} set hub_id = '${THEIRS}' where id = '${id}'`), /row-level security/)
  assert.equal((await db.query(`delete from ${t} where hub_id = '${THEIRS}'`)).affectedRows, 0)
  assert.equal((await db.query(`delete from ${t} where id = '${id}'`)).affectedRows, 1)
  await db.exec('reset role; set role anon')
  await assert.rejects(db.query(`select * from ${t}`), /permission denied/)
})

test('the result at the end tells the truth', async () => {
  await db.exec('reset role')
  const results = async () => Object.fromEntries((await db.exec(script)).at(-1).rows.map((r) => [r.table_name, [r.can_use, r.is_private]]))
  const found = await results()
  for (const t of [...TABLES, 'hubs']) assert.deepEqual(found[t], [true, true], t)
  assert.deepEqual(found.saved_meals, [false, false]) // this test never gave it any protection
  await db.exec('grant select on saved_meals to authenticated')
  assert.equal((await results()).saved_meals[0], false) // reading alone isn't enough
})
