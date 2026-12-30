import { useEffect, useRef, useState } from 'react';
import { isDemo, leaveDemo } from '../demo/mode';
import { cleanFamilyName, newMember } from '../lib/setup';
import { saveFailure } from '../lib/saveFailure';
import { fetchHub, saveHub } from '../services/hubService';
import { downloadExport } from '../services/exportService';
import { signOut } from '../services/googleAuth';
import { useTowns } from '../services/useTowns';
import Calendars from './Calendars';
import Dialog from './Dialog';
import Icon from './Icon';
import Members from './Members';
import SleepSettings from './SleepSettings';
import TownField from './TownField';
import './SettingsModal.css';

const SECTIONS = [
  { id: 'family', name: 'Family', icon: 'person' },
  { id: 'calendars', name: 'Calendars', icon: 'calendar' },
  { id: 'home', name: 'Home', icon: 'home' },
  { id: 'screen', name: 'Screen', icon: 'moon' },
  { id: 'account', name: 'Account', icon: 'settings' },
];

function Account({ session }) {
  const [state, setState] = useState(''); // '', 'working', 'done' or 'failed'
  const handleExport = async () => {
    setState('working');
    try {
      await downloadExport(session.user.id);
      setState('done');
    } catch (error) {
      console.error('The download failed:', error);
      setState('failed');
    }
  };
  return (
    <>
      <h3>Your data</h3>
      <p className="hint">Everyone’s tasks, dinners, favorites and groceries in one file that’s yours to keep. Your events stay in Google Calendar.</p>
      <button type="button" className="quiet outlined" disabled={state === 'working'} onClick={handleExport}>{state === 'working' ? 'Gathering it up…' : 'Download our data'}</button>
      <p className="hint" role="status">
        {state === 'done' && 'Your download has started.'}
        {state === 'failed' && "Something couldn't be loaded, so no file was made. Try again in a minute."}
      </p>
      <h3>{isDemo ? 'The demo' : 'Signed in'}</h3>
      <p className="hint">{isDemo ? 'Nothing you change here is saved.' : session.user.email}</p>
      <button type="button" className="quiet outlined" onClick={isDemo ? leaveDemo : signOut}>{isDemo ? 'Leave the demo' : 'Sign out'}</button>
    </>
  );
}

