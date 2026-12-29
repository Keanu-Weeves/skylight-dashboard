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

// When the day, week or month containing this date began. Weeks start on Sunday, like the calendar.
const PERIOD_START = {
  daily: (day) => day.getTime(),
  weekly: (day) => day.getTime() - day.getUTCDay() * 24 * 60 * 60 * 1000,
  monthly: (day) => Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1),
};

/** Whether a task counts as done now. Routines only count if they were checked off in the current day, week or month. */
export function isDone(task, now, timeZone) {
  if (!task.is_completed) return false;
  const periodStart = PERIOD_START[task.frequency];
  const completedAt = new Date(task.completed_at ?? NaN);
  if (!periodStart || Number.isNaN(completedAt.getTime())) return true;
  return periodStart(dateAtHome(completedAt, timeZone)) === periodStart(dateAtHome(now, timeZone));
}
