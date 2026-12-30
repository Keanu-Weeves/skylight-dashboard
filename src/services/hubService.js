import { supabase } from '../supabaseClient';
import { PERSON_COLORS, withTones } from '../lib/look';

/** The hub this account belongs to, and its members. Hub is null if it doesn't belong to one yet. Throws if that can't be checked. */
export async function fetchHub(userId) {
  const { data: account, error } = await supabase.from('hub_accounts').select('hub_id').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  if (!account) return { hub: null, members: [] };

  const [hub, members] = await Promise.all([
    supabase.from('hubs').select('*').eq('id', account.hub_id).maybeSingle(),
    supabase.from('hub_members').select('*').eq('hub_id', account.hub_id).order('created_at').order('id'),
  ]);
  if (hub.error ?? members.error) throw hub.error ?? members.error;
  if (!hub.data) throw new Error('This account has a family that could not be read'); // not the same as having none, which starts setup
  return { hub: hub.data, members: withTones(members.data) };
}

/**
 * Saves the hub and its members in one step: either everything is saved or nothing is. Throws if it wasn't.
 * `hubId` is the hub being changed, and is left out to start a new one.
 */
export async function saveHub({ hubId, familyName, location, members, removedIds, weekStart }) {
  const { error, status } = await supabase.rpc('save_hub', {
    p_family_name: familyName,
    p_weather_location: location,
    p_members: members.map(({ id, name, tone, avatar, is_new }) => ({ id, name, color: PERSON_COLORS[tone].color, avatar, is_new: Boolean(is_new) })),
    p_removed_ids: removedIds,
    p_week_starts_on: weekStart,
    p_hub_id: hubId ?? null,
  });
  if (error) throw Object.assign(error, { status }); // for saying why, in saveFailure
}
