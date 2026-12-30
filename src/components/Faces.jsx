import { whoIn } from '../lib/calendarDays';
import Face from './Face';

/** Everyone an event is for. */
export default function Faces({ event, members }) {
  return <span className="faces">{whoIn(event).map((id) => <Face key={id ?? 'family'} person={members.find((member) => member.id === id)} />)}</span>;
}
