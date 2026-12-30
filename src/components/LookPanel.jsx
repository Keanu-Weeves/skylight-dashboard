import { useEffect, useRef } from 'react';
import Icon from './Icon';
import LookPickers from './LookPickers';
import './LookPanel.css';

/** The look of this screen, beside the screen it changes. */
export default function LookPanel({ look, onChange, onSleepSettings, onClose }) {
  const closeRef = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    closeRef.current.focus({ preventScroll: true });
    return () => before?.focus?.();
  }, []);

  return (
    <aside className="look-panel" aria-label="Look" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <header>
        <h2>Look</h2>
        <button ref={closeRef} className="round" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </header>
      <LookPickers look={look} onChange={onChange} />
      <button className="look-sleep" onClick={onSleepSettings}><Icon name="moon" />When this screen sleeps<Icon name="right" /></button>
      <p className="hint">Remembered on this screen only, so each display can look different.</p>
    </aside>
  );
}
