import { useRef, useState } from 'react';
import { isRoutineTitle } from '../lib/calendarDays';
import { REPEATS, changedEvent, formProblem, withChange } from '../lib/eventForm';
import { TIME_ZONE, saveEvent, saveProblem } from '../services/calendarService';
import { newId } from '../lib/newId';
import Face from './Face';
import './EventForm.css';

/** Adds an event, or changes one. `eventId` and `before` are left out for a new one, and `scope` is 'one' or 'all' for a repeating one. */
export default function EventForm({ start, before, eventId, scope, members, token, onBusy, onSaved, onCancel }) {
  const [form, setForm] = useState(start);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false); // set at once, so a double tap can't save twice
  const [createId] = useState(() => newId().replaceAll('-', '')); // trying again can't add the event twice

  const change = (values) => { setForm((was) => withChange(was, values)); setProblem(''); };
  const custom = form.repeat === 'custom'; // its days are part of a rule this form can't show
  const changeRepeat = (repeat) => setForm((was) => (repeat === 'custom'
    ? { ...was, repeat, until: '', allDay: before.allDay, date: before.date, endDate: before.endDate, start: before.start, end: before.end }
    : { ...was, repeat }));
  const hasGuests = before?.source.hasGuests;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (savingRef.current) return;
    const wrong = token ? formProblem(form, before) : "Google Calendar isn't connected right now, so this can't be saved.";
    setProblem(wrong ?? '');
    if (wrong) return;
    const body = changedEvent(form, before, TIME_ZONE, members);
    if (Object.keys(body).length === 0) return onCancel(); // nothing to save

    savingRef.current = true;
    setSaving(true);
    onBusy(true);
    try {
      const item = await saveEvent(token, { id: eventId, createId, body, notify: hasGuests });
      onBusy(false);
      onSaved({ item });
    } catch (error) {
      console.error('Failed to save the event:', error);
      setProblem(saveProblem(error));
      setSaving(false);
      onBusy(false);
      savingRef.current = false;
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <label className="field"><span className="field-label">What</span>
        <input type="text" autoFocus={!before} autoComplete="off" value={form.title} onChange={(e) => change({ title: e.target.value })} />
      </label>
      <fieldset>
        <legend className="field-label">Who</legend>
        <div className="people">
          {[null, ...members].map((member) => (
            <button key={member?.id ?? 'family'} type="button" aria-pressed={form.personId === (member?.id ?? null)} aria-label={member?.name ?? 'Whole family'} onClick={() => change({ personId: member?.id ?? null })}>
              <Face person={member} />
            </button>
          ))}
        </div>
      </fieldset>
      <div className="event-rows">
        <label className="switch">All day
          <input type="checkbox" role="switch" checked={form.allDay} disabled={custom} onChange={(e) => change({ allDay: e.target.checked })} />
        </label>
        <div className="event-row">
          <span>{form.allDay ? 'First day' : 'Starts'}</span>
          <input type="date" aria-label="First day" value={form.date} disabled={custom} onChange={(e) => change({ date: e.target.value })} />
          {!form.allDay && <input type="time" aria-label="Start time" value={form.start} onChange={(e) => change({ start: e.target.value })} />}
        </div>
        <div className="event-row">
          <span>{form.allDay ? 'Last day' : 'Ends'}</span>
          <input type="date" aria-label="Last day" value={form.endDate} disabled={custom} onChange={(e) => change({ endDate: e.target.value })} />
          {!form.allDay && <input type="time" aria-label="End time" value={form.end} onChange={(e) => change({ end: e.target.value })} />}
        </div>
        {scope !== 'one' && (
          <label className="event-row"><span>Repeats</span>
            <select value={form.repeat} onChange={(e) => changeRepeat(e.target.value)}>
              {before?.repeat === 'custom' && <option value="custom">Custom schedule</option>}
              {REPEATS.filter(({ id }) => id !== 'never' || scope !== 'all').map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
        {scope !== 'one' && !['never', 'custom'].includes(form.repeat) && (
          <label className="event-row"><span>Until</span>
            <input type="date" value={form.until} onChange={(e) => change({ until: e.target.value })} />
          </label>
        )}
        {!form.allDay && (
          <label className="switch">Part of work or school
            <input type="checkbox" role="switch" checked={form.routine ?? isRoutineTitle(form.title)} onChange={(e) => change({ routine: e.target.checked })} />
          </label>
        )}
        <label className="event-row"><span>Where</span>
          <input type="text" autoComplete="off" placeholder="Optional" value={form.location} onChange={(e) => change({ location: e.target.value })} />
        </label>
      </div>
      {hasGuests && <p className="hint">Google will email the guests about this change.</p>}
      {problem && <p className="notice" role="alert">{problem}</p>}
      <footer>
        <button type="button" className="quiet" disabled={saving} onClick={onCancel}>Cancel</button>
        <button type="submit" className="solid" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </footer>
    </form>
  );
}
