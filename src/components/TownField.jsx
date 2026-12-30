import Icon from './Icon';
import './TownField.css';

const NOTES = {
  short: 'Keep typing a town or a zip code.',
  searching: 'Looking…',
  none: "No town in the United States matches that. Try a bigger one nearby, or a zip code.",
  failed: "The town search isn't answering, so this will be saved as you typed it. Include the state, such as Atlanta, GA.",
};

/** A town or zip code, with the places that match. `towns` comes from useTowns. */
export default function TownField({ label, towns, autoFocus }) {
  return (
    <div className="town-field">
      <label className="field"><span className="field-label">{label}</span>
        <input type="text" value={towns.text} onChange={(e) => towns.setText(e.target.value)} placeholder="Town or zip code" maxLength={80} autoComplete="off" spellCheck={false} autoFocus={autoFocus} />
      </label>
      <p className="hint" role="status">{towns.status === 'found' ? 'Tap yours.' : NOTES[towns.status]}</p>
      {towns.places.length > 0 && (
        <ul className="towns">
          {towns.places.map(({ label: town }) => (
            <li key={town}><button type="button" onClick={() => towns.choose(town)}><Icon name="place" />{town}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
