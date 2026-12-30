// Turns events into what the form shows, and the form into what Google Calendar needs.
import { FAMILY, KIND_KEY, PERSON_KEY, PLAN, ROUTINE, addDays, addMonths, dateKey, titleWithoutName } from './calendarDays.js';

export const REPEATS = [
  { id: 'never', name: 'Never' },
  { id: 'daily', name: 'Every day', rule: 'FREQ=DAILY' },
  { id: 'weekdays', name: 'Every weekday', rule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' },
  { id: 'weekly', name: 'Every week', rule: 'FREQ=WEEKLY' },
  { id: 'biweekly', name: 'Every 2 weeks', rule: 'FREQ=WEEKLY;INTERVAL=2' },
  { id: 'monthly', name: 'Every month', rule: 'FREQ=MONTHLY' },
  { id: 'yearly', name: 'Every year', rule: 'FREQ=YEARLY' },
];

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const pad = (value) => String(value).padStart(2, '0');
const clock = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
const dayOf = (key) => new Date(`${key}T00:00`); // reads a half-typed year like 0002 as it is
const at = (key, time) => { const [hours, minutes] = time.split(':').map(Number); const day = dayOf(key); day.setHours(hours, minutes); return day; };
// Both count at noon in UTC, so that clock changes can't add or lose a day
const shiftKey = (key, days) => new Date(Date.parse(`${key}T12:00Z`) + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const daysBetween = (from, to) => (Date.parse(`${to}T12:00Z`) - Date.parse(`${from}T12:00Z`)) / (24 * 60 * 60 * 1000);

/** An empty form for a day. Without a time it suggests the next hour today, or 9 AM. */
export function newForm({ day, minutes, now, personId = null, allDay = false }) {
  const from = minutes ?? (dateKey(day) === dateKey(now) ? Math.min(now.getHours() + 1, 23) * 60 : 9 * 60);
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, from);
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, from + 60);
  return {
    title: '', personId, location: '', allDay, routine: null, // true or false once someone chooses
    date: dateKey(start), start: clock(start), endDate: dateKey(allDay ? start : end), end: clock(end),
    repeat: 'never', until: '',
  };
}

// Reads a repeat only if saving it again would mean exactly the same thing
function readRepeat(recurrence, start) {
  const custom = { repeat: 'custom', until: '' };
  const [line, ...others] = recurrence ?? [];
  if (others.length > 0 || !line?.startsWith('RRULE:')) return custom;
  const { FREQ, INTERVAL = '1', BYDAY, BYMONTHDAY, UNTIL, WKST, ...unknown } = Object.fromEntries(line.slice(6).split(';').map((part) => part.split('=')));
  if (Object.keys(unknown).length > 0) return custom;

  const sameDay = !BYDAY || BYDAY === DAY_CODES[start.getDay()];
  const sameDate = !BYDAY && (!BYMONTHDAY || BYMONTHDAY === String(start.getDate()));
  const weekdays = BYDAY?.split(',').sort().join() === 'FR,MO,TH,TU,WE';
  // The day a week starts on only matters when weeks are skipped, and then only for several days
  const id = {
    'DAILY 1': !BYDAY && !BYMONTHDAY && 'daily',
    'WEEKLY 1': !BYMONTHDAY && (weekdays ? 'weekdays' : sameDay && 'weekly'),
    'WEEKLY 2': !BYMONTHDAY && sameDay && (WKST === undefined || WKST.length === 2) && 'biweekly',
    'MONTHLY 1': sameDate && 'monthly',
    'YEARLY 1': !BYDAY && !BYMONTHDAY && 'yearly',
  }[`${FREQ} ${INTERVAL}`];
  if (!id) return custom;
  if (!UNTIL) return { repeat: id, until: '' };

  const [, year, month, day, time] = UNTIL.match(/^(\d{4})(\d\d)(\d\d)(T\d{6}Z)?$/) ?? [];
  if (!year) return custom;
  const until = time ? dateKey(new Date(`${year}-${month}-${day}T${time.slice(1, 3)}:${time.slice(3, 5)}:${time.slice(5, 7)}Z`)) : `${year}-${month}-${day}`;
  return { repeat: id, until };
}

