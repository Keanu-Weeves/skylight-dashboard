import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * A window over the whole screen, menu included. Leave onClose out if there's nothing to go back to.
 * Set `sticky` if a stray tap outside would lose something typed.
 */
export default function Dialog({ label, onClose, wide = false, sticky = false, children }) {
  const boxRef = useRef(null);
  const pressedOutside = useRef(false); // so selecting text and letting go outside doesn't close it

  // Everything behind stays out of reach until this closes
  useEffect(() => {
    const root = document.getElementById('root');
    const before = document.activeElement;
    root.inert = true;
    if (!boxRef.current.contains(document.activeElement)) boxRef.current.focus();
    return () => {
      root.inert = false;
      before?.focus?.();
    };
  }, []);

  useEffect(() => {
    if (!onClose) return;
    const handleKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return createPortal(
    <div
      className="dialog-backdrop"
      onPointerDown={(e) => { pressedOutside.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (!sticky && pressedOutside.current && e.target === e.currentTarget) onClose?.(); }}
    >
      <div ref={boxRef} className={`dialog ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
