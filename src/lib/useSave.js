import { useRef, useState } from 'react';

/** Runs a form's save once at a time. On failure the form stays open with what was typed and says why, which `whyNot` answers. */
export function useSave(whyNot) {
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
    if (!saved) setProblem(whyNot());
  };

  return { problem, saving, save, clear: () => setProblem('') };
}
