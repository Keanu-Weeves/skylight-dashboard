import { useState } from 'react';
import { describeWhen, toEvent } from '../lib/calendarDays';
import { formFromEvent } from '../lib/eventForm';
import { toneStyle } from '../lib/look';
import { deleteEvent, fetchEvent, saveProblem } from '../services/calendarService';
import Dialog from './Dialog';
import EventForm from './EventForm';
import Icon from './Icon';

/** An event's details, with ways to change or delete it. Pass `draft`, a filled-in form, instead of an event to add one. */
export default function EventDialog({ event, draft, members, token, onClose, onSaved }) {
  const [step, setStep] = useState(draft ? 'form' : 'details'); // or 'edit' and 'delete', which ask before going on
  const [editing, setEditing] = useState(null); // { before, eventId, scope }
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const repeats = Boolean(event?.seriesId);
  const person = members.find((member) => member.id === event?.personId);

  const go = (next) => { setProblem(''); setStep(next); };

  const attempt = async (work) => {
    setBusy(true);
    setProblem('');
    try {
      await work();
    } catch (error) {
      console.error('Google Calendar refused:', error);
      setProblem(saveProblem(error));
    }
    setBusy(false);
  };

  const editOne = () => {
    setEditing({ before: formFromEvent(event), eventId: event.id, scope: repeats ? 'one' : undefined });
    go('form');
  };
  const editAll = () => attempt(async () => {
    const series = toEvent(await fetchEvent(token, event.seriesId), members);
    setEditing({ before: formFromEvent(event, series), eventId: event.seriesId, scope: 'all' });
    setStep('form');
  });
  const remove = (id) => attempt(async () => {
    await deleteEvent(token, { id, notify: event.hasGuests });
    onSaved({ deletedId: id });
  });

  const label = draft ? 'Add an event' : event.title;
  return (
    <Dialog label={label} sticky={step === 'form'} onClose={busy ? undefined : onClose}>
      {step === 'form' ? (
        <>
          <h2>{draft ? 'Add an event' : editing.scope === 'all' ? 'Change every one' : 'Change event'}</h2>
          <EventForm start={draft ?? editing.before} {...editing} members={members} token={token} onBusy={setBusy} onSaved={onSaved} onCancel={onClose} />
        </>
      ) : (
        <>
          <h2 className="event-heading"><i style={toneStyle(event.tone)}></i>{event.title}</h2>
          <p>{describeWhen(event)}</p>
          <ul className="event-facts">
            <li><Icon name="person" />{person?.name ?? 'Whole family'}</li>
            {event.location && <li><Icon name="place" />{event.location}</li>}
            {repeats && <li><Icon name="repeat" />Repeats</li>}
          </ul>
          {!event.canEdit && <p className="hint">Someone else set this up, so it can only be changed in Google Calendar.</p>}
          {event.canEdit && !token && <p className="hint">Google Calendar isn't connected right now, so this can't be changed.</p>}
          {step === 'edit' && <p className="event-ask">Change just this one, or every one?</p>}
          {step === 'delete' && <p className="event-ask">{repeats ? 'Delete just this one, or every one, past and future?' : 'Delete this event?'}{event.hasGuests && ' Google will email the guests.'}</p>}
          {problem && <p className="notice" role="alert">{problem}</p>}
          <footer>
            {step === 'details' && event.canEdit && token && (
              <>
                <button className="quiet event-delete" onClick={() => go('delete')}>Delete</button>
                <button className="quiet" onClick={() => (repeats ? go('edit') : editOne())}>Edit</button>
              </>
            )}
            {step === 'details' && <button className="solid" onClick={onClose}>Done</button>}
            {step !== 'details' && <button className="quiet" disabled={busy} onClick={() => go('details')}>Back</button>}
            {step === 'edit' && (
              <>
                <button className="quiet" disabled={busy} onClick={editAll}>{busy ? 'Opening…' : 'Every one'}</button>
                <button className="solid" disabled={busy} onClick={editOne}>Just this one</button>
              </>
            )}
            {step === 'delete' && repeats && <button className="quiet" disabled={busy} onClick={() => remove(event.seriesId)}>Every one</button>}
            {step === 'delete' && <button className="solid" disabled={busy} onClick={() => remove(event.id)}>{busy ? 'Deleting…' : repeats ? 'Just this one' : 'Delete'}</button>}
          </footer>
        </>
      )}
    </Dialog>
  );
}
