import { routineLabel } from '../lib/calendarBoard';
import Face from './Face';

/**
 * One person's work or school on a day, as a single line with the number of other events folded into it.
 * Tapping it opens those, or the event itself when there's nothing else. `showFace` is off where the row or column already says who.
 */
export default function RoutineLine({ routine, day, member, showFace, open, onToggle, onSelect }) {
  const { title, events, extra } = routine;
  const hours = routineLabel(routine, day);
  const single = events.length === 1;
  const count = extra > 0 && `${extra} ${extra < events.length ? 'more ' : ''}${extra === 1 ? 'event' : 'events'}`;
  return (
    <button
      className="routine"
      aria-expanded={single ? undefined : open}
      aria-label={[member?.name ?? 'Whole family', `${title} ${hours}`, count].filter(Boolean).join(', ')}
      onClick={() => (single ? onSelect(events[0]) : onToggle())}
    >
      {showFace && <Face person={member} />}
      <span>{!showFace && `${title} `}{hours}</span>
      {count && <b>{extra}</b>}
    </button>
  );
}
