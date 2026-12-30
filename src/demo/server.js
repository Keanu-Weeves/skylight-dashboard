// Stands in for the server functions in the demo, with a few calendars already connected.
import { isShown, shareEvent } from '../lib/sharedEvents.js';
import { createDemoCalendar } from './calendar.js';
import { demoCalendars } from './family.js';

const PLACE = 'https://demo.invalid/events';
const answer = (body, status = 200) => Response.json(body, { status });
const refuse = (status, error) => answer({ error }, status);

/** Answers like fetch would for the server functions the calendar uses. */
export function createDemoServer(now = new Date()) {
  const accounts = demoCalendars(now).map(({ calendars, ...account }) => ({
    ...account,
    calendars: calendars.map(({ events, ...calendar }) => ({ ...calendar, ask: createDemoCalendar(now, events) })),
  }));
  const every = () => accounts.flatMap(({ calendars }) => calendars);
  const share = (item, calendar) => shareEvent(item, calendar, (id) => `busy-${id}`);
  const settings = ({ id, google_calendar_id, name, person_id, detail, writable, routine, default_since, main }) => ({ id, google_calendar_id, name, person_id, detail, writable, routine, default_since, main, missing: false });

  async function events(method, params, sent) {
    if (method === 'GET' && !params.has('event')) {
      const shown = every().filter(({ detail }) => detail !== 'off');
      const query = new URLSearchParams({ timeMin: params.get('from'), ...(params.has('to') ? { timeMax: params.get('to'), maxResults: 2500 } : { maxResults: 100 }) });
      const lists = await Promise.all(shown.map(async (calendar) => (await (await calendar.ask(`${PLACE}?${query}`)).json()).items.filter((item) => isShown(item, calendar)).map((item) => share(item, calendar))));
      return answer({ events: lists.flat(), calendars: shown.map(settings), problems: [] });
    }
    const { calendar: calendarId, event, body } = method === 'GET' ? Object.fromEntries(params) : sent;
    const calendar = every().find(({ id }) => id === calendarId);
    if (!calendar || calendar.detail === 'off') return refuse(404, 'gone');
    if (calendar.detail !== 'full' || (method !== 'GET' && !calendar.writable)) return refuse(403, 'not_allowed');
    const response = await calendar.ask(event ? `${PLACE}/${event}` : PLACE, { method, body: body && JSON.stringify(body) });
    if (!response.ok) return refuse(response.status, { 404: 'gone', 409: 'exists' }[response.status]);
    return answer({ event: response.status === 204 ? null : share(await response.json(), calendar) });
  }

  function calendars(method, sent) {
    if (method === 'GET') return answer({ accounts: accounts.map((account) => ({ ...account, problem: null, calendars: account.calendars.map(settings) })) });
    const index = accounts.findIndex(({ id }) => id === sent.account);
    if (index < 0) return refuse(404, 'not_found');
    if (method === 'DELETE') accounts.splice(index, 1);
    else {
      const calendar = accounts[index].calendars.find(({ google_calendar_id: id }) => id === sent.calendar);
      Object.assign(calendar, { detail: sent.detail, person_id: sent.person ?? null, routine: sent.routine ?? false, ...(sent.isDefault && { default_since: new Date().toISOString() }) });
    }
    return answer({});
  }

  return async (url, { method = 'GET', body } = {}) => {
    const { pathname, searchParams } = new URL(url, 'https://demo.invalid');
    const sent = body && JSON.parse(body);
    if (pathname === '/api/events') return events(method, searchParams, sent);
    if (pathname === '/api/calendars') return calendars(method, sent);
    return refuse(400, 'demo');
  };
}
