import { describeWhen } from '../lib/calendarDays';
import { toneStyle } from '../lib/look';
import Dialog from './Dialog';

/** What an event is and when. Changes are made in Google Calendar. */
export default function EventDialog({ event, onClose }) {
  return (
    <Dialog label={event.title} onClose={onClose}>
      <h2 className="event-heading"><i style={toneStyle(event.tone)}></i>{event.title}</h2>
      <p>{describeWhen(event)}</p>
      <p className="hint">From Google Calendar. Change or delete it there.</p>
      <footer><button className="solid" onClick={onClose}>Done</button></footer>
    </Dialog>
  );
}
