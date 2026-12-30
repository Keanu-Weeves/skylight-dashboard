const MINUTE = 60 * 1000;
const WAITS = [10 * 1000, MINUTE, 5 * MINUTE, 15 * MINUTE];

/** How long to wait before starting again. `past` is this function's last answer, and a quiet hour clears it. */
export function afterCrash(past, now) {
  const since = now - past?.time;
  const count = since >= 0 && since < 60 * MINUTE && past.count > 0 ? past.count : 0;
  return { count: count + 1, time: now, wait: WAITS[Math.min(count, WAITS.length - 1)] };
}

/** The parts of an error that go in a report. `at` is the first place in our own code, or empty. */
export function describeError(error, origin) {
  const text = (value) => (typeof value === 'string' ? value : '');
  const places = text(error?.stack).split('\n').filter((line) => line.includes(`${origin}/`)).map((line) => line.match(/([\w.-]+:\d+:\d+)\)?\s*$/)?.[1]);
  return {
    name: text(error?.name) || 'Error',
    message: text(error?.message),
    at: places.find(Boolean) ?? '',
  };
}

const OFFLINE = /failed to fetch|load failed|networkerror/i;

/** Leaves out lost connections, and errors from browser extensions. */
export const worthReporting = ({ name, message, at }) => Boolean(at) && !OFFLINE.test(message) && !['AbortError', 'TimeoutError'].includes(name);
