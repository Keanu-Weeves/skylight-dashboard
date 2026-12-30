import { useEffect, useRef, useState } from 'react';
import { dateKey, formatTime, fromWeekStart, monthEvents, monthWeeks } from '../lib/calendarDays';
import { toneStyle } from '../lib/look';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CELL_SPACE = 3.2; // rem: the padding, day number and gap in each square, from GridView.css
const PILL_SPACE = 1.75; // rem: each event and the gap below it

/** The whole month at once. Days with more events than fit say how many are left. */
export default function MonthGrid({ weekStart, date, events, now, onSelect, onOpenDay }) {
  const bodyRef = useRef(null);
  const [bodyHeight, setBodyHeight] = useState(0); // rem
  const weeks = monthWeeks(date, weekStart);
  const fits = Math.max(1, Math.floor((bodyHeight / weeks.length - CELL_SPACE) / PILL_SPACE));

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setBodyHeight(entry.contentRect.height / parseFloat(getComputedStyle(document.documentElement).fontSize)));
    observer.observe(bodyRef.current);
    return () => observer.disconnect();
  }, []);

  const renderDay = (day) => {
    const dayEvents = monthEvents(events, day);
    const shown = dayEvents.length > fits ? dayEvents.slice(0, fits - 1) : dayEvents;
    return (
      <div key={dateKey(day)} className={`month-day ${dateKey(day) === dateKey(now) ? 'is-today' : ''}`} onClick={(e) => { if (!e.target.closest('button')) onOpenDay(day); }}>
        <button className="day-number" aria-label={`Open ${day.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`} onClick={() => onOpenDay(day)}>{day.getDate()}</button>
        <div className="day-events-container">
          {shown.map((event) => (
            <button key={event.id} className="calendar-event-pill" style={toneStyle(event.tone)} onClick={() => onSelect(event)}>
              {!event.allDay && <span className="event-time">{formatTime(event.start)}</span>}
              <span className="event-summary">{event.title}</span>
            </button>
          ))}
          {shown.length < dayEvents.length && (
            <button className="more-events" onClick={() => onOpenDay(day)}>
              {shown.length ? `+${dayEvents.length - shown.length} more` : `${dayEvents.length} events`}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="month-grid-container">
      <div className="month-header-row">{fromWeekStart(DAY_NAMES, weekStart).map((d) => <div key={d} className="month-header-cell">{d}</div>)}</div>
      <div className="month-grid-body" ref={bodyRef} style={{ gridTemplateRows: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
        {weeks.flatMap((week, row) => week.map((day, column) => (
          day ? renderDay(day) : <div key={`empty-${row}-${column}`} className="month-day empty"></div>
        )))}
      </div>
    </div>
  );
}
