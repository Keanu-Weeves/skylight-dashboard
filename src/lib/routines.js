/** The time zone if this device knows it, or the device's own. */
export function safeTimeZone(zone) {
  try {
    if (typeof zone === 'string' && zone) return new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    // Not a zone this device knows
  }
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// Creating a formatter is slow and tasks are checked every second, so keep one per time zone
const formatters = new Map();
function formatterFor(zone) {
  if (!formatters.has(zone)) {
    formatters.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: safeTimeZone(zone), year: 'numeric', month: 'numeric', day: 'numeric' }));
  }
  return formatters.get(zone);
}

// The calendar date at home, held as midnight UTC so that clock changes can't shift it
function dateAtHome(date, zone) {
  const parts = Object.fromEntries(
    formatterFor(zone).formatToParts(date).map((part) => [part.type, Number(part.value)]),
  );
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
}

const DAY = 24 * 60 * 60 * 1000;
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Today's date at home as a number that days can be added to: midnight UTC in milliseconds. */
export const homeDay = (now, timeZone) => dateAtHome(now, timeZone).getTime();
export const addToDay = (day, days) => day + days * DAY;
export const weekdayOf = (day) => new Date(day).getUTCDay();

/** A day as the database writes it, such as 2026-12-30, and back. Anything that isn't a real date is null. */
export const dayKey = (day) => new Date(day).toISOString().slice(0, 10);
export function dayFromKey(key) {
  const day = typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) ? Date.parse(`${key}T00:00:00Z`) : NaN;
  return !Number.isNaN(day) && dayKey(day) === key ? day : null; // February 31st would become March
}

/** A day in words, such as formatDay(day, { weekday: 'long' }). */
export const formatDay = (day, options) => new Date(day).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });

// When the day, week or month containing this day began. Weeks start on Sunday (0) or Monday (1), like the calendar.
const PERIOD_START = {
  daily: (day) => day,
  weekly: (day, weekStart) => addToDay(day, -((weekdayOf(day) - weekStart + 7) % 7)),
  monthly: (day) => Date.UTC(new Date(day).getUTCFullYear(), new Date(day).getUTCMonth(), 1),
};

/** The days of the week a routine is for, in order, or null if any day will do. */
function chosenDays(task) {
  if (task.frequency !== 'weekly' || !Array.isArray(task.repeat_days)) return null;
  const days = [...new Set(task.repeat_days)].filter((day) => Number.isInteger(day) && day >= 0 && day <= 6).sort((a, b) => a - b);
  return days.length ? days : null;
}

// The last chosen day up to and including today
const lastChosen = (days, today) => {
  for (let day = today; ; day = addToDay(day, -1)) if (days.includes(weekdayOf(day))) return day;
};

/** Whether a task counts as done now. Routines only count if they were checked off since they last came due. */
export function isDone(task, now, timeZone, weekStart = 0) {
  if (!task.is_completed) return false;
  const completedAt = new Date(task.completed_at ?? NaN);
  if (!PERIOD_START[task.frequency] || Number.isNaN(completedAt.getTime())) return true;
  const today = homeDay(now, timeZone);
  const doneOn = homeDay(completedAt, timeZone);
  const days = chosenDays(task);
  if (days) return doneOn >= lastChosen(days, today);
  return PERIOD_START[task.frequency](doneOn, weekStart) === PERIOD_START[task.frequency](today, weekStart);
}

const REPEAT_LABELS = { daily: 'Every day', weekly: 'Every week', monthly: 'Every month' };

