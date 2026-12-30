import { addDays, agendaLabel, dateKey, monthEvents } from '../lib/calendarDays';
import Face from './Face';

/** The days ahead as a list. Days with nothing on are left out. */
export default function AgendaList({ days, events, members, now, onSelect }) {
  const busy = days.map((day) => ({ day, events: monthEvents(events, day) })).filter((item) => item.events.length > 0);
  const name = (day) => {
    if (dateKey(day) === dateKey(now)) return 'Today';
    return dateKey(day) === dateKey(addDays(now, 1)) ? 'Tomorrow' : day.toLocaleDateString('en-US', { weekday: 'long' });
  };
  return (
    <div className="agenda">
      {busy.length === 0 && <p className="agenda-empty">Nothing planned on these days</p>}
      {busy.map(({ day, events: planned }) => (
        <section key={dateKey(day)}>
          <h2>{name(day)}<small>{day.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</small></h2>
          <div>
            {planned.map((event) => (
              <button key={event.id} className={`agenda-row ${event.end <= now ? 'past' : ''}`} onClick={() => onSelect(event)}>
                <time>{agendaLabel(event, day)}</time>
                <span><b>{event.title}</b>{event.location && <small>{event.location}</small>}</span>
                <Face person={members.find((member) => member.id === event.personId)} />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
