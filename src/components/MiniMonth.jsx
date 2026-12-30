import { addMonths, dateKey, fromWeekStart, monthEvents, monthWeeks } from '../lib/calendarDays';
import Icon from './Icon';

/** A small month beside the day, with a dot for each person who has something on. */
export default function MiniMonth({ weekStart, date, now, events, onPick }) {
  const dots = (day) => [...new Set(monthEvents(events, day).map((event) => event.tone))].slice(0, 3);
  return (
    <div className="mini-month">
      <header>
        <h3>{date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h3>
        <button className="round" onClick={() => onPick(addMonths(date, -1))} aria-label="Previous month"><Icon name="left" /></button>
        <button className="round" onClick={() => onPick(addMonths(date, 1))} aria-label="Next month"><Icon name="right" /></button>
      </header>
      <div className="mini-days">
        {fromWeekStart(['S', 'M', 'T', 'W', 'T', 'F', 'S'], weekStart).map((name, i) => <span key={i} aria-hidden="true">{name}</span>)}
        {monthWeeks(date, weekStart).flat().map((day, i) => (day ? (
          <button
            key={i}
            className={dateKey(day) === dateKey(now) ? 'is-today' : ''}
            aria-pressed={dateKey(day) === dateKey(date)}
            aria-label={day.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
            onClick={() => onPick(day)}
          >
            <span className="mini-number">{day.getDate()}</span>
            <span className="dots">{dots(day).map((tone) => <i key={tone} style={{ background: tone === null ? 'var(--muted)' : `var(--person-${tone}-mark)` }}></i>)}</span>
          </button>
        ) : <span key={i}></span>))}
      </div>
    </div>
  );
}
