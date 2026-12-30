-- Lets a family have more than one account. Run it once in Supabase's SQL editor, before deploying the app that needs it.
-- Run the four earlier scripts first, and don't run those again afterward: they would bring back the one-account rules.
-- It deletes no data, the previous version of the app keeps working, and running this one twice is harmless.
begin;

do $$
begin
  if to_regclass('public.saved_meals') is null or to_regclass('public.task_history') is null
    or not exists (select from information_schema.columns where table_schema = 'public' and table_name = 'hubs' and column_name = 'week_starts_on')
    or not exists (select from pg_indexes where schemaname = 'public' and indexname = 'hubs_one_per_owner')
  then
    raise exception 'Run the earlier scripts first. Nothing was changed.';
  end if;
end $$;

-- 1. Which family each account belongs to. The account is the key, so nobody can be in two.
create table if not exists public.hub_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  hub_id uuid not null references public.hubs (id) on delete cascade,
  role text not null check (role in ('owner', 'adult')),
  created_at timestamptz not null default now()
);
alter table public.hub_accounts enable row level security;
create unique index if not exists hub_accounts_one_owner on public.hub_accounts (hub_id) where role = 'owner';
create index if not exists hub_accounts_hub on public.hub_accounts (hub_id);

-- Nothing in "private" can be called from the internet.
create schema if not exists private;
grant usage on schema private to authenticated;

-- Whoever makes a family owns it. Being a trigger, this also covers a setup that was being saved while this script ran.
create or replace function private.add_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.hub_accounts (user_id, hub_id, role) values (new.owner_id, new.id, 'owner');
  return null;
end $$;
revoke all on function private.add_owner() from public;
create or replace trigger hubs_add_owner after insert on public.hubs
  for each row execute function private.add_owner();

-- Every family already here starts with the account that made it. Families that already have accounts are left alone.
insert into public.hub_accounts (user_id, hub_id, role)
select h.owner_id, h.id, 'owner' from public.hubs h
join auth.users u on u.id = h.owner_id
where not exists (select from public.hub_accounts a where a.hub_id = h.id)
on conflict do nothing;

-- 2. The one place that says which family's data someone may reach. Every rule below asks it.
-- It runs with the database owner's rights so that reading hub_accounts doesn't need its own answer first.
create or replace function private.my_hubs() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select hub_id from public.hub_accounts where user_id = (select auth.uid())
$$;
revoke all on function private.my_hubs() from public, anon;
grant execute on function private.my_hubs() to authenticated;

-- 3. Replaces every rule on these tables, since the old ones only know the owner.
-- The second rule holds even if a more generous one is added by mistake later.
do $$
declare
  t text;
  old record;
  mine text;
  is_list boolean;
begin
  foreach t in array array['hubs', 'hub_members', 'hub_accounts', 'tasks', 'meals', 'groceries', 'saved_meals', 'task_history'] loop
    is_list := t not like 'hub%';
    mine := case when t = 'hubs' then 'id' else 'hub_id' end || ' in (select private.my_hubs())';
    execute format('alter table public.%I enable row level security', t);
    for old in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', old.policyname, t);
    end loop;
    execute format('create policy "Own family only" on public.%I for %s to authenticated using (%s)%s',
      t, case when is_list then 'all' else 'select' end, mine, case when is_list then format(' with check (%s)', mine) else '' end);
    execute format('create policy "Never another family" on public.%I as restrictive for all to public using (%s) with check (%s)', t, mine, mine);

    -- Families, people and accounts can only be read. Changing them goes through functions like save_hub.
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant %s on public.%I to authenticated', case when is_list then 'select, insert, update, delete' else 'select' end, t);
  end loop;
end $$;

-- 4. A task or a meal can only be given to someone in the same family.
create or replace function private.check_person() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_person uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
begin
  if v_person is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and v_person is not distinct from (to_jsonb(old) ->> tg_argv[0])::uuid and new.hub_id is not distinct from old.hub_id then
    return new; -- not what is being changed
  end if;
  if not exists (select from public.hub_members where id = v_person and hub_id = new.hub_id) then
    raise exception 'That person is not in this family.' using errcode = 'foreign_key_violation';
  end if;
  return new;
end $$;
revoke all on function private.check_person() from public;
create or replace trigger tasks_check_person before insert or update of assigned_to, hub_id on public.tasks
  for each row execute function private.check_person('assigned_to');
create or replace trigger meals_check_person before insert or update of cook_id, hub_id on public.meals
  for each row execute function private.check_person('cook_id');

-- 5. Saves the settings of the family someone belongs to, or starts one for a new account.
-- The app now says which family it was showing, so an old screen can't save over a different one.
drop function if exists public.save_hub(text, text, jsonb, uuid[], smallint);

