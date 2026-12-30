import { useState } from 'react';
import { describeWhen, toEvent } from '../lib/calendarDays';
import { formFromEvent } from '../lib/eventForm';
import { toneStyle } from '../lib/look';
import { deleteEvent, fetchEvent, saveProblem } from '../services/calendarService';
import Dialog from './Dialog';
import EventForm from './EventForm';
import Icon from './Icon';

/** An event's details, with ways to change or delete it. Pass `draft`, a filled-in form, instead of an event to add one. `calendars` are the family's shared ones, or null until they load. */
export default function EventDialog({ event, draft, members, calendars, onClose, onSaved }) {
  const [step, setStep] = useState(draft ? 'form' : 'details'); // or 'edit' and 'delete', which ask before going on
  const [editing, setEditing] = useState(null); // { before, eventId, scope }
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const repeats = Boolean(event?.seriesId);
  const names = (event?.people ?? []).map((id) => members.find((member) => member.id === id)?.name).filter(Boolean);
  const calendar = calendars?.find(({ id }) => id === event?.calendarId);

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
    setEditing({ before: formFromEvent(event), eventId: event.googleId, scope: repeats ? 'one' : undefined });
    go('form');
  };
  const editAll = () => attempt(async () => {
    const series = toEvent(await fetchEvent({ calendar: event.calendarId, id: event.seriesId }), members, calendars ?? []);
    setEditing({ before: formFromEvent(event, series), eventId: event.seriesId, scope: 'all' });
    setStep('form');
  });
  const remove = (id) => attempt(async () => {
    const deleted = { calendar: event.calendarId, id };
    await deleteEvent({ ...deleted, notify: event.hasGuests });
    onSaved({ deleted });
  });

  const label = draft ? 'Add an event' : event.title;
  return (
    <Dialog label={label} sticky={step === 'form'} onClose={busy ? undefined : onClose}>
      {step === 'form' ? (
        <>
          <h2>{draft ? 'Add an event' : editing.scope === 'all' ? 'Change every one' : 'Change event'}</h2>
          <EventForm start={draft ?? editing.before} {...editing} calendarId={event?.calendarId} members={members} calendars={calendars} onBusy={setBusy} onSaved={onSaved} onCancel={onClose} />
        </>
      ) : (
        <>
          <h2 className="event-heading"><i style={toneStyle(event.tone)}></i>{event.title}</h2>
          <p>{describeWhen(event)}</p>
          <ul className="event-facts">
            <li><Icon name="person" />{names.join(' and ') || 'Whole family'}</li>
            {calendar && calendars.length > 1 && <li><Icon name="calendar" />{calendar.name}</li>}
            {event.location && <li><Icon name="place" />{event.location}</li>}
            {repeats && <li><Icon name="repeat" />Repeats</li>}
          </ul>
          {event.hidden && <p className="hint">Only the time is shared for this one.</p>}
          {!event.canEdit && !event.hidden && <p className="hint">{calendar?.writable === false ? "This calendar is view only, so it can't be changed here." : 'Someone else set this up, so it can only be changed in Google Calendar.'}</p>}
          {step === 'edit' && <p className="event-ask">Change just this one, or every one?</p>}
          {step === 'delete' && <p className="event-ask">{repeats ? 'Delete just this one, or every one, past and future?' : 'Delete this event?'}{event.hasGuests && ' Google will email the guests.'}</p>}
          {problem && <p className="notice" role="alert">{problem}</p>}
          <footer>
            {step === 'details' && event.canEdit && (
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
            {step === 'delete' && <button className="solid" disabled={busy} onClick={() => remove(event.googleId)}>{busy ? 'Deleting…' : repeats ? 'Just this one' : 'Delete'}</button>}
          </footer>
        </>
      )}
    </Dialog>
  );
}
