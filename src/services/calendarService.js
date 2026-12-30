// The events of every calendar the family shares.
import { startOfDay, toEvent } from '../lib/calendarDays.js';
import { askServer } from './server.js';

export const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

async function fetchEvents(params, members) {
  const { events, calendars, problems } = await askServer('GET', `events?${new URLSearchParams(params)}`);
  return { calendars, problems, events: events.map((item) => toEvent(item, members, calendars)).filter(Boolean) };
}

/** For Home: everything today, and what's next even if that's days away. */
export const fetchHomeEvents = (members) => fetchEvents({ from: startOfDay(new Date()).toISOString() }, members);

/** For the calendar: everything between two dates. */
export const fetchGridEvents = (from, to, members) => fetchEvents({ from: from.toISOString(), to: to.toISOString() }, members);

async function request(method, change) {
  const { event } = await askServer(method, 'events', change);
  // Google can answer normally for an event that was deleted
  if (event?.status === 'cancelled') throw Object.assign(new Error('This event was deleted'), { code: 'gone' });
  return event;
}

export async function fetchEvent({ calendar, id }) {
  const { event } = await askServer('GET', `events?${new URLSearchParams({ calendar, event: id })}`);
  if (event.status === 'cancelled') throw Object.assign(new Error('This event was deleted'), { code: 'gone' });
  return event;
}

/** Changes the event with this id. Without one, adds an event as `createId`, which stays the same when someone tries again. */
export async function saveEvent({ calendar, id, createId, body, notify = false }) {
  if (id) return request('PATCH', { calendar, event: id, body, notify });
  try {
    return await request('POST', { calendar, body: { id: createId, ...body } });
  } catch (error) {
    if (error.code !== 'exists') throw error;
    // An earlier try did reach Google, so bring that event up to date instead
    return request('PATCH', { calendar, event: createId, body });
  }
}

export async function deleteEvent({ calendar, id, notify = false }) {
  try {
    await request('DELETE', { calendar, event: id, notify });
  } catch (error) {
    if (error.code !== 'gone') throw error; // already gone is what we wanted
  }
}

/** What to tell someone when a change didn't go through. */
export function saveProblem({ code }) {
  if (code === 'gone') return "This event or its calendar isn't there anymore.";
  if (code === 'reconnect') return 'That Google account is disconnected. Reconnect it in Settings, then try again.';
  if (code === 'not_allowed') return "Google Calendar didn't allow this change.";
  if (code === 'sign_in') return 'Your sign-in ran out. Reload HearthOS and try again.';
  return "That didn't reach Google Calendar. Check your connection and try again.";
}

export const UNREACHABLE = "Can't reach Google Calendar. Some events may be missing or out of date.";

/** Which calendars aren't up to date, in a sentence, or null when all of them are. */
export function loadProblem(problems) {
  if (problems.length === 0) return null;
  const names = [...new Set(problems.map(({ name }) => name))];
  const which = names.length > 2 ? `${names.length} calendars` : names.join(' and ');
  return `Can't load ${which} right now. Some events may be missing or out of date.`;
}
