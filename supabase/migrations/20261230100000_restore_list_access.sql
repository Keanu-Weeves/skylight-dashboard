-- Lets a signed-in family use its tasks, meals and groceries again, and makes sure nobody else can.
-- It deletes no data, and running it twice is harmless.
begin;

-- Privacy first: only the family that owns a hub can reach its rows, whatever other policies allow.
do $$
declare
  t text;
  own constant text := 'hub_id in (select id from public.hubs where owner_id = (select auth.uid()))';
begin
  foreach t in array array['tasks', 'meals', 'groceries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "Own hub only" on public.%I', t);
    execute format('create policy "Own hub only" on public.%I for all to authenticated using (%s) with check (%s)', t, own, own);
    execute format('drop policy if exists "Never another hub" on public.%I', t);
    execute format('create policy "Never another hub" on public.%I as restrictive for all to public using (%s) with check (%s)', t, own, own);
  end loop;
end $$;

revoke all on public.tasks, public.meals, public.groceries from public, anon;
grant select, insert, update, delete on public.tasks, public.meals, public.groceries to authenticated;

notify pgrst, 'reload schema';

commit;

-- Shows the result. Every box should be true.
select t as table_name,
  (select bool_and(has_table_privilege('authenticated', 'public.' || t, p))
    from unnest(case when t like 'hub%' then array['select'] else array['select', 'insert', 'update', 'delete'] end) as p) as can_use,
  (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass) as is_private
from unnest(array['hubs', 'hub_members', 'tasks', 'meals', 'groceries', 'saved_meals', 'task_history']) as t;
