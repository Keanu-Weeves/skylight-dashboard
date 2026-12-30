import { useRef, useState } from 'react';

const NOT_SAVED = "That didn't save. Check your connection and try again.";

/** Runs a form's save once at a time. On failure the form stays open with what was typed and says why. */
export function useSave() {
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false); // set at once, so a double tap can't save twice

  const save = async (wrong, work) => {
    if (savingRef.current) return;
    setProblem(wrong ?? '');
    if (wrong) return;
    savingRef.current = true;
    setSaving(true);
    const saved = await work();
    savingRef.current = false;
    setSaving(false);
    if (!saved) setProblem(NOT_SAVED);
  };

  return { problem, saving, save, clear: () => setProblem('') };
}
