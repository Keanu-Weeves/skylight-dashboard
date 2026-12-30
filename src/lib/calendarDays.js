// Works out which day, row and column each calendar event belongs in. Everything uses this device's time zone.

const DAY_MINUTES = 24 * 60;
const SHORTEST = 30; // minutes tall, so that a short event can still be read

export const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
export const startOfDay = (date) => addDays(date, 0);
export const formatTime = (date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** The local date as YYYY-MM-DD, the format date inputs use. */
export const dateKey = (date) =>
  `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** The same day in another month, or that month's last day if it's shorter. */
export function addMonths(date, months) {
  const lastDay = new Date(date.getFullYear(), date.getMonth() + months + 1, 0).getDate();
  return new Date(date.getFullYear(), date.getMonth() + months, Math.min(date.getDate(), lastDay));
}

// How many days into its week a date is. Weeks start on Sunday (0) or Monday (1).
const intoWeek = (date, weekStart) => (date.getDay() - weekStart + 7) % 7;

export const weekDays = (date, weekStart = 0) => Array.from({ length: 7 }, (_, i) => addDays(date, i - intoWeek(date, weekStart)));

/** A list that begins with Sunday, begun with the first day of the week instead. */
export const fromWeekStart = (list, weekStart = 0) => [...list.slice(weekStart), ...list.slice(0, weekStart)];

/** The month as rows of seven days, with null for days outside it. */
export function monthWeeks(date, weekStart = 0) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const count = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const rows = Math.ceil((intoWeek(first, weekStart) + count) / 7);
  return Array.from({ length: rows }, (_, row) => Array.from({ length: 7 }, (_, column) => {
    const day = row * 7 + column - intoWeek(first, weekStart);
    return day >= 0 && day < count ? addDays(first, day) : null;
  }));
}

export function rangeLabel(days) {
  const [first, last] = [days[0], days[days.length - 1]];
  const month = (d) => d.toLocaleDateString('en-US', { month: 'short' });
  const year = first.getFullYear() === last.getFullYear() ? '' : `, ${first.getFullYear()}`;
  const end = first.getMonth() === last.getMonth() ? last.getDate() : `${month(last)} ${last.getDate()}`;
  return `${month(first)} ${first.getDate()}${year} – ${end}, ${last.getFullYear()}`;
}

/** The events to show for the people chosen. The whole family's are for everyone, and choosing nobody shows everything. */
export const eventsFor = (events, people) => (people.length === 0 ? events : events.filter((e) => e.personId === null || people.includes(e.personId)));

/** The events, with any for someone no longer in the family given to everyone, so that they still have a place on the calendar. */
export const knownPeople = (events, members) => events.map((event) => (
  event.personId === null || members.some(({ id }) => id === event.personId) ? event : { ...event, personId: null, tone: null }
));

/** The family member an event seems to be for, if it doesn't say: the name after the dash, or else one mentioned in the title. */
export function findMember(title, members = []) {
  const text = (title ?? '').normalize('NFC').toLowerCase();
  const named = members
    .map((member) => ({ member, name: (member.name ?? '').trim().normalize('NFC').toLowerCase() }))
    .filter(({ name }) => name)
    .sort((a, b) => b.name.length - a.name.length); // "Mary Ann" before "Ann"
  const mentions = ({ name }) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'u').test(text);
  };
  return (named.find(({ name }) => text.trimEnd().endsWith(`- ${name}`)) ?? named.find(mentions))?.member;
}

// An all-day date has no time zone. Reading "2026-12-29" as a Date would make it midnight UTC, the evening before in America.
function parseTime(time) {
  if (time?.dateTime) return new Date(time.dateTime);
  const [year, month, day] = (time?.date ?? '').split('-').map(Number);
  return new Date(year, month - 1, day);
}

// Where HearthOS keeps who an event is for, inside the Google event
export const PERSON_KEY = 'hearthosPerson';
export const FAMILY = 'family';

// And whether it's part of someone's ordinary work or school, which the calendar can fold away
export const KIND_KEY = 'hearthosKind';
export const [ROUTINE, PLAN] = ['routine', 'plan'];
/** Whether a title says so by itself. Only the whole title counts, so "Work party" and "No school" don't. */
export const isRoutineTitle = (title) => /^(work|school|preschool|day ?care)$/i.test(title.trim());

// "Dentist - Sam" without the name, or null if it doesn't end that way
export function titleWithoutName(title, name) {
  const text = title.normalize('NFC').trimEnd();
  const suffix = (name ?? '').trim().normalize('NFC');
  if (!suffix || !text.toLowerCase().endsWith(suffix.toLowerCase())) return null;
  return text.slice(0, text.length - suffix.length).match(/^(.*\S)\s*-\s*$/s)?.[1] ?? null;
}

/** An event from Google in the form the screens use, or null if it has no usable start. All-day events end at the start of the day after. */
export function toEvent(item, members) {
  const start = parseTime(item.start);
  if (Number.isNaN(start.getTime())) return null;
  const end = parseTime(item.end);
  const title = item.summary || 'Untitled Event';
  const stored = item.extendedProperties?.private;
  const personId = stored?.[PERSON_KEY];
  const member = personId === FAMILY ? undefined : members?.find((m) => m.id === personId) ?? findMember(title, members);
  const kind = [ROUTINE, PLAN].find((known) => known === stored?.[KIND_KEY]);
  const shortTitle = member ? titleWithoutName(title, member.name) : null;
  return {
    id: item.id,
    title: shortTitle ?? title,
    nameInTitle: shortTitle !== null,
    personId: member?.id ?? null,
    stored,
    kind: kind ?? null, // what someone chose, if they did
    routine: kind ? kind === ROUTINE : isRoutineTitle(shortTitle ?? title),
    location: item.location ?? '',
    seriesId: item.recurringEventId ?? null,
    recurrence: item.recurrence,
    hasGuests: Boolean(item.attendees?.some((guest) => !guest.self && !guest.resource)),
    // Invitations, birthdays and the like can only be changed where they came from
    canEdit: (item.eventType ?? 'default') === 'default' && (!item.organizer || item.organizer.self === true || item.guestsCanModify === true),
    start,
    end: end >= start ? end : start,
    allDay: !item.start.dateTime,
    tone: member?.tone ?? null, // whose color it takes, or null for the whole family
  };
}

// Belongs in the row above the hours: all-day events, and timed ones that last a day or more
export const isBanner = (event) => event.allDay || event.end - event.start >= DAY_MINUTES * 60 * 1000;

export const touchesDay = (event, day) => {
  const [from, to] = [startOfDay(day), addDays(day, 1)];
  return event.start < to && (event.end > from || (event.start >= from && event.end >= from));
};

// Earliest first, and the longest first when they start together
export const inOrder = (a, b) => a.start - b.start || b.end - a.end;

/** What a month's square lists: all-day events on each day they cover, then the day's other events by time. */
export function monthEvents(events, day) {
  const key = dateKey(day);
  const banners = events.filter((e) => isBanner(e) && touchesDay(e, day)).sort(inOrder);
  return [...banners, ...events.filter((e) => !isBanner(e) && dateKey(e.start) === key).sort(inOrder)];
}

const minutesIntoDay = (date) => date.getHours() * 60 + date.getMinutes();

/** Places a day's timed events, in minutes from midnight. Events that would overlap share the width. */
export function timedLayout(events, day) {
  const [dayStart, dayEnd] = [startOfDay(day), addDays(day, 1)];
  const placed = events
    .filter((event) => !isBanner(event) && touchesDay(event, day))
    .sort(inOrder)
    .map((event) => {
      const from = event.start < dayStart ? 0 : minutesIntoDay(event.start);
      const to = event.end >= dayEnd ? DAY_MINUTES : minutesIntoDay(event.end);
      const top = Math.min(from, DAY_MINUTES - SHORTEST);
      // When the clocks go back, an event can end earlier on the clock than it began
      return { event, top, height: Math.max(to - top, SHORTEST), column: 0, columns: 1 };
    })
    .sort((a, b) => a.top - b.top);

  let group = []; // events that overlap, directly or through one another
  let columnEnds = [];
  const finishGroup = () => {
    group.forEach((item) => { item.columns = columnEnds.length; });
    group = [];
    columnEnds = [];
  };
  for (const item of placed) {
    if (columnEnds.every((end) => end <= item.top)) finishGroup();
    const free = columnEnds.findIndex((end) => end <= item.top);
    item.column = free === -1 ? columnEnds.length : free;
    columnEnds[item.column] = item.top + item.height;
    group.push(item);
  }
  finishGroup();
  return placed;
}

/** When an upcoming event is, as briefly as Home needs. */
export function upcomingLabel(event, now) {
  const today = startOfDay(now);
  if (!event.allDay && event.start <= now) return 'Now';
  const isToday = event.start < addDays(today, 1);
  if (event.allDay && isToday) return 'Today';
  const time = event.allDay ? '' : formatTime(event.start);
  if (isToday) return time;
  let day = event.start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (event.start < addDays(today, 2)) day = 'Tomorrow';
  else if (event.start < addDays(today, 7)) day = event.start.toLocaleDateString('en-US', { weekday: 'short' });
  return `${day} ${time}`.trim();
}

/** An event's full date and time. */
export function describeWhen({ start, end, allDay }) {
  const day = (date) => date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const lastDay = allDay ? addDays(end, -1) : end;
  const sameDay = lastDay < start || dateKey(start) === dateKey(lastDay);
  if (allDay) return `${day(start)}${sameDay ? '' : ` – ${day(lastDay)}`}, all day`;
  return `${day(start)}, ${formatTime(start)} – ${sameDay ? '' : `${day(end)}, `}${formatTime(end)}`;
}

/** The event that's on now or comes next. All-day events and long trips don't count, as they would hide everything else. Work and school only do when nothing else is left. */
export function nextEvent(events, now) {
  const coming = events.filter((e) => !isBanner(e) && e.end > now);
  return coming.find((e) => !e.routine) ?? coming[0];
}

/** Today and tomorrow for Home. `next` is what's on now or coming up, and `earlier` counts the finished events left out. */
export function agenda(events, now) {
  const on = (day) => {
    const touching = events.filter((e) => touchesDay(e, day)).sort(inOrder);
    return [...touching.filter(isBanner), ...touching.filter((e) => !isBanner(e))];
  };
  const today = on(startOfDay(now));
  const finished = today.filter((e) => e.end <= now);
  const earlier = Math.max(0, finished.length - 1); // the latest stays, crowding out nothing still to come
  return {
    today: today.filter((e) => !finished.slice(0, earlier).includes(e)),
    tomorrow: on(addDays(now, 1)),
    next: nextEvent(today, now),
    earlier,
  };
}

/** An event's time in the list for one day. */
export function agendaLabel(event, day) {
  const [from, to] = [startOfDay(day), addDays(day, 1)];
  if (event.allDay || (event.start <= from && event.end >= to)) return 'All day';
  return event.start < from ? `Until ${formatTime(event.end)}` : formatTime(event.start);
}
