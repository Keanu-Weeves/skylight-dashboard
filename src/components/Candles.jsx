import { useState } from 'react';
import './Candles.css';

const HEIGHTS = [6.4, 8.2, 5.2, 7.2, 4.6, 7.8]; // rem, so the row looks gathered rather than bought

/** A lit candle for each person, on the mantel. Tapping one blows it out, or lights it again. */
export default function Candles({ members }) {
  const [out, setOut] = useState([]); // ids
  const toggle = (id) => setOut((was) => (was.includes(id) ? was.filter((other) => other !== id) : [...was, id]));
  return (
    <div className="mantel">
      <div className={`candles ${members.length > 7 ? 'many' : ''}`}>
        {members.map((member, i) => {
          const lit = !out.includes(member.id);
          return (
            <button
              key={member.id}
              type="button"
              className={`candle ${lit ? '' : 'out'}`}
              style={{ '--wax': `var(--person-${member.tone}-mark)`, '--tall': `${HEIGHTS[i % HEIGHTS.length]}rem`, '--beat': `${2.1 + (i % 5) * 0.37}s` }}
              aria-label={`${lit ? 'Blow out' : 'Light'} ${member.name || 'this'}'s candle`}
              onClick={() => toggle(member.id)}
            >
              <span className="flame"></span>
              <span className="wax"></span>
              <span className="candle-name">{member.name}</span>
            </button>
          );
        })}
      </div>
      <div className="shelf"></div>
    </div>
  );
}
