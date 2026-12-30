-- Lets a family's weeks start on Monday. Run it once in Supabase's SQL editor, before deploying the app that needs it.
-- Run 20261229000000_protect_family_data.sql first. This deletes no data, the previous version of the app keeps working,
-- and running it twice is harmless.
begin;

alter table public.hubs add column if not exists week_starts_on smallint not null default 0; -- 0 is Sunday, 1 is Monday
alter table public.hubs drop constraint if exists hubs_week_starts_on_check;
alter table public.hubs add constraint hubs_week_starts_on_check check (week_starts_on in (0, 1));

-- Replaced by one that also saves the week, since two versions side by side would leave Supabase unsure which to use
drop function if exists public.save_hub(text, text, jsonb, uuid[]);

create or replace function public.save_hub(
  p_family_name text,
  p_weather_location text,
  p_members jsonb,
  p_removed_ids uuid[] default '{}',
  p_week_starts_on smallint default null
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
  insert into public.hubs (owner_id, family_name, weather_location, week_starts_on)
  values (v_user, btrim(p_family_name), btrim(p_weather_location), coalesce(p_week_starts_on, 0))
  on conflict (owner_id) do update
    set family_name = excluded.family_name, weather_location = excluded.weather_location,
      week_starts_on = coalesce(p_week_starts_on, hubs.week_starts_on) -- the previous app doesn't send it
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

revoke execute on function public.save_hub(text, text, jsonb, uuid[], smallint) from public, anon;
grant execute on function public.save_hub(text, text, jsonb, uuid[], smallint) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Every box should say true
select
  exists (select from information_schema.columns where table_schema = 'public' and table_name = 'hubs' and column_name = 'week_starts_on') as week_start_added,
  has_function_privilege('authenticated', 'public.save_hub(text, text, jsonb, uuid[], smallint)', 'execute') as families_can_save,
  not has_function_privilege('anon', 'public.save_hub(text, text, jsonb, uuid[], smallint)', 'execute') as strangers_cannot,
  to_regprocedure('public.save_hub(text, text, jsonb, uuid[])') is null as old_version_replaced;
