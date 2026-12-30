// Stands in for Google Calendar in the demo, for the few things the app asks of it.
import { demoEvents } from './family.js';

const MOST = 400; // times a repeating event is worked out, which is over a year of days
const CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (day) => `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
const read = (time) => new Date(time.dateTime ?? `${time.date}T00:00`);
const write = (day, time) => (time.dateTime ? { dateTime: day.toISOString() } : { date: keyOf(day) });
const answer = (body, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status });

const merge = (was, change) => {
  const result = { ...was };
  for (const [name, value] of Object.entries(change)) {
    if (value === null) delete result[name];
    else result[name] = typeof value === 'object' && !Array.isArray(value) ? merge(result[name] ?? {}, value) : value;
  }
  return result;
};

function readUntil(text) {
  const [, year, month, day, hours, minutes, seconds] = text.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)Z)?$/) ?? [];
  if (!year) return Infinity;
  return hours ? Date.UTC(year, month - 1, day, hours, minutes, seconds) : +new Date(year, month - 1, day);
}

function repeats(event) {
  const rule = Object.fromEntries((event.recurrence.find((line) => line.startsWith('RRULE:')) ?? 'RRULE:').slice(6).split(';').map((part) => part.split('=')));
  const every = Number(rule.INTERVAL) || 1;
  const days = rule.BYDAY?.includes(',') ? rule.BYDAY.split(',') : null;
  const until = rule.UNTIL ? readUntil(rule.UNTIL) : Infinity;
  const rest = { ...event };
  delete rest.recurrence;
  const move = (time, i) => {
    const day = read(time);
    if (rule.FREQ === 'DAILY' || days) day.setDate(day.getDate() + i * every);
    else if (rule.FREQ === 'WEEKLY') day.setDate(day.getDate() + 7 * i * every);
    else if (rule.FREQ === 'MONTHLY') day.setMonth(day.getMonth() + i * every);
    else day.setFullYear(day.getFullYear() + i * every);
    return day;
  };
  const found = [];
  for (let i = 0; i < Math.min(MOST, Number(rule.COUNT) || MOST); i += 1) {
    const start = move(event.start, i);
    if (start > until) break;
    // Months without that day are skipped, as Google does
    if (/MONTHLY|YEARLY/.test(rule.FREQ) && start.getDate() !== read(event.start).getDate()) continue;
    if (days && !days.includes(CODES[start.getDay()])) continue;
    found.push({ ...rest, id: `${event.id}_${keyOf(start).replaceAll('-', '')}`, recurringEventId: event.id, start: write(start, event.start), end: write(move(event.end, i), event.end) });
  }
  return found;
}

/** Answers like fetch would for Google Calendar's events. */
export function createDemoCalendar(now = new Date(), list = demoEvents(now)) {
  const events = new Map(list.map((event) => [event.id, event]));
  const changed = new Map(); // single times of a repeating event that were changed, or null if deleted
  const all = () => [...events.values()].flatMap((event) => (event.recurrence
    ? repeats(event).flatMap((time) => (changed.has(time.id) ? changed.get(time.id) ?? [] : time))
    : event));

  return async (url, { method = 'GET', body } = {}) => {
    const { pathname, searchParams } = new URL(url);
    const id = decodeURIComponent(pathname.split('/events/')[1] ?? '');
    const sent = body && JSON.parse(body);

    if (method === 'POST') {
      if (events.has(sent.id)) return answer({}, 409);
      events.set(sent.id, { organizer: { self: true }, ...sent });
      return answer(events.get(sent.id));
    }
    if (id) {
      const event = events.get(id) ?? all().find((time) => time.id === id);
      if (!event) return answer({}, 404);
      if (method === 'GET') return answer(event);
      const whole = events.has(id);
      if (method === 'DELETE') {
        if (whole) events.delete(id);
        else changed.set(id, null);
        return answer(null, 204);
      }
      const latest = merge(event, sent);
      (whole ? events : changed).set(id, latest);
      return answer(latest);
    }
    const [from, to] = ['timeMin', 'timeMax'].map((name) => (searchParams.has(name) ? new Date(searchParams.get(name)) : null));
    const items = all()
      .filter((event) => read(event.end) > from && (!to || read(event.start) < to))
      .sort((a, b) => read(a.start) - read(b.start))
      .slice(0, Number(searchParams.get('maxResults')) || 250);
    return answer({ items });
  };
}
