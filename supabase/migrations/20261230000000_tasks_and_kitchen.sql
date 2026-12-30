-- For the new Tasks and Kitchen screens. Run it once in Supabase's SQL editor, before deploying the app that needs it.
-- Run 20261229000000_protect_family_data.sql first. This deletes nothing, the previous version of the app keeps
-- working, and running it twice is harmless.
begin;

-- 1. Due dates, and routines on chosen days (0 is Sunday). For those, due_on is the day the schedule started.
alter table public.tasks add column if not exists due_on date;
alter table public.tasks add column if not exists repeat_days smallint[];

-- 2. Every time a task is finished. It stays after the task is deleted, so task_id has no foreign key.
create table if not exists public.task_history (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references public.hubs (id) on delete cascade,
  task_id uuid not null,
  title text not null,
  assigned_to uuid,
  completed_at timestamptz not null default now()
);
create index if not exists task_history_recent on public.task_history (hub_id, completed_at desc);
create index if not exists task_history_task on public.task_history (task_id);

insert into public.task_history (hub_id, task_id, title, assigned_to, completed_at)
select hub_id, id, title, assigned_to, completed_at from public.tasks t
where is_completed and completed_at is not null and hub_id is not null
  and not exists (select 1 from public.task_history h where h.task_id = t.id);

-- Replaces the function from the first script. The same trigger runs it whenever is_completed is written.
create or replace function public.stamp_task_completion() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- A deleted task being brought back keeps its time, and is already in the history.
    if new.is_completed and new.completed_at is not null then
      return new;
    end if;
  elsif old.is_completed and not coalesce(new.is_completed, false) and new.frequency is not distinct from old.frequency then
    -- Unchecking takes back the latest time. Starting over with a new schedule doesn't.
    delete from public.task_history where id = (
      select id from public.task_history where task_id = old.id order by completed_at desc limit 1
    );
  end if;

  new.completed_at := case when new.is_completed then now() end;
  if new.is_completed and new.hub_id is not null then
    -- Two screens checking it at the same moment is one time done, not two.
    update public.task_history set completed_at = new.completed_at
    where task_id = new.id and completed_at > new.completed_at - interval '1 minute';
    if not found then
      insert into public.task_history (hub_id, task_id, title, assigned_to, completed_at)
      values (new.hub_id, new.id, new.title, new.assigned_to, new.completed_at);
    end if;
  end if;
  return new;
end $$;

-- 3. Meals on real dates, with who is cooking and what they need.
alter table public.meals add column if not exists planned_on date;
alter table public.meals add column if not exists cook_id uuid references public.hub_members (id) on delete set null;
alter table public.meals add column if not exists ingredients text[] not null default '{}';
alter table public.meals add column if not exists on_list boolean not null default false; -- its ingredients were added to groceries

-- Meals only had a weekday, so each gets the next date that falls on it.
update public.meals m set planned_on = d.day
from (select (now() at time zone 'America/Chicago')::date + n as day from generate_series(0, 6) n) d
where m.planned_on is null and m.day_of_week = to_char(d.day, 'Dy');

-- 4. Family favorites
create table if not exists public.saved_meals (
  id uuid primary key default gen_random_uuid(),
  hub_id uuid not null references public.hubs (id) on delete cascade,
  title text not null,
  ingredients text[] not null default '{}',
  created_at timestamptz not null default now()
);
create unique index if not exists saved_meals_one_per_title on public.saved_meals (hub_id, lower(title));

-- 5. Only the family that owns a hub can reach its history and favorites.
alter table public.task_history enable row level security;
alter table public.saved_meals enable row level security;
drop policy if exists "Own hub only" on public.task_history;
create policy "Own hub only" on public.task_history for all to authenticated
  using (hub_id in (select id from public.hubs where owner_id = (select auth.uid())))
  with check (hub_id in (select id from public.hubs where owner_id = (select auth.uid())));
drop policy if exists "Own hub only" on public.saved_meals;
create policy "Own hub only" on public.saved_meals for all to authenticated
  using (hub_id in (select id from public.hubs where owner_id = (select auth.uid())))
  with check (hub_id in (select id from public.hubs where owner_id = (select auth.uid())));
revoke all on public.task_history, public.saved_meals from public, anon;
grant select, insert, update, delete on public.task_history, public.saved_meals to authenticated;

-- Let the API see the changes straight away.
notify pgrst, 'reload schema';

commit;
