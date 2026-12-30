import { useCallback, useEffect, useState } from 'react';
import { isDemo } from '../demo/mode';
import { connectAccount, disconnectAccount, fetchAccounts, shareCalendar } from '../services/googleAccounts';
import './Calendars.css';

const DETAILS = [['full', 'Everything'], ['busy', 'Busy'], ['off', 'Off']];
const NOT_SAVED = "That wasn't saved. Check your connection and try again.";

// Google names someone's main calendar after their email, which is already in the heading
function CalendarRow({ calendar, email, members, choice, busy, onChange }) {
  const { detail, writable, missing, routine } = calendar;
  const personId = members.some(({ id }) => id === calendar.person_id) ? calendar.person_id : '';
  const shown = detail !== 'off';
  const name = calendar.name === email ? 'Main calendar' : calendar.name;
  return (
    <li className="calendar-row">
      <div className="calendar-name">
        <b>{name}</b>
        {missing && <small>No longer in this Google account</small>}
        {!missing && shown && !writable && <small>View only</small>}
      </div>
      <div className="segment compact" role="group" aria-label={`What to show from ${name}`}>
        {DETAILS.map(([id, label]) => (
          <button key={id} type="button" disabled={busy || (missing && id !== 'off')} aria-pressed={detail === id} onClick={() => { if (detail !== id) onChange({ detail: id }); }}>{label}</button>
        ))}
      </div>
      {shown && !missing && (
        <div className="calendar-choices">
          <label><span>For</span>
            <select value={personId} disabled={busy} onChange={(e) => onChange({ person_id: e.target.value || null })}>
              <option value="">Whole family</option>
              {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
          </label>
          <label className="switch">Work or school
            <input type="checkbox" role="switch" checked={routine} disabled={busy} onChange={(e) => onChange({ routine: e.target.checked })} />
          </label>
          {choice && (choice === 'chosen'
            ? <p className="hint">New events go here</p>
            : <button type="button" className="quiet" disabled={busy} onClick={() => onChange({ isDefault: true })}>Add new events here</button>)}
        </div>
      )}
    </li>
  );
}

/** Connects Google accounts and chooses what each calendar shows. Every change is saved right away, and `onChanged` runs after it. */
export default function Calendars({ members, notice, onChanged }) {
  const [accounts, setAccounts] = useState(null);
  const [failed, setFailed] = useState(false);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(null); // the account someone is asked about before disconnecting it

  const load = useCallback(() => fetchAccounts().then(
    (found) => { setAccounts(found); setFailed(false); },
    (error) => { console.error('The calendars could not be loaded:', error); setFailed(true); },
  ), []);
  useEffect(() => { load(); }, [load]);

  // Coming back from Google with the Back button can restore this page as it was left
  useEffect(() => {
    const back = (e) => { if (e.persisted) setBusy(false); };
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);

  const attempt = async (work, message = NOT_SAVED) => {
    setBusy(true);
    setProblem('');
    try {
      await work();
      onChanged();
    } catch (error) {
      console.error('Calendars:', error);
      setProblem(message);
    }
    await load(); // shows what was really saved, either way
    setBusy(false);
  };

  const change = (account, calendar, values) => attempt(async () => {
    const next = { ...calendar, ...values };
    setAccounts((was) => was.map((a) => (a.id !== account.id ? a : { ...a, calendars: a.calendars.map((c) => (c.google_calendar_id === calendar.google_calendar_id ? next : c)) })));
    await shareCalendar({ account: account.id, calendar: calendar.google_calendar_id, detail: next.detail, person: next.person_id, routine: next.routine, isDefault: values.isDefault === true });
  });

  const connect = async (email) => {
    setBusy(true);
    setProblem('');
    try {
      await connectAccount(email); // leaves this page, so it stays busy
    } catch (error) {
      console.error('Connecting failed:', error);
      setProblem("Google's page couldn't be opened. Check your connection and try again.");
      setBusy(false);
    }
  };
  const disconnect = (account) => attempt(async () => {
    await disconnectAccount(account.id);
    setLeaving(null);
  }, "That account wasn't disconnected. Check your connection and try again.");

  // Only worth asking when there's more than one to choose from for the same person
  const open = (accounts ?? []).flatMap(({ calendars }) => calendars).filter(({ detail, writable }) => detail === 'full' && writable);
  const choiceFor = (calendar) => {
    if (!open.includes(calendar)) return null;
    const rivals = open.filter(({ person_id }) => person_id === calendar.person_id);
    if (rivals.length < 2) return null;
    const latest = rivals.reduce((best, next) => ((next.default_since ?? '') > (best.default_since ?? '') ? next : best));
    // Before anyone chooses, the server's order decides, which this list doesn't know
    return calendar === latest && latest.default_since ? 'chosen' : 'open';
  };

  return (
    <>
      {notice && <p className={notice.ok ? 'connected-note' : 'notice'} role="status">{notice.text}</p>}
      {problem && <p className="notice" role="alert">{problem}</p>}
      {!accounts && !failed && <p className="hint">Finding your calendars…</p>}
      {failed && (
        <div>
          <p className="hint">{accounts ? 'This list may be out of date.' : "Your calendars can't be loaded right now."}</p>
          <button type="button" className="quiet outlined" disabled={busy} onClick={load}>Try again</button>
        </div>
      )}
      {accounts?.length === 0 && <p className="hint">No calendars are connected yet. Each parent can connect their own Google account here, so everyone&apos;s plans show up together.</p>}
      {accounts && [...accounts].sort((a, b) => Number(b.id === notice?.account) - Number(a.id === notice?.account)).map((account) => (
        <section key={account.id} className="google-account" aria-label={account.email}>
          <header>
            <h3>{account.email}</h3>
            {leaving !== account.id && <button type="button" className="quiet" disabled={busy} onClick={() => setLeaving(account.id)}>Disconnect</button>}
          </header>
          {leaving === account.id && (
            <div className="account-leave" role="alert">
              <p>Its events will leave every HearthOS screen. Nothing is deleted from Google Calendar.</p>
              <button type="button" className="quiet" disabled={busy} onClick={() => setLeaving(null)}>Keep it</button>
              <button type="button" className="solid" disabled={busy} onClick={() => disconnect(account)}>Disconnect</button>
            </div>
          )}
          {account.problem === 'reconnect' && (
            <div className="account-leave">
              <p>Google ended its access, so its events are missing or out of date.</p>
              <button type="button" className="solid" disabled={busy} onClick={() => connect(account.email)}>Reconnect</button>
            </div>
          )}
          {account.problem === 'try_again' && <p className="hint">Google can&apos;t be reached, so only the calendars you already show are listed.</p>}
          <ul>
            {account.calendars.map((calendar) => (
              <CalendarRow key={calendar.google_calendar_id} calendar={calendar} email={account.email} members={members} choice={choiceFor(calendar)} busy={busy} onChange={(values) => change(account, calendar, values)} />
            ))}
          </ul>
        </section>
      ))}
      {accounts?.length > 0 && <p className="hint">“Busy” shows when something is on, but not what. On a whole-family calendar, end a title with a dash and a name, like “Dentist - {members[0]?.name || 'Sam'}”, to show it as theirs. Work or school calendars fold into one line.</p>}
      {accounts && (isDemo
        ? <p className="hint">You can connect your own Google accounts once you set up your family.</p>
        : <button type="button" className="quiet outlined" disabled={busy} onClick={() => connect()}>{accounts.length ? 'Connect another Google account' : 'Connect a Google account'}</button>)}
    </>
  );
}
