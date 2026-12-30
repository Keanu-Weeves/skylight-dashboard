import { useEffect, useRef, useState } from 'react';
import { createSleeper } from './sleep';

// A half-filled form is never put away
const formIsOpen = () => Boolean(document.querySelector('.dialog form'));

/** Whether the screen is asleep, and a function that puts it to sleep now. `onSleep` runs as it falls asleep. */
export function useSleep(minutes, enabled, onSleep) {
  const [asleep, setAsleep] = useState(false);
  const sleeperRef = useRef(null);
  const onSleepRef = useRef(onSleep);
  useEffect(() => { onSleepRef.current = onSleep; });

  useEffect(() => {
    if (!enabled) return;
    const sleeper = createSleeper((value) => {
      setAsleep(value);
      if (!value) return;
      document.activeElement?.blur?.();
      onSleepRef.current();
    });
    sleeperRef.current = sleeper;

    const stopIf = (stop, event) => {
      if (!stop) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    let place = '';
    const listeners = {
      pointerdown: (e) => stopIf(sleeper.press(), e),
      click: (e) => stopIf(sleeper.click(), e),
      keydown: (e) => stopIf(sleeper.press(), e),
      wheel: () => sleeper.touched(),
      input: () => sleeper.touched(),
      pointermove: (e) => {
        // Browsers also send this when the page moves under a mouse that's still
        const moved = `${e.screenX},${e.screenY}`;
        if (moved !== place) sleeper.touched();
        place = moved;
      },
    };
    for (const [type, listener] of Object.entries(listeners)) window.addEventListener(type, listener, { capture: true });
    return () => {
      for (const [type, listener] of Object.entries(listeners)) window.removeEventListener(type, listener, { capture: true });
      sleeperRef.current = null;
      setAsleep(false);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => sleeperRef.current?.check(minutes, formIsOpen()), 1000);
    return () => clearInterval(timer);
  }, [minutes, enabled]);

  return [asleep, () => sleeperRef.current?.sleep()];
}
