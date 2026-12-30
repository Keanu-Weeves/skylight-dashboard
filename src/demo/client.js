// Stands in for Supabase in the demo. It keeps the tables in memory and answers only what the app asks for.
import { newId } from '../lib/newId.js';
import { demoTables } from './family.js';

const copy = (value) => JSON.parse(JSON.stringify(value));
const SESSION = { access_token: 'demo', provider_token: 'demo', user: { id: 'demo' } };

// The database does this with a trigger
function stamp(tables, row, before) {
  const doneBefore = Boolean(before?.is_completed);
  if (row.is_completed && !(before === undefined && row.completed_at)) {
    row.completed_at = new Date().toISOString();
    tables.task_history.push({ id: newId(), hub_id: row.hub_id, task_id: row.id, title: row.title, assigned_to: row.assigned_to, completed_at: row.completed_at });
  } else if (!row.is_completed) {
    row.completed_at = null;
    if (doneBefore && row.frequency === before.frequency) {
      const latest = tables.task_history.filter((h) => h.task_id === row.id).sort((a, b) => (a.completed_at < b.completed_at ? 1 : -1))[0];
      tables.task_history = tables.task_history.filter((h) => h !== latest);
    }
  }
}

// One request, built up a step at a time as with Supabase's own client
class Request {
  constructor(tables, name) { Object.assign(this, { tables, name, tests: [], sorts: [], job: 'select' }); }
  select() { return this; } // whole rows are close enough
  insert(rows) { this.job = 'insert'; this.values = [rows].flat(); return this; }
  update(values) { this.job = 'update'; this.values = values; return this; }
  delete() { this.job = 'delete'; return this; }
  eq(column, value) { this.tests.push((row) => row[column] === value); return this; }
  in(column, values) { this.tests.push((row) => values.includes(row[column])); return this; }
  gte(column, value) { this.tests.push((row) => row[column] >= value); return this; }
  or(text) {
    const parts = text.split(',').map((part) => { const [column, test, ...value] = part.split('.'); return { column, test, value: value.join('.') }; });
    this.tests.push((row) => parts.some(({ column, test, value }) => (test === 'is' ? row[column] == null : row[column] != null && row[column] >= value)));
    return this;
  }
  order(column, { ascending = true } = {}) { this.sorts.push([column, ascending ? 1 : -1]); return this; }
  range(from, to) { this.part = [from, to + 1]; return this; }
  limit(count) { this.part = [0, count]; return this; }
  maybeSingle() { this.single = true; return this; }

  run() {
    const { tables, name, job } = this;
    const matches = tables[name].filter((row) => this.tests.every((test) => test(row)));
    if (job === 'insert') {
      if (this.values.some(({ id }) => tables[name].some((row) => row.id === id))) return { data: null, error: { code: '23505', message: 'duplicate key' }, status: 409 };
      const rows = copy(this.values).map((row) => ({ id: newId(), created_at: new Date().toISOString(), ...row }));
      if (name === 'tasks') rows.forEach((row) => stamp(tables, row));
      tables[name].push(...rows);
      return { data: null, error: null, status: 201 };
    }
    if (job === 'update') {
      for (const row of matches) {
        const before = { ...row };
        Object.assign(row, copy(this.values));
        if (name === 'tasks' && 'is_completed' in this.values) stamp(tables, row, before);
      }
    }
    if (job === 'delete') tables[name] = tables[name].filter((row) => !matches.includes(row));
    const sorted = [...matches].sort((a, b) => {
      for (const [column, way] of this.sorts) if (a[column] !== b[column]) return a[column] < b[column] ? -way : way;
      return 0;
    });
    const data = copy(this.part ? sorted.slice(...this.part) : sorted);
    return { data: this.single ? data[0] ?? null : data, error: null, status: 200 };
  }

  then(done, failed) { return Promise.resolve().then(() => this.run()).then(done, failed); }
}

function saveHub(tables, { p_family_name, p_weather_location, p_week_starts_on, p_members, p_removed_ids }) {
  const [hub] = tables.hubs;
  Object.assign(hub, { family_name: p_family_name.trim(), weather_location: p_weather_location.trim(), week_starts_on: p_week_starts_on ?? hub.week_starts_on });
  const gone = (id) => p_removed_ids.includes(id);
  for (const row of [...tables.tasks, ...tables.task_history]) if (gone(row.assigned_to)) row.assigned_to = null;
  for (const row of tables.meals) if (gone(row.cook_id)) row.cook_id = null;
  tables.hub_members = tables.hub_members.filter(({ id }) => !gone(id));
  p_members.forEach(({ is_new, ...member }, i) => {
    const known = tables.hub_members.find(({ id }) => id === member.id);
    if (known) Object.assign(known, member);
    else if (is_new) tables.hub_members.push({ ...member, hub_id: hub.id, created_at: new Date(Date.now() + i).toISOString() });
  });
  return { data: hub.id, error: null, status: 200 };
}

export function createDemoClient(now = new Date()) {
  const tables = demoTables(now);
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    from: (name) => new Request(tables, name),
    rpc: async (_name, values) => saveHub(tables, copy(values)),
    channel: () => channel,
    removeChannel: () => {},
    auth: {
      getSession: async () => ({ data: { session: SESSION }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  };
}
