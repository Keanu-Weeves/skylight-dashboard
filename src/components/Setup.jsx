import { useEffect, useMemo, useRef, useState } from 'react';
import { STEPS, LONGEST_NAME, cleanFamilyName, newMember, readDraft, welcomeLine } from '../lib/setup';
import { saveFailure } from '../lib/saveFailure';
import { forecastView } from '../lib/weather';
import { signOut } from '../services/googleAuth';
import { saveHub } from '../services/hubService';
import { useTowns } from '../services/useTowns';
import { useWeather } from '../services/useWeather';
import Candles from './Candles';
import Icon from './Icon';
import LookPickers from './LookPickers';
import Members from './Members';
import Scene from './Scene';
import TownField from './TownField';
import './Setup.css';

const EMBERS = 26;
const SETTLE_MS = 500; // the buttons stay put between steps, so a double tap would also press the next one
const draftKey = (userId) => `hearthos-setup-${userId}`;
const loadDraft = (userId) => { try { return readDraft(sessionStorage.getItem(draftKey(userId))); } catch { return readDraft(null); } };

const WORDS = {
  family: ["Let's light the fire", 'What does everyone call your family?'],
  people: ['Who lives here?', 'Light a candle for everyone. Grandparents, roommates and the dog all count.'],
  town: ["Where's home?", 'For your forecast, sunrise and sunset.'],
  look: ['Make it feel like yours', 'Tap anything to see it right away. You can change it later in Look.'],
};