/**
 * An event as the form shows it. To change a whole series, pass the series too:
 * its details are shown on the day of the event that was tapped.
 */
export function formFromEvent(event, series) {
  const source = series ?? event;
  const lastDay = source.allDay ? addDays(source.end, -1) : source.end;
  const [firstKey, lastKey] = [dateKey(source.start), dateKey(lastDay < source.start ? source.start : lastDay)];
  const shift = daysBetween(firstKey, dateKey(event.start));
  return {
    title: source.title,
    personId: source.personId,
    location: source.location,
    allDay: source.allDay,
    routine: source.kind === null ? null : source.kind === ROUTINE,
    date: shiftKey(firstKey, shift),
    start: source.allDay ? '09:00' : clock(source.start),
    endDate: shiftKey(lastKey, shift),
    end: source.allDay ? '10:00' : clock(source.end),
    ...(series ? readRepeat(series.recurrence, series.start) : { repeat: 'never', until: '' }),
    shift, // days from the start of the series
    source,
  };
}

/** The form after a change. Moving the start moves the end with it. */
export function withChange(form, change) {
  const next = { ...form, ...change };
  if (!('date' in change || 'start' in change) || !next.date || !next.start) return next;
  const known = form.date && form.start && form.endDate && form.end;
  const length = known ? at(form.endDate, form.end) - at(form.date, form.start) : 0;
  if (next.allDay && known) return { ...next, endDate: shiftKey(next.date, Math.max(0, daysBetween(form.date, form.endDate))) };
  const start = at(next.date, next.start);
  const end = new Date(+start + (length > 0 ? length : 60 * 60 * 1000));
  return { ...next, endDate: dateKey(end), end: clock(end) };
}

// Ending at 12 AM on the day it starts means the end of that day
const endKey = (form) => (form.end === '00:00' && form.start !== '00:00' && form.endDate === form.date ? shiftKey(form.date, 1) : form.endDate);

// Days from the start of the series to the day in the form. With a new day or a new repeat,
// the series starts on the earliest date from which it still reaches the day in the form.
function daysIntoSeries(form, before) {
  const kept = form.shift ?? 0;
  if (!before || kept === 0 || form.repeat === 'custom' || (form.repeat === before.repeat && form.date === before.date)) return kept;
  const day = dayOf(form.date);
  const step = {
    daily: (n) => addDays(day, -n),
    biweekly: (n) => addDays(day, -14 * n),
    monthly: (n) => addMonths(day, -n),
    yearly: (n) => addMonths(day, -12 * n),
  }[form.repeat] ?? ((n) => addDays(day, -7 * n));
  const earliest = shiftKey(form.date, -kept);
  let first = form.date;
  for (let n = 1; dateKey(step(n)) >= earliest; n += 1) {
    const sameDate = !['monthly', 'yearly'].includes(form.repeat) || step(n).getDate() === day.getDate();
    if (sameDate) first = dateKey(step(n));
  }
  return daysBetween(first, form.date);
}

/** What's wrong with the form, or null. Pass the form as it opened when changing an event. */
export function formProblem(form, before) {
  if (!form.title.trim()) return 'Give it a title.';
  if (!(form.date > '1900') || !(form.endDate > '1900')) return 'Choose the day.';
  if (form.allDay) {
    if (form.endDate < form.date) return "The last day can't be before the first.";
  } else {
    if (!form.start || !form.end) return 'Choose the start and end times.';
    if (!(at(endKey(form), form.end) > at(form.date, form.start))) return 'The end needs to be after the start.';
  }
  if (form.repeat === 'weekdays' && [0, 6].includes(dayOf(form.date).getDay())) return 'To repeat every weekday, start it on a day from Monday to Friday.';
  const first = shiftKey(form.date, -daysIntoSeries(form, before));
  if (form.repeat !== 'never' && form.until && form.until < first) return "It can't stop repeating before it starts.";
  return null;
}

