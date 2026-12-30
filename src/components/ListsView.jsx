import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLists } from '../services/useLists';
import Kitchen from './Kitchen';
import TaskBoard from './TaskBoard';
import './ListsView.css';

const TOAST_MS = 8000;
const NOT_SAVED = "That didn't save, so it was undone. Check your connection and try again.";

/** Tasks and Kitchen. They share this view so their live updates are only subscribed to once. */
export default function ListsView({ section, hubData, hubMembers = [], currentTime, timeZone }) {
  const lists = useLists(hubData?.id);
  const [toast, setToast] = useState(null); // { text, undo }

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  /** Says what happened once it's saved, with a way back, or that it wasn't saved. */
  const say = useCallback(async (saving, text, undo) => {
    const saved = await saving; // an earlier Undo stays until there's something new to say
    if (!saved) setToast({ text: NOT_SAVED });
    else if (text) setToast({ text, undo });
    return saved;
  }, []);

  // Nothing here changes faster than the minute, so slower tablets needn't work it out every second
  const minute = Math.floor(currentTime.getTime() / 60000);
  const now = useMemo(() => new Date(minute * 60000), [minute]);
  const Screen = section === 'kitchen' ? Kitchen : TaskBoard;
  return (
    <div className="lists-screen">
      {lists.status === 'failed' && (
        <p className="notice" role="alert">Some of your lists couldn't load. <button onClick={lists.retry}>Try again</button></p>
      )}
      <Screen lists={lists} hubId={hubData?.id} members={hubMembers} now={now} timeZone={timeZone} say={say} />
      <div className="toast-place" role="status">
        {toast && (
          <p className="toast">{toast.text}{toast.undo && <button onClick={() => { toast.undo(); setToast(null); }}>Undo</button>}</p>
        )}
      </div>
    </div>
  );
}
