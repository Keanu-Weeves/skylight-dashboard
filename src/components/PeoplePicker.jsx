import Face from './Face';

/** Picks one person, or `none`, which is null and shows as `mark`. */
export default function PeoplePicker({ label, none, mark = 'All', members, value, onChange }) {
  return (
    <fieldset>
      <legend className="field-label">{label}</legend>
      <div className="people">
        {members.map((member) => (
          <button type="button" key={member.id} aria-pressed={value === member.id} aria-label={member.name} onClick={() => onChange(member.id)}><Face person={member} /></button>
        ))}
        <button type="button" aria-pressed={!members.some((member) => member.id === value)} aria-label={none} onClick={() => onChange(null)}><span className="face">{mark}</span></button>
      </div>
      {members.length === 0 && <p className="hint">Add your family in Settings to choose a person.</p>}
    </fieldset>
  );
}
