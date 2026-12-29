-- Protects family data. Run it once in Supabase's SQL editor, before deploying the app that needs it.
-- It deletes nothing, the previous version of the app keeps working, and running it twice is harmless.
begin;

-- 1. One hub per account. Stops here, with nothing changed, if an account already has two.
do $$
begin
  if exists (select 1 from public.hubs group by owner_id having count(*) > 1) then
    raise exception 'An account has more than one hub. Nothing was changed. Decide which hub to keep, then run this again.';
  end if;
end $$;

create unique index if not exists hubs_one_per_owner on public.hubs (owner_id);

-- 2. When each task was checked off, so daily, weekly and monthly tasks can reset.
alter table public.tasks add column if not exists completed_at timestamptz;
update public.tasks set completed_at = now() where is_completed and completed_at is null;

create or replace function public.stamp_task_completion() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.completed_at := case when new.is_completed then now() end;
  return new;
end $$;

-- Runs whenever is_completed is written, even if it was already true: that is a routine being done again.
create or replace trigger tasks_stamp_completion
  before insert or update of is_completed on public.tasks
  for each row execute function public.stamp_task_completion();

-- 3. Saves the family's settings as one step that either all happens or doesn't.
-- It runs with the database owner's rights, so it only ever touches the hub owned by whoever is signed in.
create or replace function public.save_hub(
  p_family_name text,
  p_weather_location text,
  p_members jsonb,
  p_removed_ids uuid[] default '{}'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_hub uuid;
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

  -- This also locks the hub, so two screens saving at once take turns.
  insert into public.hubs (owner_id, family_name, weather_location)
  values (v_user, btrim(p_family_name), btrim(p_weather_location))
  on conflict (owner_id) do update
    set family_name = excluded.family_name, weather_location = excluded.weather_location
  returning id into v_hub;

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

revoke execute on function public.save_hub(text, text, jsonb, uuid[]) from public, anon;
grant execute on function public.save_hub(text, text, jsonb, uuid[]) to authenticated;

-- Let the API see the new function straight away.
notify pgrst, 'reload schema';

commit;
