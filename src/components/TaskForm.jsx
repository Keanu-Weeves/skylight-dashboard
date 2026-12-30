import { useState } from 'react';
import { fromWeekStart } from '../lib/calendarDays';
import { WEEKDAYS, taskFromForm, taskProblem } from '../lib/routines';
import { newId } from '../lib/newId';
import { useSave } from '../lib/useSave';
import Dialog from './Dialog';
import PeoplePicker from './PeoplePicker';

const FREQUENCIES = [['one-off', 'Once'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Adds a task for `personId`, or changes `task`. */
export default function TaskForm({ task, personId, members, now, timeZone, weekStart, lists, onDelete, onClose }) {
  const [form, setForm] = useState(() => ({
    title: task?.title ?? '',
    frequency: task?.frequency ?? 'one-off',
    repeat_days: Array.isArray(task?.repeat_days) ? task.repeat_days : [],
    due_on: (task?.frequency ?? 'one-off') === 'one-off' ? task?.due_on ?? '' : '',
    assigned_to: task ? task.assigned_to ?? null : personId,
  }));
  const [id] = useState(newId);
  const { problem, saving, save, clear } = useSave(lists.whyNotSaved);
  const change = (values) => { setForm((was) => ({ ...was, ...values })); clear(); };
  const toggleDay = (day) => {
    setForm((was) => ({ ...was, repeat_days: was.repeat_days.includes(day) ? was.repeat_days.filter((d) => d !== day) : [...was.repeat_days, day] }));
    clear();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    save(taskProblem(form), async () => {
      const row = taskFromForm(form, task, now, timeZone, weekStart);
      const saved = await (task ? lists.change('tasks', [task], row) : lists.add('tasks', [{ id, is_completed: false, ...row }]));
      if (saved) onClose();
      return saved;
    });
  };

  const name = task ? 'Change task' : 'Add a task';
  return (
    <Dialog label={name} sticky onClose={saving ? undefined : onClose}>
      <h2>{name}</h2>
      <form onSubmit={handleSubmit} noValidate>
        <label className="field"><span className="field-label">What</span>
          <input type="text" maxLength={120} autoFocus={!task} autoComplete="off" value={form.title} onChange={(e) => change({ title: e.target.value })} />
        </label>
        <PeoplePicker label="Who" none="Anyone" members={members} value={form.assigned_to} onChange={(assigned_to) => change({ assigned_to })} />
        <fieldset>
          <legend className="field-label">How often</legend>
          <div className="segment">
            {FREQUENCIES.map(([value, label]) => <button type="button" key={value} aria-pressed={form.frequency === value} onClick={() => change({ frequency: value })}>{label}</button>)}
          </div>
        </fieldset>
        {form.frequency === 'weekly' && (
          <fieldset>
            <legend className="field-label">On these days</legend>
            <div className="day-picker">
              {fromWeekStart([0, 1, 2, 3, 4, 5, 6], weekStart).map((i) => <button type="button" key={i} aria-label={DAY_NAMES[i]} aria-pressed={form.repeat_days.includes(i)} onClick={() => toggleDay(i)}>{WEEKDAYS[i]}</button>)}
            </div>
            <p className="hint">{form.repeat_days.length ? 'It comes back on each of these days.' : 'With none chosen, any day of the week will do.'}</p>
          </fieldset>
        )}
        {form.frequency === 'one-off' && (
          <label className="field"><span className="field-label">Due (optional)</span>
            <input type="date" value={form.due_on} onChange={(e) => change({ due_on: e.target.value })} />
          </label>
        )}
        {problem && <p className="notice" role="alert">{problem}</p>}
        <footer>
          {task && <button type="button" className="quiet delete" disabled={saving} onClick={() => onDelete(task)}>Delete</button>}
          <button type="button" className="quiet" disabled={saving} onClick={onClose}>Cancel</button>
          <button type="submit" className="solid" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        </footer>
      </form>
    </Dialog>
  );
}
