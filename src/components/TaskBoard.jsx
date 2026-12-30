import { useState } from 'react';
import { boardTasks, taskState, tasksLeft } from '../lib/routines';
import CheckRow from './CheckRow';
import Face from './Face';
import Icon from './Icon';
import TaskForm from './TaskForm';
import TaskHistory from './TaskHistory';

/** Tasks, with a column for each person and one for anyone. */
export default function TaskBoard({ lists, hubId, members, now, timeZone, weekStart, say }) {
  const [form, setForm] = useState(null); // { task } to change one, or { personId } to add one
  const [showHistory, setShowHistory] = useState(false);

  const board = boardTasks(lists.tasks, now, timeZone, weekStart);
  const left = tasksLeft(board, now, timeZone, weekStart);
  const ready = lists.loaded.tasks;
  const waiting = lists.status === 'failed' ? "Couldn't load" : 'Loading…';

  const toggle = (task, done) => say(lists.change('tasks', [task], {
    is_completed: !done,
    completed_at: done ? null : new Date().toISOString(), // the database records its own time
  }));

  const remove = (task) => {
    setForm(null);
    say(lists.remove('tasks', [task]), `${task.title} deleted`, () => say(lists.add('tasks', [task])));
  };

  const column = (member) => {
    const id = member?.id ?? null;
    const known = (task) => members.some((m) => m.id === task.assigned_to);
    const mine = board
      .filter((task) => (member ? task.assigned_to === id : !known(task)))
      .map((task) => ({ task, ...taskState(task, now, timeZone, weekStart) }));
    const due = mine.filter(({ later }) => !later);
    const done = due.filter((item) => item.done).length;
    const mark = member ? `var(--person-${member.tone}-mark)` : 'var(--accent)';
    const name = member?.name ?? 'Anyone';
    return (
      <section key={id ?? 'anyone'} className="person-tasks" aria-label={name} style={{ '--mark': mark }}>
        <header>
          <span className="ring" style={{ '--part': `${due.length ? (done / due.length) * 100 : 0}%` }}><Face person={member} /></span>
          <div>
            <h2>{name}</h2>
            <p>{!ready ? waiting : due.length ? `${done} of ${due.length}` : 'Nothing today'}</p>
          </div>
          <button className="round" aria-label={`Add a task for ${member ? name : 'anyone'}`} onClick={() => setForm({ personId: id })}><Icon name="plus" /></button>
        </header>
        {mine.map((item) => (
          <CheckRow key={item.task.id} label={item.task.title} note={item.label} late={item.late} done={item.done} onToggle={() => toggle(item.task, item.done)} onEdit={() => setForm({ task: item.task })} />
        ))}
      </section>
    );
  };

  return (
    <>
      <header className="screen-header">
        <h1>Tasks</h1>
        {ready && <p>{left ? `${left} left to do` : board.length ? 'Everything is done' : 'Nothing to do yet'}</p>}
        <button className="quiet" onClick={() => setShowHistory(true)}>History</button>
        <button className="solid" onClick={() => setForm({ personId: null })}>Add a task</button>
      </header>
      <div className="task-columns">{[...members, null].map(column)}</div>
      {form && <TaskForm {...form} members={members} now={now} timeZone={timeZone} weekStart={weekStart} lists={lists} onDelete={remove} onClose={() => setForm(null)} />}
      {showHistory && <TaskHistory hubId={hubId} tasks={lists.tasks} members={members} now={now} timeZone={timeZone} onPutBack={(task) => toggle(task, true)} onClose={() => setShowHistory(false)} />}
    </>
  );
}
