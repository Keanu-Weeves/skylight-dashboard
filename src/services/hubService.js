import { supabase } from '../supabaseClient';
import { PERSON_COLORS, withTones } from '../lib/look';

/** The signed-in person's hub and its members. Hub is null if they haven't set one up. Throws if that can't be checked. */
export async function fetchHub(userId) {
  const { data: hub, error } = await supabase
    .from('hubs')
    .select('*')
    .eq('owner_id', userId)
    .order('created_at')
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!hub) return { hub: null, members: [] };

  const { data: members, error: membersError } = await supabase
    .from('hub_members')
    .select('*')
    .eq('hub_id', hub.id)
    .order('created_at')
    .order('id');
  if (membersError) throw membersError;
  return { hub, members: withTones(members) };
}

/** Saves the hub and its members in one step: either everything is saved or nothing is. Throws if it wasn't. */
export async function saveHub({ familyName, location, members, removedIds, weekStart }) {
  const { error, status } = await supabase.rpc('save_hub', {
    p_family_name: familyName,
    p_weather_location: location,
    p_members: members.map(({ id, name, tone, avatar, is_new }) => ({ id, name, color: PERSON_COLORS[tone].color, avatar, is_new: Boolean(is_new) })),
    p_removed_ids: removedIds,
    p_week_starts_on: weekStart,
  });
  if (error) throw Object.assign(error, { status }); // for saying why, in saveFailure
}
