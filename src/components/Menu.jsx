import Icon from './Icon';

const SCREENS = [
  { id: 'home', label: 'Home' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'kitchen', label: 'Kitchen' },
];

export default function Menu({ screen, onNavigate, lookOpen, onLook, onSettings }) {
  return (
    <nav className="menu" aria-label="Main">
      <img src="/logo.svg" alt="HearthOS" />
      {SCREENS.map(({ id, label }) => (
        <button key={id} className="menu-item" aria-current={id === screen ? 'page' : undefined} onClick={() => onNavigate(id)}>
          <Icon name={id} />{label}
        </button>
      ))}
      <button className="menu-item menu-end" aria-expanded={lookOpen} onClick={onLook}><Icon name="look" />Look</button>
      <button className="menu-item" onClick={onSettings}><Icon name="settings" />Settings</button>
    </nav>
  );
}
