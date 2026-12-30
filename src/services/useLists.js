import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { newId } from '../lib/newId';
import { saveFailure } from '../lib/saveFailure';
import { supabase } from '../supabaseClient';

const REFRESH_MS = 5 * 60 * 1000;
const AGAIN_MS = 1000;
const TABLES = ['tasks', 'meals', 'groceries', 'saved_meals'];
const LIVE = ['tasks', 'meals', 'groceries'];
const DUPLICATE = '23505';

/** A date this many days back. Meals before two days ago are never shown, which covers any time zone. */
export const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const query = (table, hubId) => {
  const rows = supabase.from(table).select('*').eq('hub_id', hubId);
  if (table !== 'meals') return rows.order('created_at').order('id');
  return rows.or(`planned_on.is.null,planned_on.gte.${daysAgo(2)}`).order('created_at').order('id');
};

const without = (rows, gone) => rows.filter((row) => !gone.some(({ id }) => id === row.id));
const put = (rows, changed) => {
  const known = rows.map((row) => changed.find(({ id }) => id === row.id) ?? row);
  return [...known, ...without(changed, rows)].sort((a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0));
};

/**
 * The hub's tasks, meals, groceries and favorite meals, kept up to date.
 * Changes show at once. Each one answers whether it was saved, and is undone on screen if it wasn't.
 */
export function useLists(hubId) {
  const [lists, setLists] = useState({ tasks: [], meals: [], groceries: [], saved_meals: [] });
  const [status, setStatus] = useState('loading'); // 'loading', 'ready' or 'failed'
  const [loaded, setLoaded] = useState({}); // which lists have loaded at least once, so an empty one can be believed
  const [attempt, setAttempt] = useState(0);
  // So a load can't undo a change it was too early to include
  const changes = useRef(0); // goes up with each change
  const saving = useRef(0); // how many are on their way now
  const failure = useRef(''); // why the last one wasn't saved

  const show = useCallback((table, change) => {
    setLists((was) => ({ ...was, [table]: change(was[table]) }));
  }, []);

  useEffect(() => {
    if (!hubId) return;
    let active = true;
    let latest = 0;
    let again;
    const load = async () => {
      const request = ++latest;
      const before = saving.current ? null : changes.current;
      const results = await Promise.all(TABLES.map((table) => query(table, hubId)));
      if (!active || request !== latest) return;
      if (before !== changes.current) { // null if something was being saved
        clearTimeout(again);
        again = setTimeout(load, saving.current ? AGAIN_MS : 0);
        return;
      }
      setLists((was) => Object.fromEntries(TABLES.map((table, i) => [table, results[i].data ?? was[table]])));
      setLoaded((was) => ({ ...was, ...Object.fromEntries(TABLES.filter((_, i) => results[i].data).map((table) => [table, true])) }));
      setStatus(results.some(({ error }) => error) ? 'failed' : 'ready');
    };
    load();
    const refresh = setInterval(load, REFRESH_MS);

    // A name of its own, because Supabase would hand back the last one while it's still closing
    const channel = supabase.channel(`list_updates_${newId()}`);
    for (const table of LIVE) {
      const filter = `hub_id=eq.${hubId}`;
      const changed = ({ new: row }) => {
        changes.current += 1;
        // Lists of text can arrive with stray quotation marks, so meals are read again instead
        if (table === 'meals') load();
        else show(table, (rows) => put(rows, [row]));
      };
      channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter }, changed);
      channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', table, filter }, changed);
      // Supabase can't filter DELETE events, so these arrive for every hub this account can see and are matched by id
      channel.on('postgres_changes', { event: 'DELETE', schema: 'public', table }, ({ old }) => { changes.current += 1; show(table, (rows) => without(rows, [old])); });
    }
    channel.subscribe();
    return () => {
      active = false;
      clearInterval(refresh);
      clearTimeout(again);
      supabase.removeChannel(channel);
    };
  }, [hubId, attempt, show]);

  const actions = useMemo(() => {
    const run = async (request) => {
      saving.current += 1;
      let error, data, status;
      try {
        ({ error, data, status } = await request);
      } catch (thrown) {
        error = thrown;
      }
      saving.current -= 1;
      changes.current += 1;
      if (error) {
        failure.current = saveFailure({ error, status });
        console.error('A list change was not saved:', error);
      }
      return { error, data };
    };
    return {
      retry: () => setAttempt((n) => n + 1),
      whyNotSaved: () => failure.current,

      /** Adds rows, or puts deleted ones back. Give each an id, so trying again can't add it twice. */
      async add(table, rows) {
        const full = rows.map((row, i) => ({ hub_id: hubId, created_at: new Date(Date.now() + i).toISOString(), ...row }));
        show(table, (was) => put(was, full));
        const { error } = await run(supabase.from(table).insert(full));
        if (!error || error.code === DUPLICATE) return true;
        show(table, (was) => without(was, full));
        return false;
      },

      /** Changes some columns of these rows. */
      async change(table, rows, values) {
        show(table, (was) => was.map((row) => (rows.some(({ id }) => id === row.id) ? { ...row, ...values } : row)));
        const { error, data } = await run(supabase.from(table).update(values).in('id', rows.map(({ id }) => id)).select('id'));
        if (!error && data.length > 0) return true;
        if (!error) { // deleted on another screen
          failure.current = saveFailure();
          show(table, (was) => without(was, rows));
          return false;
        }
        const old = (row) => {
          const before = rows.find(({ id }) => id === row.id);
          return before ? { ...row, ...Object.fromEntries(Object.keys(values).map((column) => [column, before[column]])) } : row;
        };
        show(table, (was) => was.map(old));
        return false;
      },

      async remove(table, rows) {
        show(table, (was) => without(was, rows));
        const { error } = await run(supabase.from(table).delete().in('id', rows.map(({ id }) => id)));
        if (!error) return true;
        show(table, (was) => put(was, rows));
        return false;
      },
    };
  }, [hubId, show]);

  return { ...lists, status, loaded, ...actions };
}

/** What was finished lately, newest first. Throws if it can't be loaded. */
export async function fetchHistory(hubId) {
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase.from('task_history').select('*').eq('hub_id', hubId).gte('completed_at', since).order('completed_at', { ascending: false }).limit(300);
  if (error) throw error;
  return data;
}
