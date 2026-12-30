import { SCENES, SCENE_GROUPS, THEMES, lookVariables } from '../lib/look';
import './LookPickers.css';

const MODES = [
  { id: 'light', label: 'Light', hint: 'Always light.' },
  { id: 'dark', label: 'Dark', hint: 'Always dark.' },
  { id: 'auto', label: 'Auto', hint: 'Light by day, dark after sunset.' },
];

function Sample({ theme, dark }) {
  const colors = lookVariables(theme, dark);
  return <span style={{ background: colors['--bg'], color: colors['--ink'] }}>Aa<em style={{ background: colors['--accent'] }}></em></span>;
}

function thumbnail({ video, colors }) {
  if (video) return { backgroundImage: `url(/videos/${video}.webp)` };
  if (colors) return { backgroundImage: `linear-gradient(135deg, ${colors[1]}, ${colors[0]} 40%, ${colors[2]} 65%, ${colors[3]})` };
  return undefined;
}

/** Mode, theme and scene. Choices apply right away, so the screen behind is the preview. */
export default function LookPickers({ look, onChange }) {
  return (
    <div className="look-pickers">
      <div className="segment" role="group" aria-label="Mode">
        {MODES.map(({ id, label }) => <button type="button" key={id} aria-pressed={look.mode === id} onClick={() => onChange({ mode: id })}>{label}</button>)}
      </div>
      <p className="hint">{MODES.find(({ id }) => id === look.mode).hint}</p>

      <h3>Theme</h3>
      <div className="look-grid themes">
        {Object.entries(THEMES).map(([id, { name, note }]) => (
          <button type="button" key={id} aria-pressed={look.theme === id} onClick={() => onChange({ theme: id })}>
            <span className="look-sample" aria-hidden="true"><Sample theme={id} /><Sample theme={id} dark /></span>
            {name}<small>{note}</small>
          </button>
        ))}
      </div>

      <h3>Scene</h3>
      {SCENE_GROUPS.map((group) => (
        <section key={group.name} aria-label={group.name}>
          <h4>{group.name}</h4>
          <div className="look-grid scenes">
            {group.scenes.map((id) => (
              <button type="button" key={id} aria-pressed={look.scene === id} onClick={() => onChange({ scene: id })}>
                <span className={`look-thumb ${id === 'day' ? 'follows-day' : ''}`} style={thumbnail(SCENES[id])}></span>
                {SCENES[id].name}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
