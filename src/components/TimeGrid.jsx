import { useLayoutEffect, useRef } from 'react';
import { bannerLayout, dateKey, formatTime, timedLayout } from '../lib/calendarDays';
import { moveEvent } from '../lib/eventForm';
import { toneStyle } from '../lib/look';
import { useEventDrag } from '../lib/useEventDrag';

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const TOP_SPACE = 30; // minutes, matching the space above 12 AM in GridView.css
const rem = (minutes) => `${minutes / 16}rem`;
const hourLabel = (h) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

/**
 * One or more days side by side, with an all-day row above the hours. One minute is a sixteenth of a rem tall, so the hours grow with the text.
 * Tapping an empty time adds an event there, and events that `canMove` can be dragged. `onHold` runs as one is picked up.
 */
export default function TimeGrid({ days, events, now, onSelect, onAdd, onOpenDay, canMove, onHold, onMove }) {
  const scrollRef = useRef(null);
  const daysRef = useRef(null);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const today = dateKey(now);
  const banners = bannerLayout(events, days);
  const columns = { gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` };

  // Open with the current time about a third of the way down
  const openAt = useRef(nowMinutes);
  useLayoutEffect(() => {
    const box = scrollRef.current;
    const minute = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
    box.scrollTop = (openAt.current + TOP_SPACE) * minute - box.clientHeight / 3;
  }, []);

  const [drag, wasDragged] = useEventDrag({
    areaRef: daysRef,
    scrollRef,
    dayCount: days.length,
    topSpace: TOP_SPACE,
    find: (id) => events.find((event) => event.id === id && canMove(event)),
    onHold,
    onMove,
    onTap: onSelect,
  });
  const held = drag && moveEvent(drag.event, drag.days, drag.minutes);

  const addAt = (e, day) => {
    if (wasDragged(e) || e.target.closest('[data-event]')) return;
    const box = e.currentTarget.getBoundingClientRect();
    onAdd(day, Math.floor(((e.clientY - box.top) / box.height) * 48) * 30);
  };

  const block = ({ event, top, height, column, columns: count }) => ({
    style: {
      top: rem(top), height: rem(height),
      left: `calc(${(column / count) * 100}% + 2px)`,
      width: `calc(${100 / count}% - 4px)`,
      ...toneStyle(event.tone),
    },
    children: (
      <>
        <span className={`event-title ${height < (count === 1 ? 60 : 75) ? 'one-line' : ''}`}>{event.title}</span>
        {height >= (count === 1 ? 45 : 75) && <span className="event-start">{formatTime(event.start)}</span>}
      </>
    ),
  });

  return (
    <div className="time-grid" ref={scrollRef}>
      <div className="time-grid-header">
        {days.length > 1 && (
          <div className="time-grid-row">
            <div className="time-gutter"></div>
            <div className="time-grid-days" style={columns}>
              {days.map((day) => (
                <button key={dateKey(day)} className="day-column-header" aria-label={`Open ${day.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}`} onClick={() => onOpenDay(day)}>
                  <span className="weekday-label">{day.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                  <span className={`date-number ${dateKey(day) === today ? 'is-today' : ''}`}>{day.getDate()}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {banners.length > 0 && (
          <div className="time-grid-row">
            <div className="time-gutter all-day-label">All day</div>
            <div className="time-grid-days all-day-events" style={columns}>
              {banners.map(({ event, from, to, lane, continuesBefore, continuesAfter }) => (
                <button
                  key={event.id}
                  className="all-day-event"
                  style={{ gridColumn: `${from + 1} / ${to + 2}`, gridRow: lane + 1, ...toneStyle(event.tone) }}
                  onClick={() => onSelect(event)}
                >
                  {continuesBefore && '‹ '}{event.title}{continuesAfter && ' ›'}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="time-grid-row">
        <div className="time-gutter time-column">
          {HOURS.map((h) => <div key={h} className="hour-slot"><span className="hour-text">{hourLabel(h)}</span></div>)}
        </div>
        <div className="time-grid-days" ref={daysRef} style={columns}>
          {days.map((day) => (
            <div key={dateKey(day)} className="day-column">
              <div className="day-column-grid" onClick={(e) => addAt(e, day)}>
                {HOURS.map((h) => <div key={h} className="grid-cell-line"></div>)}
                {timedLayout(events, day).map((item) => (
                  <button
                    key={item.event.id}
                    data-event={item.event.id}
                    className={`time-blocked-event ${drag?.event.id === item.event.id ? 'lifted' : ''}`}
                    onClick={(e) => { if (!wasDragged(e)) onSelect(item.event); }}
                    {...block(item)}
                  />
                ))}
                {held && timedLayout([held], day).map((item) => <div key="held" className="time-blocked-event held" {...block(item)} />)}
                {dateKey(day) === today && <div className="now-line" style={{ top: rem(nowMinutes) }}></div>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
