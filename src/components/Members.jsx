import { useState } from 'react';
import { PERSON_COLORS } from '../lib/look';
import { LONGEST_NAME } from '../lib/setup';
import Face from './Face';
import Icon from './Icon';
import './Members.css';

/** Everyone in the family, to rename, recolor or remove. */
export default function Members({ members, onChange, onRemove }) {
  const [coloringId, setColoringId] = useState(null); // whose color is being chosen
  return members.map((member) => (
    <div key={member.id} className="member">
      <button
        type="button"
        className="member-face"
        aria-expanded={coloringId === member.id}
        aria-label={`Change ${member.name || 'this person'}'s color`}
        onClick={() => setColoringId(coloringId === member.id ? null : member.id)}
      >
        <Face person={member} />
      </button>
      <input type="text" className="input" aria-label="Name" maxLength={LONGEST_NAME} value={member.name} onChange={(e) => onChange(member.id, { name: e.target.value })} placeholder="Name" autoComplete="off" />
      <button type="button" className="round" aria-label={`Remove ${member.name || 'person'}`} onClick={() => onRemove(member.id)}><Icon name="close" /></button>
      {coloringId === member.id && (
        <div className="swatches" role="group" aria-label="Color">
          {PERSON_COLORS.map(({ name }, tone) => (
            <button key={name} type="button" aria-label={name} aria-pressed={member.tone === tone} style={{ background: `var(--person-${tone})` }} onClick={() => onChange(member.id, { tone })}></button>
          ))}
        </div>
      )}
    </div>
  ));
}
