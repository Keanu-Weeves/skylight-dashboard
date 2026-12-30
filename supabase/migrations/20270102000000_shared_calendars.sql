-- Lets a family share several Google calendars. Run it once in Supabase's SQL editor, before deploying the app that needs it.
-- Run 20270101000000_family_accounts.sql first. It deletes no data, the previous version of the app keeps working,
-- and running it twice is harmless.
begin;

do $$
begin
  if to_regprocedure('private.my_hubs()') is null or to_regprocedure('private.check_person()') is null then
    raise exception 'Run the family accounts script first. Nothing was changed.';
  end if;
end $$;

-- 1. The Google accounts a family has connected. `secret` is Google's long-lasting access, locked with a key that only
-- the app's server has. It is empty once an account is disconnected, and the row stays so signing in doesn't bring it back.
create table if not exists public.google_accounts (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references public.hubs (id) on delete cascade,
  google_id text not null,
  email text not null,
  secret text,
  created_at timestamptz not null default now(),
  unique (hub_id, google_id),
  unique (id, hub_id)
);
alter table public.google_accounts enable row level security;

-- 2. The calendars they chose to show. One without a person goes by each event's title, or is for the whole family.
create table if not exists public.shared_calendars (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null,
  account_id uuid not null,
  google_calendar_id text not null,
  name text not null,
  person_id uuid references public.hub_members (id) on delete set null,
  detail text not null default 'full' check (detail in ('full', 'busy')),
  writable boolean not null default false,
  routine boolean not null default false, -- a work or school calendar, whose events fold away
  default_since timestamptz, -- new events for its person go to the calendar chosen last
  created_at timestamptz not null default now(),
  unique (account_id, google_calendar_id),
  foreign key (account_id, hub_id) references public.google_accounts (id, hub_id) on delete cascade -- never another family's account
);
alter table public.shared_calendars enable row level security;
create index if not exists shared_calendars_hub on public.shared_calendars (hub_id);
create index if not exists shared_calendars_person on public.shared_calendars (person_id);
create or replace trigger shared_calendars_check_person before insert or update of person_id, hub_id on public.shared_calendars
  for each row execute function private.check_person('person_id');

-- 3. The same two privacy rules as every other table
do $$
declare
  t text;
  mine constant text := 'hub_id in (select private.my_hubs())';
begin
  foreach t in array array['google_accounts', 'shared_calendars'] loop
    execute format('drop policy if exists "Own family only" on public.%I', t);
    execute format('drop policy if exists "Never another family" on public.%I', t);
    execute format('create policy "Own family only" on public.%I for all to authenticated using (%s) with check (%s)', t, mine, mine);
    execute format('create policy "Never another family" on public.%I as restrictive for all to public using (%s) with check (%s)', t, mine, mine);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- 4. Saves an account together with its main calendar, so one is never kept without the other.
-- With p_only_new, which signing in uses, an account that was disconnected stays that way.
create or replace function public.add_google_account(
  p_google_id text, p_email text, p_secret text, p_calendar_id text, p_calendar_name text, p_only_new boolean default false
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_hub uuid := (select h from private.my_hubs() h);
  v_account public.google_accounts;
begin
  if v_hub is null then
    raise exception 'Set up your family first.';
  end if;
  insert into public.google_accounts (hub_id, google_id, email) values (v_hub, p_google_id, p_email)
  on conflict (hub_id, google_id) do update set email = excluded.email -- locks it, so two screens take turns
  returning * into v_account;

  if v_account.secret is null then
    if p_only_new and v_account.created_at < now() then -- it was here before, and disconnected
      return null;
    end if;
    insert into public.shared_calendars (hub_id, account_id, google_calendar_id, name, writable)
    values (v_hub, v_account.id, p_calendar_id, p_calendar_name, true)
    on conflict (account_id, google_calendar_id) do nothing;
  end if;
  update public.google_accounts set secret = p_secret where id = v_account.id;
  return v_account.id;
end $$;

-- 5. Forgets an account's access and calendars, and answers with the old access so it can be canceled at Google.
create or replace function public.disconnect_google_account(p_id uuid) returns text
language plpgsql set search_path = '' as $$
declare
  v_secret text;
begin
  select secret into v_secret from public.google_accounts where id = p_id for update;
  update public.google_accounts set secret = null where id = p_id;
  delete from public.shared_calendars where account_id = p_id;
  return v_secret;
end $$;

revoke all on function public.add_google_account(text, text, text, text, text, boolean), public.disconnect_google_account(uuid) from public, anon;
grant execute on function public.add_google_account(text, text, text, text, text, boolean), public.disconnect_google_account(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Every box should say true
with ours (t) as (select unnest(array['google_accounts', 'shared_calendars']))
select 'Families can use shared calendars' as check,
  (select bool_and(has_table_privilege('authenticated', 'public.' || t, p)) from ours, unnest(array['select', 'insert', 'update', 'delete']) p)
    and has_function_privilege('authenticated', 'public.add_google_account(text, text, text, text, text, boolean)', 'execute')
    and has_function_privilege('authenticated', 'public.disconnect_google_account(uuid)', 'execute') as ok
union all select 'Both tables are limited to their own family',
  (select bool_and(relrowsecurity) from pg_class where oid in (select ('public.' || t)::regclass from ours))
    and (select count(*) = 4 and bool_and(coalesce(qual, '') like '%my_hubs%') from pg_policies where schemaname = 'public' and tablename in (select t from ours))
union all select 'Strangers can reach nothing',
  (select not bool_or(has_table_privilege('anon', 'public.' || t, 'select, insert, update, delete, truncate')) from ours)
    and not has_function_privilege('anon', 'public.add_google_account(text, text, text, text, text, boolean)', 'execute')
    and not has_function_privilege('anon', 'public.disconnect_google_account(uuid)', 'execute');
