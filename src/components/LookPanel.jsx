import { useEffect, useRef } from 'react';
import { SCENES, SLEEP_AFTER, SCENE_GROUPS, THEMES, lookVariables } from '../lib/look';
import Icon from './Icon';
import './LookPanel.css';

const MODES = [
  { id: 'light', label: 'Light', hint: 'Always light.' },
  { id: 'dark', label: 'Dark', hint: 'Always dark.' },
  { id: 'auto', label: 'Auto', hint: 'Light by day, dark after sunset.' },
];

const ASLEEP = [{ id: 'clock', label: 'Scene and clock' }, { id: 'scene', label: 'Only the scene' }];

function Sample({ theme, dark }) {
  const colors = lookVariables(theme, dark);
  return <span style={{ background: colors['--bg'], color: colors['--ink'] }}>Aa<em style={{ background: colors['--accent'] }}></em></span>;
}

function thumbnail({ video, colors }) {
  if (video) return { backgroundImage: `url(/videos/${video}.webp)` };
  if (colors) return { backgroundImage: `linear-gradient(135deg, ${colors[1]}, ${colors[0]} 40%, ${colors[2]} 65%, ${colors[3]})` };
  return undefined;
}

/** Mode, theme, sleep and scene. Choices apply right away, so the screen behind is the preview. */
export default function LookPanel({ look, onChange, onClose }) {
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

      <div className="segment" role="group" aria-label="Mode">
        {MODES.map(({ id, label }) => <button key={id} aria-pressed={look.mode === id} onClick={() => onChange({ mode: id })}>{label}</button>)}
      </div>
      <p className="hint">{MODES.find(({ id }) => id === look.mode).hint}</p>

      <h3>Theme</h3>
      <div className="look-grid themes">
        {Object.entries(THEMES).map(([id, { name, note }]) => (
          <button key={id} aria-pressed={look.theme === id} onClick={() => onChange({ theme: id })}>
            <span className="look-sample" aria-hidden="true"><Sample theme={id} /><Sample theme={id} dark /></span>
            {name}<small>{note}</small>
          </button>
        ))}
      </div>

      <h3>Sleep when nobody touches it</h3>
      <div className="segment compact" role="group" aria-label="Sleep after">
        {SLEEP_AFTER.map((minutes) => (
          <button key={minutes} aria-pressed={look.sleep === minutes} onClick={() => onChange({ sleep: minutes })}>{minutes ? `${minutes} min` : 'Never'}</button>
        ))}
      </div>
      <div className="segment compact" role="group" aria-label="While asleep, show">
        {ASLEEP.map(({ id, label }) => <button key={id} aria-pressed={look.asleep === id} onClick={() => onChange({ asleep: id })}>{label}</button>)}
      </div>
      {look.asleep === 'scene' && look.scene === 'none' && <p className="hint">No scene is chosen, so the clock stays.</p>}

      <h3>Scene</h3>
      {SCENE_GROUPS.map((group) => (
        <section key={group.name} aria-label={group.name}>
          <h4>{group.name}</h4>
          <div className="look-grid scenes">
            {group.scenes.map((id) => (
              <button key={id} aria-pressed={look.scene === id} onClick={() => onChange({ scene: id })}>
                <span className={`look-thumb ${id === 'day' ? 'follows-day' : ''}`} style={thumbnail(SCENES[id])}></span>
                {SCENES[id].name}
              </button>
            ))}
          </div>
        </section>
      ))}
      <p className="hint">Remembered on this screen only, so each display can look different.</p>
    </aside>
  );
}