function writeRepeat({ repeat, until, allDay }) {
  const { rule } = REPEATS.find(({ id }) => id === repeat);
  if (!until) return [`RRULE:${rule}`];
  // Google wants the last moment in UTC, or a plain date for all-day events
  const last = allDay ? until.replaceAll('-', '') : `${new Date(+addDays(dayOf(until), 1) - 1000).toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
  return [`RRULE:${rule};UNTIL=${last}`];
}

/**
 * The calendar a new event is saved to: the default for whoever it's for, or else the family's, or else any that can be added to.
 * The default is the one chosen last, or the first that was shared.
 */
export function calendarFor(calendars, personId) {
  const open = calendars.filter(({ writable, detail }) => writable && detail === 'full')
    .sort((a, b) => (b.default_since ?? '').localeCompare(a.default_since ?? ''));
  return open.find((calendar) => calendar.person_id === personId) ?? open.find((calendar) => calendar.person_id === null) ?? open[0] ?? null;
}

/** What to send to Google: everything for a new event, or only what's different from the form as it opened. `ownerId` is whose calendar it's on. */
export function changedEvent(form, before, timeZone, members = [], ownerId = null) {
  const differs = (...fields) => !before || fields.some((field) => form[field] !== before[field]);
  const body = {};
  const personChanged = differs('personId');
  const nameInTitle = before?.source.nameInTitle;

  // The name also goes after a dash, so that Google Calendar shows who it's for, unless it's on their own calendar.
  // HearthOS leaves it out on its own screens.
  const name = form.personId === ownerId ? undefined : members.find((member) => member.id === form.personId)?.name;
  const showName = name && (personChanged || nameInTitle);
  if (differs('title') || (personChanged && (nameInTitle || name))) {
    const title = form.title.trim();
    body.summary = showName ? `${titleWithoutName(title, name) ?? title} - ${name}` : title;
  }
  const savePerson = personChanged || (nameInTitle && body.summary !== undefined);
  const saveKind = form.routine !== null && differs('routine');
  if (savePerson || saveKind) {
    body.extendedProperties = {
      private: {
        ...before?.source.stored,
        ...(savePerson && { [PERSON_KEY]: form.personId ?? FAMILY }),
        ...(saveKind && { [KIND_KEY]: form.routine ? ROUTINE : PLAN }),
      },
    };
  }
  if (before ? differs('location') : form.location.trim()) body.location = form.location.trim();

  const timed = !form.allDay && differs('start', 'end');
  const into = daysIntoSeries(form, before);
  if (differs('allDay', 'date', 'endDate') || timed || (before && into !== before.shift)) {
    const day = (key) => shiftKey(key, -into);
    const switched = before && before.allDay !== form.allDay;
    const allDay = (key) => ({ date: key, ...(switched && { dateTime: null, timeZone: null }) });
    const moment = (key, time) => ({ ...(switched && { date: null }), dateTime: at(key, time).toISOString(), timeZone });
    body.start = form.allDay ? allDay(day(form.date)) : moment(day(form.date), form.start);
    body.end = form.allDay ? allDay(shiftKey(day(form.endDate), 1)) : moment(day(endKey(form)), form.end);
  }
  // The rule is written again with a new day, since the old one can name the old weekday
  if (!['never', 'custom'].includes(form.repeat) && (differs('repeat', 'until') || body.start)) body.recurrence = writeRepeat(form);
  return body;
}

/** The event moved by some days and minutes on the clock, and just as long as before. */
export function moveEvent(event, days, minutes) {
  const { start } = event;
  const moved = new Date(start.getFullYear(), start.getMonth(), start.getDate() + days, start.getHours(), start.getMinutes() + minutes);
  return { ...event, start: moved, end: new Date(+moved + (event.end - start)) };
}

/** How far to move an event that starts at `start`, so that it lands on a quarter hour of the same day. */
export function snapMinutes(start, dragged) {
  if (Math.abs(dragged) < 7.5) return 0;
  return Math.min(Math.max(Math.round((start + dragged) / 15) * 15, 0), 1425) - start;
}

export const moveRequest = ({ start, end }, timeZone) => ({
  start: { dateTime: start.toISOString(), timeZone },
  end: { dateTime: end.toISOString(), timeZone },
});