function daysLabel(days) {
  if (days.length === 7) return REPEAT_LABELS.daily;
  if (days.join() === '1,2,3,4,5') return 'Weekdays';
  if (days.join() === '0,6') return 'Weekends';
  if (days.length === 1) return `${formatDay(addToDay(0, days[0] - 4), { weekday: 'long' })}s`; // day 0 was a Thursday
  const names = days.map((day) => WEEKDAYS[day]);
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

function dateLabel(day, today) {
  const away = Math.round((day - today) / DAY);
  if (away === 0) return 'Today';
  if (away === 1) return 'Tomorrow';
  if (away > 1 && away < 7) return formatDay(day, { weekday: 'long' });
  if (away < 0 && away > -7) return `Was due ${formatDay(day, { weekday: 'short' })}`;
  const otherYear = new Date(day).getUTCFullYear() !== new Date(today).getUTCFullYear() && Math.abs(away) > 180;
  const date = formatDay(day, { month: 'short', day: 'numeric', ...(otherYear && { year: 'numeric' }) });
  return away < 0 ? `Was due ${date}` : date;
}

/** Everything the board shows about a task. `later` means it isn't due yet, so it doesn't count as left to do. */
export function taskState(task, now, timeZone, weekStart = 0) {
  const today = homeDay(now, timeZone);
  const done = isDone(task, now, timeZone, weekStart);
  const due = dayFromKey(task.due_on);
  const days = chosenDays(task);
  if (days) {
    const last = lastChosen(days, today);
    const later = !done && due !== null && last < due;
    const late = !done && !later && last < today;
    return { done, later, late, label: late ? dateLabel(last, today) : daysLabel(days) };
  }
  if (REPEAT_LABELS[task.frequency]) return { done, later: false, late: false, label: REPEAT_LABELS[task.frequency] };
  if (due === null) return { done, later: false, late: false, label: '' };
  return { done, later: !done && due > today, late: !done && due < today, label: dateLabel(due, today) };
}

/** The tasks for the board, in order: overdue, due today, any time, then later. Checking one off doesn't move it. */
export function boardTasks(tasks, now, timeZone, weekStart = 0) {
  const today = homeDay(now, timeZone);
  const place = (task) => {
    const { late, later, label } = taskState({ ...task, is_completed: false }, now, timeZone, weekStart);
    if (late) return 0;
    if (later) return 3;
    return label ? 1 : 2;
  };
  // A one-off task leaves the board the day after it's finished. It's still in the history.
  const finishedBefore = (task) => {
    if (REPEAT_LABELS[task.frequency] || !task.is_completed || !task.completed_at) return false;
    const at = new Date(task.completed_at);
    return !Number.isNaN(at.getTime()) && homeDay(at, timeZone) < today;
  };
  return tasks
    .filter((task) => !finishedBefore(task))
    .map((task) => ({ task, place: place(task), due: dayFromKey(task.due_on) ?? 0 }))
    .sort((a, b) => a.place - b.place || ([0, 3].includes(a.place) ? a.due - b.due : 0))
    .map(({ task }) => task);
}

/** How many tasks still need doing today. */
export const tasksLeft = (tasks, now, timeZone, weekStart = 0) => tasks.filter((task) => {
  const { done, later } = taskState(task, now, timeZone, weekStart);
  return !done && !later;
}).length;

/** What stops a task from being saved, or null. */
export function taskProblem(form) {
  if (!form.title.trim()) return 'The task needs a name.';
  if (form.frequency === 'one-off' && form.due_on && (dayFromKey(form.due_on) ?? 0) < Date.UTC(2000, 0)) return 'Check the year of the due date.';
  return null;
}

/** The columns to save. `before` is the task being edited, if there is one. */
export function taskFromForm(form, before, now, timeZone, weekStart = 0) {
  let days = chosenDays(form);
  const frequency = days?.length === 7 ? 'daily' : form.frequency;
  if (frequency === 'daily') days = null;
  let due = null;
  if (frequency === 'one-off') due = form.due_on || null;
  else if (days) {
    // A new schedule starts today, so days that passed before it existed are never late
    const same = before && chosenDays(before)?.join() === days.join();
    due = (same && before.due_on) || dayKey(homeDay(now, timeZone));
  }
  const row = { title: form.title.trim(), frequency, repeat_days: days, due_on: due, assigned_to: form.assigned_to ?? null };
  // A routine that's due again still says when it was last checked, which would make a one-off finished already
  if (frequency === 'one-off' && before?.is_completed && !isDone(before, now, timeZone, weekStart)) Object.assign(row, { is_completed: false, completed_at: null });
  return row;
}
