import Icon from './Icon';

/** Something to tick off. The whole row ticks it, and the pencil changes it. */
export default function CheckRow({ label, note, late, done, onToggle, onEdit }) {
  return (
    <div className="check-row">
      <button className="check" role="checkbox" aria-checked={done} onClick={onToggle}>
        <i><Icon name="check" /></i>
        <span><b>{label}</b>{note && <small className={late ? 'late' : ''}>{note}</small>}</span>
      </button>
      <button className="round edit" aria-label={`Change ${label}`} onClick={onEdit}><Icon name="edit" /></button>
    </div>
  );
}
