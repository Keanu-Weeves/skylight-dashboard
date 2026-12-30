import { useEffect, useRef, useState } from 'react';
import { snapMinutes } from './eventForm';

const HOLD_MS = 350; // on a touchscreen, so swiping and scrolling still work over events
const SLOP = 8; // pixels a finger or mouse can wander before it counts as moving
const EDGE = 48; // pixels from the top or bottom where the hours start to scroll

/**
 * Drags timed events around a grid of days: at once with a mouse, or after a press and hold with a finger.
 * Returns { event, days, minutes } while one is held, and a function that says whether a click was really the end of a drag.
 * Letting go where it started counts as a tap, which matters to anyone who presses slowly.
 */
export function useEventDrag({ areaRef, scrollRef, dayCount, topSpace, find, onHold, onMove, onTap }) {
  const [drag, setDrag] = useState(null);
  const latest = useRef(null);
  const dragged = useRef(false);
  useEffect(() => { latest.current = { dayCount, topSpace, find, onHold, onMove, onTap }; });

  useEffect(() => {
    const area = areaRef.current;
    const scroller = scrollRef.current;
    let press = null;

    const place = () => {
      const box = area.getBoundingClientRect();
      const count = latest.current.dayCount;
      const minute = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
      return {
        day: Math.min(count - 1, Math.max(0, Math.floor((press.x - box.left) / (box.width / count)))),
        minutes: (press.y - box.top) / minute - latest.current.topSpace,
      };
    };

    const update = () => {
      const at = place();
      const { event, from } = press;
      const start = event.start.getHours() * 60 + event.start.getMinutes();
      const next = { event, days: at.day - from.day, minutes: snapMinutes(start, at.minutes - from.minutes) };
      if (press.drag?.days === next.days && press.drag.minutes === next.minutes) return;
      press.drag = next;
      setDrag(next);
    };

    const scrollAtEdge = () => {
      const box = scroller.getBoundingClientRect();
      const header = scroller.firstElementChild.offsetHeight; // the days stay pinned above the hours
      const over = Math.min(0, press.y - (box.top + header + EDGE)) + Math.max(0, press.y - (box.bottom - EDGE));
      if (over) {
        scroller.scrollTop += Math.max(-12, Math.min(12, over / 4));
        update();
      }
      press.frame = requestAnimationFrame(scrollAtEdge);
    };

    const start = () => {
      press.started = true;
      dragged.current = true;
      latest.current.onHold();
      update();
      scrollAtEdge();
    };

    const finish = () => {
      clearTimeout(press.timer);
      cancelAnimationFrame(press.frame);
      press = null;
      setDrag(null);
      for (const [type, listener] of Object.entries(listeners)) window.removeEventListener(type, listener);
    };

    const listeners = {
      pointermove: (e) => {
        if (e.pointerId !== press.id) return;
        [press.x, press.y] = [e.clientX, e.clientY];
        if (press.started) update();
        else if (Math.hypot(press.x - press.startX, press.y - press.startY) > SLOP) {
          if (press.touch) finish(); // a swipe or a scroll
          else start();
        }
      },
      pointerup: (e) => {
        if (e.pointerId !== press.id) return;
        const { drag: last, touch } = press;
        finish();
        if (last && (last.days || last.minutes)) latest.current.onMove(last.event, last.days, last.minutes);
        else if (last && touch) latest.current.onTap(last.event); // touchscreens may not send a click after a hold
      },
      pointercancel: (e) => { if (e.pointerId === press.id) finish(); },
      keydown: (e) => { if (e.key === 'Escape') finish(); },
    };

    const down = (e) => {
      if (press) return;
      dragged.current = false;
      if (!e.isPrimary || e.button !== 0) return;
      const event = latest.current.find(e.target.closest('[data-event]')?.dataset.event);
      if (!event) return;
      press = { event, id: e.pointerId, touch: e.pointerType !== 'mouse', x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY };
      press.from = place();
      if (press.touch) press.timer = setTimeout(start, HOLD_MS);
      else e.stopPropagation(); // or the whole screen would swipe along
      for (const [type, listener] of Object.entries(listeners)) window.addEventListener(type, listener);
    };
    // Once an event is held, the finger moves it instead of scrolling
    const touchMove = (e) => { if (press?.started) e.preventDefault(); };
    const contextMenu = (e) => { if (press) e.preventDefault(); };

    area.addEventListener('pointerdown', down);
    area.addEventListener('touchmove', touchMove, { passive: false });
    area.addEventListener('contextmenu', contextMenu);
    return () => {
      if (press) finish();
      area.removeEventListener('pointerdown', down);
      area.removeEventListener('touchmove', touchMove);
      area.removeEventListener('contextmenu', contextMenu);
    };
  }, [areaRef, scrollRef]);

  // A keyboard's clicks have no detail, and never end a drag
  return [drag, (click) => click.detail > 0 && dragged.current];
}
