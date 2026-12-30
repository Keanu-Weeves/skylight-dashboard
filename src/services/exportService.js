import { exportFile } from '../lib/exportFile';
import { supabase } from '../supabaseClient';
import { fetchHub } from './hubService';

const TABLES = ['tasks', 'task_history', 'meals', 'saved_meals', 'groceries'];
const PAGE = 1000; // the most Supabase sends at once

async function everyRow(table, hubId) {
  const rows = [];
  for (;;) {
    const { data, error } = await supabase.from(table).select('*').eq('hub_id', hubId).order('id').range(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

/** Downloads everything HearthOS keeps for a family. Throws if any part of it can't be loaded, so a file is never missing something. */
export async function downloadExport(userId) {
  const { hub, members } = await fetchHub(userId);
  const lists = await Promise.all(TABLES.map((table) => everyRow(table, hub.id)));
  const { name, text } = exportFile({ hub, members, ...Object.fromEntries(TABLES.map((table, i) => [table, lists[i]])) }, new Date());
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60 * 1000); // some browsers read it a moment later
}
