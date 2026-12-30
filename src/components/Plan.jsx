import { addDays, agendaLabel } from '../lib/calendarDays';
import { toneStyle } from '../lib/look';
import { weekMenu } from '../lib/kitchen';
import { tasksLeft } from '../lib/routines';

const MOST_TOMORROW = 4;

/** Today and tomorrow, beside the scene. */
export default function Plan({ agenda, now, lists, timeZone, weekStart, unconnected, note, onOpenEvent, onNavigate, onConnect }) {
  const row = (event, day) => {
    const isNext = day === now && event === agenda.next;
    const past = event.end <= now;
    return (
      <button key={event.id} className={`plan-row ${isNext ? 'next' : ''} ${past ? 'past' : ''}`} style={isNext ? toneStyle(event.tone) : undefined} onClick={() => onOpenEvent(event)}>
        <time>{agendaLabel(event, day)}</time>
        <b>{event.title}</b>
        {isNext ? event.start <= now && <span>Now</span> : <i style={{ background: event.tone === null ? 'var(--muted)' : `var(--person-${event.tone}-mark)` }}></i>}
      </button>
    );
  };

  const dinners = lists.meals && weekMenu(lists.meals, now, timeZone)[0].meals.map((meal) => meal.title);
  const left = lists.tasks && tasksLeft(lists.tasks, now, timeZone, weekStart);
  // When they don't all fit, plans stay ahead of ordinary work and school
  const kept = [...(agenda?.tomorrow ?? [])].sort((a, b) => Number(a.routine) - Number(b.routine)).slice(0, MOST_TOMORROW);
  const more = (agenda?.tomorrow.length ?? 0) - kept.length;

  return (
    <>
      <h2>Today</h2>
      {note && <p className="plan-empty" role="status">{note}</p>}
      {!agenda && !note && <p className="plan-empty">Checking your calendar…</p>}
      {agenda?.earlier > 0 && <p className="plan-empty">{agenda.earlier} finished earlier</p>}
      {agenda?.today.map((event) => row(event, now))}
      {agenda && unconnected && <button className="plan-more" onClick={onConnect}>Connect a Google calendar</button>}
      {agenda?.today.length === 0 && !unconnected && !note && <p className="plan-empty">Nothing on the calendar</p>}
      <h2>Tomorrow</h2>
      {agenda?.tomorrow.filter((event) => kept.includes(event)).map((event) => row(event, addDays(now, 1)))}
      {agenda?.tomorrow.length === 0 && !unconnected && !note && <p className="plan-empty">Nothing on the calendar</p>}
      {more > 0 && <button className="plan-more" onClick={() => onNavigate('calendar')}>{more} more</button>}
      <div className="plan-foot">
        {dinners && <button onClick={() => onNavigate('kitchen')}><span>On the menu</span><strong>{dinners.join(', ') || 'Not planned yet'}</strong></button>}
        {lists.tasks && <button onClick={() => onNavigate('tasks')}><span>Tasks</span><strong>{left ? `${left} left to do` : 'All done'}</strong></button>}
      </div>
    </>
  );
}
