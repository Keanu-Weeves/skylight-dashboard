// Sorts a day's events into the rows of the week, and folds everyone's work and school into one line each.
import { addDays, inOrder, isBanner, isRoutineTitle, startOfDay, touchesDay, whoIn } from './calendarDays.js';

/** The parts of a day. Adding an event to one suggests `minutes` as its start. */
export const PARTS = [
  { name: 'Morning', until: 12, minutes: 9 * 60 },
  { name: 'Afternoon', until: 17, minutes: 13 * 60 },
  { name: 'Evening', until: 24, minutes: 18 * 60 },
];

export const DEFAULT_CALENDAR = { layout: 'person', fold: true };

/** The calendar layout saved on this screen. Anything missing or damaged goes back to the default. */
export function readCalendar(text) {
  let saved;
  try { saved = JSON.parse(text); } catch { /* damaged, so nothing is kept */ }
  return {
    layout: ['person', 'together'].includes(saved?.layout) ? saved.layout : DEFAULT_CALENDAR.layout,
    fold: typeof saved?.fold === 'boolean' ? saved.fold : DEFAULT_CALENDAR.fold,
  };
}

const length = (event) => event.end - event.start;

// `blocks` are the events whose hours stand for the rest, as every other event falls within one of them
function toRoutine(personId, events) {
  const named = events.filter((event) => isRoutineTitle(event.title));
  const longest = [...named, ...events.filter((event) => !named.includes(event))].sort((a, b) => length(b) - length(a));
  const blocks = longest.reduce((found, event) => (found.some((block) => block.start <= event.start && block.end >= event.end) ? found : [...found, event]), []).sort(inOrder);
  const main = blocks.length === 1 ? blocks[0] : null;
  return { personId, title: (main ?? named[0])?.title ?? 'Work or school', events, blocks, extra: main ? events.length - 1 : events.length };
}

/** Everything on one day. With `fold`, each person's work and school goes in `routines` instead of the parts of the day, or only that of `person`. */
export function dayBoard(events, day, fold, person) {
  const today = events.filter((event) => touchesDay(event, day)).sort(inOrder);
  const timed = today.filter((event) => !isBanner(event));
  const folded = fold ? timed.filter((event) => event.routine) : [];
  const plans = timed.filter((event) => !folded.includes(event));
  const hour = (event) => (event.start < startOfDay(day) ? 0 : event.start.getHours());
  return {
    allDay: today.filter(isBanner),
    routines: (person === undefined ? [...new Set(folded.flatMap(whoIn))] : [person])
      .map((id) => [id, folded.filter((event) => whoIn(event).includes(id))]).filter(([, theirs]) => theirs.length > 0).map(([id, theirs]) => toRoutine(id, theirs)),
    plans,
    parts: PARTS.map(({ until }, i) => plans.filter((event) => hour(event) < until && hour(event) >= (PARTS[i - 1]?.until ?? 0))),
  };
}

/** The whole family's line first, and then each person's in the usual order. */
export const inFamilyOrder = (routines, members) => [null, ...members.map(({ id }) => id)].flatMap((id) => routines.filter(({ personId }) => personId === id));

/** The events to draw in the hours: all but the folded ones, unless that person's line is open. */
export const shownInHours = (events, board, isOpen) => {
  const eventsOf = (open) => board.routines.filter(({ personId }) => isOpen(personId) === open).flatMap((routine) => routine.events);
  const [hidden, opened] = [eventsOf(false), eventsOf(true)];
  return events.filter((event) => !hidden.includes(event) || opened.includes(event));
};

// "9" or "8:15" where clocks have 12 hours, and the usual "09:00" where they have 24
function briefTime(date) {
  const text = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return /[ap]\.?m/i.test(text) ? text.replace(/\s*[ap]\.?m\.?/i, '').replace(':00', '') : text;
}

/** A person's work or school hours. Past two stretches, only when the first one starts. */
export function routineLabel({ blocks }, day) {
  if (blocks.length > 2) return `From ${briefTime(new Date(Math.max(blocks[0].start, startOfDay(day))))}`;
  return blocks.map(({ start, end }) => (
    start < startOfDay(day) && end < addDays(day, 1) ? `Until ${briefTime(end)}` : `${briefTime(start)}–${briefTime(end)}`
  )).join(', ');
}
