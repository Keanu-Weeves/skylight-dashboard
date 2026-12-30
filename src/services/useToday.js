import { useEffect, useState } from 'react';
import { newId } from '../lib/newId';
import { daysAgo } from './useLists';
import { supabase } from '../supabaseClient';

const REFRESH_MS = 5 * 60 * 1000;

/** The hub's meals and tasks for Home, kept up to date. Each is null until it has loaded. */
export function useToday(hubId) {
  const [lists, setLists] = useState({ meals: null, tasks: null });

  useEffect(() => {
    if (!hubId) return;
    let active = true;
    let latest = 0; // so a slow answer can't replace a newer one
    const load = async () => {
      const request = ++latest;
      const [meals, tasks] = await Promise.all([
        supabase.from('meals').select('id, title, day_of_week, planned_on').eq('hub_id', hubId).or(`planned_on.is.null,planned_on.gte.${daysAgo(2)}`),
        supabase.from('tasks').select('id, is_completed, completed_at, frequency, due_on, repeat_days').eq('hub_id', hubId),
      ]);
      if (!active || request !== latest) return;
      setLists((last) => ({ meals: meals.data ?? last.meals, tasks: tasks.data ?? last.tasks }));
    };
    load();
    const refresh = setInterval(load, REFRESH_MS);
    // A name of its own, because Supabase would hand back the last one while it's still closing
    const channel = supabase.channel(`home_updates_${newId()}`);
    for (const table of ['meals', 'tasks']) {
      // Supabase can't filter DELETE events by hub, so this hears about every row this account can see
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, load);
    }
    channel.subscribe();
    return () => {
      active = false;
      clearInterval(refresh);
      supabase.removeChannel(channel);
    };
  }, [hubId]);

  return lists;
}
