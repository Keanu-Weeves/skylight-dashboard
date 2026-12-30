import { createDemoCalendar } from '../demo/calendar.js';
import { isDemo } from '../demo/mode.js';
import { startOfDay, toEvent } from '../lib/calendarDays.js';

export const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

const send = isDemo ? createDemoCalendar() : (url, options) => fetch(url, options);

async function fetchEvents(providerToken, params, members) {
  const query = new URLSearchParams({ ...params, singleEvents: 'true', orderBy: 'startTime' });
  const response = await send(`${EVENTS_URL}?${query}`, { headers: { Authorization: `Bearer ${providerToken}` } });
  if (!response.ok) throw new Error(`Google Calendar answered ${response.status}`);

  const data = await response.json();
  return (data.items || []).map((item) => toEvent(item, members)).filter(Boolean);
}

// Used by App.jsx to feed Home: everything today, and what's next even if that's days away
export async function fetchHomeEvents(providerToken, members = []) {
  if (!providerToken) return [];
  return fetchEvents(providerToken, { timeMin: startOfDay(new Date()).toISOString(), maxResults: 100 }, members);
}

// Used by GridView.jsx to pull the full calendar blocks
export async function fetchGridEvents(providerToken, timeMin, timeMax, members = []) {
  if (!providerToken) return [];
  // Google sends only 250 events unless asked for more, and 2500 is its limit
  return fetchEvents(providerToken, { timeMin: timeMin.toISOString(), timeMax: timeMax.toISOString(), maxResults: 2500 }, members);
}

// Every change goes through here. A stalled request would leave the form waiting forever.
async function request(providerToken, method, { id, params = {}, body }) {
  const query = new URLSearchParams(params).toString();
  const response = await send(`${EVENTS_URL}${id ? `/${encodeURIComponent(id)}` : ''}${query && `?${query}`}`, {
    method,
    headers: { Authorization: `Bearer ${providerToken}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15 * 1000),
  });
  if (!response.ok) throw Object.assign(new Error(`Google Calendar answered ${response.status}`), { status: response.status });
  const item = response.status === 204 ? null : await response.json();
  // Google can answer normally for an event that was deleted
  if (item?.status === 'cancelled') throw Object.assign(new Error('This event was deleted'), { status: 410 });
  return item;
}

const guests = (notify) => (notify ? { sendUpdates: 'all' } : {});

export const fetchEvent = (providerToken, id) => request(providerToken, 'GET', { id });

/** Changes the event with this id. Without one, adds an event as `createId`, which stays the same when someone tries again. */
export async function saveEvent(providerToken, { id, createId, body, notify }) {
  if (id) return request(providerToken, 'PATCH', { id, body, params: guests(notify) });
  try {
    return await request(providerToken, 'POST', { body: { id: createId, ...body } });
  } catch (error) {
    if (error.status !== 409) throw error;
    // An earlier try did reach Google, so bring that event up to date instead
    return request(providerToken, 'PATCH', { id: createId, body });
  }
}

export async function deleteEvent(providerToken, { id, notify }) {
  try {
    await request(providerToken, 'DELETE', { id, params: guests(notify) });
  } catch (error) {
    if (error.status !== 404 && error.status !== 410) throw error; // already gone is what we wanted
  }
}

/** What to tell someone when a change didn't go through. */
export function saveProblem({ status }) {
  if (status === 404 || status === 410) return 'This event was already deleted in Google Calendar.';
  if (status === 401) return "Google Calendar isn't connected right now. Wait a minute and try again.";
  if (status === 403) return "Google Calendar didn't allow this change.";
  return "That didn't reach Google Calendar. Check your connection and try again.";
}
