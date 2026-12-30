const MINUTE = 60 * 1000;

/**
 * Decides when an untouched screen sleeps, and which taps only wake it.
 * `press` and `click` answer whether that tap should be kept from doing anything else.
 */
export function createSleeper(onChange, now = Date.now) {
  let asleep = false;
  let lastTouch = now();
  let waking = false; // the press that woke the screen hasn't become a click yet

  const set = (value) => {
    lastTouch = now();
    if (asleep === value) return;
    asleep = value;
    onChange(value);
  };

  return {
    touched: () => { lastTouch = now(); },
    sleep: () => set(true),
    check: (minutes, blocked) => {
      if (!asleep && minutes && !blocked && now() - lastTouch >= minutes * MINUTE) set(true);
    },
    press: () => {
      waking = asleep;
      set(false);
      return waking;
    },
    click: () => {
      const stop = waking || asleep;
      waking = false;
      set(false);
      return stop;
    },
  };
}
