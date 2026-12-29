/** A person's initial in their color. Leave the person out for the whole family. */
export default function Face({ person }) {
  const initial = person ? Array.from(person.name?.trim() ?? '')[0]?.toUpperCase() ?? '?' : 'All';
  return <span className="face" style={person && { background: `var(--person-${person.tone})` }}>{initial}</span>;
}
