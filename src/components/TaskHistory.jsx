import { useEffect, useState } from 'react';
import { addToDay, formatDay, homeDay, safeTimeZone } from '../lib/routines';
import { fetchHistory } from '../services/useLists';
import Dialog from './Dialog';
import Face from './Face';

function dayName(day, today) {
  if (day === today) return 'Today';
  if (day === addToDay(today, -1)) return 'Yesterday';
  return formatDay(day, { weekday: 'long', month: 'long', day: 'numeric' });
}

/** What was finished in the last two weeks. One-off tasks can go back on the board. */
export default function TaskHistory({ hubId, tasks, members, now, timeZone, onPutBack, onClose }) {
  const [history, setHistory] = useState(null);
  const [failed, setFailed] = useState(false);
  const [putBack, setPutBack] = useState([]);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let active = true;
    fetchHistory(hubId).then(
      (rows) => { if (active) setHistory(rows); },
      (error) => {
        console.error('Failed to load the task history:', error);
        if (active) setFailed(true);
      },
    );
    return () => { active = false; };
  }, [hubId]);

  const handlePutBack = async (item, task) => {
    setProblem('');
    if (await onPutBack(task)) setPutBack((was) => [...was, item.id]);
    else setProblem(`${item.title} wasn't put back. Check your connection and try again.`);
  };

  const today = homeDay(now, timeZone);
  const zone = safeTimeZone(timeZone);
  const days = new Map();
  for (const item of history ?? []) {
    if (putBack.includes(item.id)) continue;
    const day = homeDay(new Date(item.completed_at), timeZone);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(item);
  }
  // Only the latest time counts, since that's the one being taken back
  const canPutBack = (item) => {
    const task = tasks.find(({ id }) => id === item.task_id);
    return task?.frequency === 'one-off' && task.is_completed ? task : null;
  };

  return (
    <Dialog label="Finished tasks" onClose={onClose}>
      <h2>Finished in the last two weeks</h2>
      {failed && <p className="notice" role="alert">The history couldn't load. Close this and try again.</p>}
      {!history && !failed && <p className="empty">Loading…</p>}
      {history && days.size === 0 && <p className="empty">Nothing yet. Tasks show up here once they're checked off.</p>}
      {[...days].map(([day, items]) => (
        <section key={day} className="history-day">
          <h3>{dayName(day, today)}</h3>
          {items.map((item) => {
            const person = members.find(({ id }) => id === item.assigned_to);
            const task = canPutBack(item);
            return (
              <div key={item.id} className="history-row">
                {person ? <Face person={person} /> : <Face />}
                <span>{item.title}</span>
                {task
                  ? <button className="quiet" aria-label={`Put ${item.title} back`} onClick={() => handlePutBack(item, task)}>Put back</button>
                  : <time>{new Date(item.completed_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: zone })}</time>}
              </div>
            );
          })}
        </section>
      ))}
      {problem && <p className="notice" role="alert">{problem}</p>}
      <footer><button className="solid" onClick={onClose}>Done</button></footer>
    </Dialog>
  );
}
