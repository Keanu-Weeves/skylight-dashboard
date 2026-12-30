import { SLEEP_AFTER } from '../lib/look';

const ASLEEP = [{ id: 'clock', label: 'Scene and clock' }, { id: 'scene', label: 'Only the scene' }];

/** When this screen rests, and what it shows. Kept on this screen only, and applied right away. */
export default function SleepSettings({ look, onChange }) {
  const always = look.night && look.nightFrom === look.nightTo;
  return (
    <>
      <fieldset>
        <legend className="field-label">Sleep when nobody touches it</legend>
        <div className="segment compact">
          {SLEEP_AFTER.map((minutes) => <button type="button" key={minutes} aria-pressed={look.sleep === minutes} onClick={() => onChange({ sleep: minutes })}>{minutes ? `${minutes} min` : 'Never'}</button>)}
        </div>
      </fieldset>
      <fieldset>
        <legend className="field-label">While asleep, show</legend>
        <div className="segment compact">
          {ASLEEP.map(({ id, label }) => <button type="button" key={id} aria-pressed={look.asleep === id} onClick={() => onChange({ asleep: id })}>{label}</button>)}
        </div>
        {look.asleep === 'scene' && look.scene === 'none' && <p className="hint">No scene is chosen, so the clock stays.</p>}
      </fieldset>
      <fieldset>
        <label className="switch">Go dark at night<input type="checkbox" role="switch" checked={look.night} onChange={(e) => onChange({ night: e.target.checked })} /></label>
        {look.night && (
          <div className="night-times">
            {[['nightFrom', 'From'], ['nightTo', 'Until']].map(([name, label]) => (
              <label key={name} className="field"><span className="field-label">{label}</span>
                <input type="time" required value={look[name]} onChange={(e) => { if (e.target.value) onChange({ [name]: e.target.value }); }} />
              </label>
            ))}
          </div>
        )}
        <p className="hint">{always ? 'These are the same time, so it will never go dark.' : 'Shows only a dim clock on black, a minute after the last touch. A tap still wakes it.'}</p>
      </fieldset>
      <p className="hint">Remembered on this screen only, so a bedroom and a kitchen can differ.</p>
    </>
  );
}