// Family and Home are saved together. The other sections take effect as they're changed.
function SettingsForm({ session, saved, look, startAt, notice, onCalendars, onLook, onClose, onSaved }) {
  const [section, setSection] = useState(startAt);
  const [familyName, setFamilyName] = useState(saved.hub.family_name ?? '');
  const [members, setMembers] = useState(saved.members);
  const [removedIds, setRemovedIds] = useState([]);
  const [weekStart, setWeekStart] = useState(saved.hub.week_starts_on ?? 0);
  const towns = useTowns(saved.hub.weather_location ?? '');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false); // set at once, so a double tap can't save twice

  const changed = familyName !== (saved.hub.family_name ?? '') || members !== saved.members
    || weekStart !== (saved.hub.week_starts_on ?? 0) || towns.typed !== (saved.hub.weather_location ?? '');
  const canSave = changed || section === 'family' || section === 'home'; // so changes aren't lost by closing from another section
  const stop = (where, why) => { setSection(where); setProblem(why); };
  const handleSave = async (e) => {
    e.preventDefault();
    if (savingRef.current || !canSave) return;
    if (!familyName.trim()) return stop('family', 'Your family needs a name.');
    if (members.some((m) => !m.name?.trim())) return stop('family', 'Every person needs a name. Add one, or remove the empty row.');
    if (!towns.settled) return stop('home', 'Choose your town from the list, or clear it to go without a forecast.');
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      await saveHub({ hubId: saved.hub.id, familyName: cleanFamilyName(familyName), location: towns.typed, members, removedIds, weekStart });
      onSaved();
      return;
    } catch (error) {
      console.error('Settings were not saved:', error);
      setProblem(saveFailure({ error, status: error.status }));
    }
    savingRef.current = false;
    setSaving(false);
  };

  return (
    <form className="settings" onSubmit={handleSave} noValidate>
      <nav aria-label="Settings">
        <h2>Settings</h2>
        {SECTIONS.map(({ id, name, icon }) => (
          <button key={id} type="button" aria-current={section === id ? 'true' : undefined} onClick={() => setSection(id)}><Icon name={icon} />{name}</button>
        ))}
      </nav>
      <div className="settings-section">
        {section === 'family' && (
          <>
            <label className="field"><span className="field-label">Family name</span>
              <input type="text" value={familyName} onChange={(e) => setFamilyName(e.target.value)} placeholder="Rivera" maxLength={60} autoComplete="off" />
            </label>
            <fieldset>
              <legend className="field-label">People</legend>
              <Members
                members={members}
                onChange={(id, change) => setMembers(members.map((m) => (m.id === id ? { ...m, ...change } : m)))}
                onRemove={(id) => { setMembers(members.filter((m) => m.id !== id)); setRemovedIds([...removedIds, id]); }}
              />
              <button type="button" className="quiet add-member" onClick={() => setMembers([...members, newMember(members)])}><Icon name="plus" />Add a person</button>
            </fieldset>
          </>
        )}
        {section === 'calendars' && <Calendars members={saved.members} notice={notice} onChanged={onCalendars} />}
        {section === 'home' && (
          <>
            <TownField label="Where you live, for the weather" towns={towns} />
            <fieldset>
              <legend className="field-label">Weeks start on</legend>
              <div className="segment">
                {['Sunday', 'Monday'].map((day, i) => <button key={day} type="button" aria-pressed={weekStart === i} onClick={() => setWeekStart(i)}>{day}</button>)}
              </div>
              <p className="hint">Weekly tasks also start fresh on this day.</p>
            </fieldset>
          </>
        )}
        {section === 'screen' && <SleepSettings look={look} onChange={onLook} />}
        {section === 'account' && <Account session={session} />}
      </div>
      <footer>
        {problem && <p className="notice" role="alert">{problem}</p>}
        <button type="button" className="quiet" disabled={saving} onClick={onClose}>{canSave ? 'Cancel' : 'Close'}</button>
        {canSave && <button type="submit" className="solid" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>}
      </footer>
    </form>
  );
}

/** Settings, opened at one of its sections. `notice` is how connecting a calendar went, and `onCalendars` runs when what they show changes. */
export default function SettingsModal({ session, look, startAt = 'family', notice, onCalendars, onLook, onClose, onSaved }) {
  const [saved, setSaved] = useState(null); // { hub, members } once loaded
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0); // going up loads the settings again

  useEffect(() => {
    let active = true;
    fetchHub(session.user.id).then((latest) => {
      if (!active) return;
      if (latest.hub) setSaved(latest);
      else setLoadFailed(true);
    }, (error) => {
      console.error('Error loading settings:', error);
      if (active) setLoadFailed(true);
    });
    return () => { active = false; };
  }, [session.user.id, attempt]);

  if (saved) return <Dialog label="Settings" onClose={onClose} sticky wide><SettingsForm {...{ session, saved, look, startAt, notice, onCalendars, onLook, onClose, onSaved }} /></Dialog>;
  if (!loadFailed) return <Dialog label="Settings" onClose={onClose}><p>Loading settings…</p></Dialog>;
  return (
    <Dialog label="Settings" onClose={onClose}>
      <div role="alert">
        <h2>Can't load your settings</h2>
        <p className="hint">Nothing was changed. Check your connection and try again.</p>
      </div>
      <footer className="settings-failed">
        <button className="quiet" onClick={onClose}>Close</button>
        <button className="solid" onClick={() => { setLoadFailed(false); setAttempt((n) => n + 1); }}>Try again</button>
      </footer>
    </Dialog>
  );
}