/** The first few minutes with HearthOS: four small steps beside the room they're filling. */
export default function Setup({ userId, look, now, onLook, onDone }) {
  const [draft] = useState(() => loadDraft(userId));
  const [step, setStep] = useState(draft.step);
  const [familyName, setFamilyName] = useState(draft.familyName);
  const [members, setMembers] = useState(draft.members);
  const [removedIds, setRemovedIds] = useState([]); // an earlier try may have saved them
  const [newName, setNewName] = useState('');
  const towns = useTowns(draft.town);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false); // set at once, so a double tap can't save twice
  const [done, setDone] = useState(false);
  const arrivedAt = useRef(-Infinity); // when this step appeared
  const [entering, setEntering] = useState(false);
  const panelRef = useRef(null);
  const doneRef = useRef(null);
  const nameRef = useRef(null);

  const id = STEPS[step];
  const town = ['chosen', 'failed'].includes(towns.status) ? towns.typed : '';
  const family = cleanFamilyName(familyName);
  const { weather } = useWeather(towns.status === 'chosen' ? town : null, towns.status === 'chosen');
  const minute = Math.floor(now / 60000);
  const forecast = useMemo(() => forecastView(weather, new Date(minute * 60000)), [weather, minute]);

  // A refresh carries on from here
  useEffect(() => {
    if (done) return;
    try { sessionStorage.setItem(draftKey(userId), JSON.stringify({ familyName, members, town, step })); } catch { /* it just starts over */ }
  }, [userId, familyName, members, town, step, done]);

  useEffect(() => {
    panelRef.current.scrollTop = 0;
    if (!panelRef.current.contains(document.activeElement)) panelRef.current.querySelector('h1').focus({ preventScroll: true });
  }, [step]);
  useEffect(() => { if (done) doneRef.current.focus({ preventScroll: true }); }, [done]);

  const tooSoon = () => performance.now() - arrivedAt.current < SETTLE_MS;
  const go = (to) => { arrivedAt.current = performance.now(); setProblem(''); setStep(to); };
  const addPerson = () => {
    const everyone = newName.trim() ? [...members, newMember(members, newName)] : members;
    setMembers(everyone);
    setNewName('');
    setProblem('');
    return everyone;
  };

  const finish = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await saveHub({ familyName: family, location: town, members, removedIds, weekStart: 0 });
      try { sessionStorage.removeItem(draftKey(userId)); } catch { /* it was never kept */ }
      setDone(true);
    } catch (error) {
      console.error('Setup was not saved:', error);
      setProblem(saveFailure({ error, status: error.status }));
    }
    savingRef.current = false;
    setSaving(false);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (tooSoon()) return;
    if (id === 'family') {
      if (!family) setProblem('Every home needs a name. Your last name works well.');
      else go(step + 1);
    } else if (id === 'people') {
      const everyone = addPerson(); // counts a name that was typed but not added yet
      if (everyone.length === 0) setProblem('Add at least one person to light the first candle.');
      else if (everyone.some((member) => !member.name.trim())) setProblem('Every candle needs a name. Add one, or remove it.');
      else go(step + 1);
    } else if (id === 'town') {
      if (towns.places.length === 1) towns.choose(towns.places[0].label);
      else if (!towns.settled) {
        setProblem(towns.status === 'searching' ? 'Still looking. Give it a second.' : 'Choose your town from the list, or clear it to skip this for now.');
        return;
      }
      go(step + 1);
    } else finish();
  };

  // Enter adds a person instead of moving on, so a whole family can be typed in one go
  const handleNameKey = (e) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229 || !newName.trim()) return; // Enter also confirms Japanese, Chinese and Korean text, which Safari only shows as 229
    e.preventDefault();
    addPerson();
  };

  const [title, hint] = WORDS[id];
  return (
    <main className={`setup ${done ? 'done' : ''}`} data-step={id}>
      <Scene id={look.scene} now={now}>
        <div>
          <div className="setup-top">
            <img src="/logo.svg" alt="HearthOS" />
            {forecast && !done && <p className="setup-weather"><Icon name={forecast.icon} />{forecast.temp}°</p>}
          </div>
          {done
            ? <p className="setup-name" ref={doneRef} tabIndex={-1}><small>Welcome home,</small>{family} family</p>
            : <p className="setup-name" aria-hidden="true"><small>The</small><span className={family ? '' : 'blank'}>{family || 'your name'}</span> family</p>}
        </div>
        <div className="setup-room">
          <Candles key={done ? 'home' : 'setup'} members={members} />
          {done && <button className="setup-enter" onClick={() => { setEntering(true); onDone(); }}>{entering ? 'Opening the door…' : 'Step inside'}<Icon name="right" /></button>}
        </div>
        {done && (
          <div className="embers" aria-hidden="true">
            {Array.from({ length: EMBERS }, (_, i) => (
              <i key={i} style={{ '--from': `${(i * 37) % 100}%`, '--ember': `var(--person-${members[i % members.length].tone}-mark)`, '--drift': `${((i * 53) % 17) - 8}rem`, '--time': `${7 + (i % 6)}s`, '--wait': `${-((i * 29) % 70) / 10}s` }}></i>
            ))}
          </div>
        )}
      </Scene>

      <form ref={panelRef} className="setup-panel" onSubmit={handleSubmit} noValidate inert={done}>
        <div className="setup-steps" role="img" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          {STEPS.map((name, i) => <i key={name} className={i <= step ? 'lit' : ''}></i>)}
        </div>
        <div key={id} className="setup-step">
          <h1 tabIndex={-1}>{title}</h1>
          <p className="setup-hint">{hint}</p>

          {id === 'family' && (
            <input className="setup-big" type="text" aria-label="Family name" autoFocus autoComplete="off" spellCheck={false} maxLength={LONGEST_NAME} placeholder="Rivera" value={familyName} onChange={(e) => { setFamilyName(e.target.value); setProblem(''); }} />
          )}

          {id === 'people' && (
            <>
              <div className="setup-add">
                <input ref={nameRef} className="setup-big" type="text" aria-label="Name" autoFocus autoComplete="off" spellCheck={false} maxLength={LONGEST_NAME} placeholder={members.length ? 'Who else?' : 'Your name'} value={newName} onChange={(e) => { setNewName(e.target.value); setProblem(''); }} onKeyDown={handleNameKey} />
                <button type="button" className="solid" disabled={!newName.trim()} onClick={() => { addPerson(); nameRef.current.focus(); }}>Light it</button>
              </div>
              <p className="setup-welcome" role="status" key={members.length}>{welcomeLine(members)}</p>
              <Members
                members={members}
                onChange={(memberId, change) => setMembers(members.map((m) => (m.id === memberId ? { ...m, ...change } : m)))}
                onRemove={(memberId) => { setMembers(members.filter((m) => m.id !== memberId)); setRemovedIds([...removedIds, memberId]); }}
              />
              {members.length > 0 && <p className="hint">Tap a circle to change its color. Tap a candle to blow it out.</p>}
            </>
          )}

          {id === 'town' && (
            <>
              <TownField label="Your town in the United States" towns={towns} autoFocus />
              {forecast && <p className="setup-forecast"><Icon name={forecast.icon} /><b>{forecast.temp}°</b>right now{weather.place && ` in ${weather.place}`}</p>}
            </>
          )}

          {id === 'look' && <LookPickers look={look} onChange={onLook} />}
        </div>

        <footer className="setup-foot">
          {problem && !(id === 'town' && towns.settled) && <p className="notice" role="alert">{problem}</p>}
          {step === 0
            ? <button type="button" className="quiet" onClick={() => { if (!tooSoon()) signOut(); }}>Sign out</button>
            : <button type="button" className="quiet" disabled={saving} onClick={() => { if (!tooSoon()) go(step - 1); }}>Back</button>}
          <button type="submit" className="solid" disabled={saving}>
            {saving ? 'Lighting up…' : id === 'look' ? 'Come on in' : id === 'town' && towns.status === 'empty' ? 'Skip for now' : 'Continue'}
          </button>
        </footer>
      </form>
    </main>
  );
}
