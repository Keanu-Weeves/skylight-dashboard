import { useLayoutEffect, useRef } from 'react';
import { bannerLayout, dateKey, formatTime, timedLayout } from '../lib/calendarDays';

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const TOP_SPACE = 30; // matches the space above 12 AM in GridView.css
const hourLabel = (h) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

/** One or more days side by side, with an all-day row above the hours. One minute is one pixel tall. */
export default function TimeGrid({ days, events, now, onSelect }) {
  const scrollRef = useRef(null);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const today = dateKey(now);
  const banners = bannerLayout(events, days);
  const columns = { gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` };

  // Open with the current time about a third of the way down
  const openAt = useRef(nowMinutes);
  useLayoutEffect(() => {
    const box = scrollRef.current;
    box.scrollTop = openAt.current + TOP_SPACE - box.clientHeight / 3;
  }, []);

  return (
    <div className="time-grid" ref={scrollRef}>
      <div className="time-grid-header">
        {days.length > 1 && (
          <div className="time-grid-row">
            <div className="time-gutter"></div>
            <div className="time-grid-days" style={columns}>
              {days.map((day) => (
                <div key={dateKey(day)} className="day-column-header">
                  <span className="weekday-label">{day.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                  <span className={`date-number ${dateKey(day) === today ? 'is-today' : ''}`}>{day.getDate()}</span>
                </div>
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
                  style={{ gridColumn: `${from + 1} / ${to + 2}`, gridRow: lane + 1, backgroundColor: `${event.userColor}33`, borderLeftColor: event.userColor }}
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
        <div className="time-grid-days" style={columns}>
          {days.map((day) => (
            <div key={dateKey(day)} className="day-column">
              <div className="day-column-grid">
                {HOURS.map((h) => <div key={h} className="grid-cell-line"></div>)}
                {timedLayout(events, day).map(({ event, top, height, column, columns: count }) => (
                  <button
                    key={event.id}
                    className="time-blocked-event"
                    style={{
                      top, height,
                      left: `calc(${(column / count) * 100}% + 2px)`,
                      width: `calc(${100 / count}% - 4px)`,
                      '--event-color': event.userColor,
                      '--event-tint': `${event.userColor}33`,
                    }}
                    onClick={() => onSelect(event)}
                  >
                    <span className="event-title">{event.title}</span>
                    {height >= 45 && <span className="event-start">{formatTime(event.start)}</span>}
                  </button>
                ))}
                {dateKey(day) === today && <div className="now-line" style={{ top: nowMinutes }}></div>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