create or replace function public.save_hub(
  p_family_name text,
  p_weather_location text,
  p_members jsonb,
  p_removed_ids uuid[] default '{}',
  p_week_starts_on smallint default null,
  p_hub_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_hub uuid;
  v_role text;
  v_member jsonb;
  v_place bigint;
  v_name text;
  v_color text;
  v_avatar text;
begin
  if v_user is null then
    raise exception 'Sign in to save settings.';
  end if;
  if coalesce(btrim(p_family_name), '') = '' then
    raise exception 'The family needs a name.';
  end if;
  if p_members is null or jsonb_typeof(p_members) <> 'array' then
    raise exception 'The list of people is not valid.';
  end if;

  -- Holding the account's row means nobody can be taken out of the family halfway through a save.
  select hub_id, role into v_hub, v_role from public.hub_accounts where user_id = v_user for share;
  if p_hub_id is not null and v_hub is distinct from p_hub_id then
    raise exception 'You no longer belong to this family.';
  end if;

  if v_hub is null then
    insert into public.hubs (owner_id, family_name) values (v_user, btrim(p_family_name))
    on conflict (owner_id) do nothing returning id into v_hub;
    if v_hub is not null then
      v_role := 'owner'; -- added by the trigger above
    else
      -- Another screen made it a moment ago. If not, this account was taken out of the family it made.
      select hub_id, role into v_hub, v_role from public.hub_accounts where user_id = v_user for share;
      if v_hub is null then
        raise exception 'You no longer belong to this family.';
      end if;
    end if;
  end if;
  if p_hub_id is null and v_role <> 'owner' then
    raise exception 'You already belong to a family. Reload to see it.'; -- setup was still open when they joined
  end if;

  -- This also locks the hub, so two screens saving at once take turns.
  update public.hubs set family_name = btrim(p_family_name), weather_location = btrim(p_weather_location),
    week_starts_on = coalesce(p_week_starts_on, week_starts_on) -- older versions of the app don't send it
  where id = v_hub;

  -- Only people removed on this screen go, so one added on another screen stays.
  update public.tasks set assigned_to = null where hub_id = v_hub and assigned_to = any (p_removed_ids);
  delete from public.hub_members where hub_id = v_hub and id = any (p_removed_ids);

  for v_member, v_place in select value, ordinality from jsonb_array_elements(p_members) with ordinality loop
    v_name := btrim(v_member ->> 'name');
    if coalesce(v_name, '') = '' then
      raise exception 'Every person needs a name.';
    end if;
    v_color := v_member ->> 'color';
    if v_color is null or v_color !~ '^#[0-9a-fA-F]{6}$' then
      v_color := '#4a82a6';
    end if;
    v_avatar := coalesce(nullif(btrim(v_member ->> 'avatar'), ''), '👤');

    if (v_member ->> 'is_new')::boolean then
      -- The times are a microsecond apart to keep people in the order they were typed.
      -- The app picks the id, so retrying after a lost reply doesn't add the person twice.
      insert into public.hub_members (id, hub_id, name, color, avatar, created_at)
      values ((v_member ->> 'id')::uuid, v_hub, v_name, v_color, v_avatar, now() + v_place * interval '1 microsecond')
      on conflict (id) do update
        set name = excluded.name, color = excluded.color, avatar = excluded.avatar
        where hub_members.hub_id = v_hub;
    else
      update public.hub_members set name = v_name, color = v_color, avatar = v_avatar
      where id = (v_member ->> 'id')::uuid and hub_id = v_hub;
    end if;
  end loop;

  return v_hub;
end $$;

revoke all on function public.save_hub(text, text, jsonb, uuid[], smallint, uuid) from public, anon;
grant execute on function public.save_hub(text, text, jsonb, uuid[], smallint, uuid) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Every box should say true
with ours (t) as (select unnest(array['hubs', 'hub_members', 'hub_accounts', 'tasks', 'meals', 'groceries', 'saved_meals', 'task_history'])),
open_tables as (
  -- Views run with their owner's rights, so they skip the rules above unless they're told not to
  select c.relname from pg_class c, unnest(array['anon', 'authenticated']) person
  where c.relnamespace = 'public'::regnamespace and c.relname not in (select t from ours)
    and case c.relkind when 'r' then not c.relrowsecurity when 'p' then not c.relrowsecurity when 'm' then true when 'f' then true
      when 'v' then not coalesce(c.reloptions::text ~* 'security_invoker=(true|on|1|yes)', false) else false end
    and has_table_privilege(person, c.oid, 'select, insert, update, delete')
  group by c.relname
)
select 'Every family still has its owner' as check,
  not exists (select from public.hubs h join auth.users u on u.id = h.owner_id where not exists (select from public.hub_accounts a where a.hub_id = h.id and a.role = 'owner')) as ok
union all select 'Families can use their lists',
  (select bool_and(has_table_privilege('authenticated', 'public.' || t, p)) from ours, unnest(array['select', 'insert', 'update', 'delete']) p where t not like 'hub%')
union all select 'Families can load and save settings',
  (select bool_and(has_table_privilege('authenticated', 'public.' || t, 'select')) from ours where t like 'hub%')
    and has_function_privilege('authenticated', 'public.save_hub(text, text, jsonb, uuid[], smallint, uuid)', 'execute')
    and to_regprocedure('public.save_hub(text, text, jsonb, uuid[], smallint)') is null
union all select 'Every table is limited to its own family',
  (select bool_and(relrowsecurity) from pg_class where oid in (select ('public.' || t)::regclass from ours))
    and (select count(*) = 16 and bool_and(policyname in ('Own family only', 'Never another family') and coalesce(qual, '') like '%my_hubs%')
      from pg_policies where schemaname = 'public' and tablename in (select t from ours))
union all select 'Nobody can let themselves into a family',
  (select not bool_or(has_table_privilege('authenticated', 'public.' || t, p)) from ours, unnest(array['insert', 'update', 'delete', 'truncate']) p where t like 'hub%')
union all select 'Strangers can reach nothing',
  (select not bool_or(has_table_privilege('anon', 'public.' || t, p)) from ours, unnest(array['select', 'insert', 'update', 'delete', 'truncate']) p)
    and not has_function_privilege('anon', 'public.save_hub(text, text, jsonb, uuid[], smallint, uuid)', 'execute')
union all select 'No other table or view is open' || coalesce(': ' || (select string_agg(relname, ', ' order by relname) from open_tables), ''),
  not exists (select from open_tables);
