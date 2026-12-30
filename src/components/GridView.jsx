import { useState, useEffect } from 'react';
import { TIME_ZONE, fetchGridEvents, saveEvent, saveProblem } from '../services/calendarService';
import { addDays, addMonths, describeWhen, eventsFor, rangeLabel, startOfDay, toEvent, weekDays } from '../lib/calendarDays';
import { moveEvent, moveRequest, newForm } from '../lib/eventForm';
import AgendaList from './AgendaList';
import Dialog from './Dialog';
import EventDialog from './EventDialog';
import Face from './Face';
import Forecast from './Forecast';
import Icon from './Icon';
import MiniMonth from './MiniMonth';
import MonthGrid from './MonthGrid';
import TimeGrid from './TimeGrid';
import './GridView.css';

const VIEWS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['agenda', 'Agenda']];
const STEPS = { day: 1, week: 7, agenda: 14 }; // days each arrow moves
const TOAST_MS = 8000;
// Moving an event with guests emails them, which is too easy to do by accident
const canMove = (event) => event.canEdit && !event.hasGuests;

/** The calendar. `swipe` controls the swipe between screens, and `onChanged` runs after an event is added, changed or deleted. */
export default function GridView({ currentTime = new Date(), forecast, weatherProblem, hubMembers, googleToken, weekStart, swipe, onChanged }) {
  const [activeView, setActiveView] = useState('week');
  const [viewDate, setViewDate] = useState(new Date());
  const [chosenPeople, setPeople] = useState([]); // ids of the people to show, or none for everyone
  const people = chosenPeople.filter((id) => hubMembers.some((member) => member.id === id)); // someone may have been removed in Settings
  const [calendarEvents, setCalendarEvents] = useState([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [todayCount, setTodayCount] = useState(0); // going up scrolls back to the current time
  const [savedCount, setSavedCount] = useState(0); // going up reloads the events
  const [open, setOpen] = useState(null); // { event } or { draft }
  const [moving, setMoving] = useState(false);
  const [toast, setToast] = useState(null); // { text, undo }
  const [isWeatherModalOpen, setIsWeatherModalOpen] = useState(false);

  // --- FETCH GOOGLE EVENTS ---
  useEffect(() => {
    if (!googleToken) return;
    let active = true;
    const loadEvents = async () => {
      const timeMin = new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1);
      const timeMax = new Date(viewDate.getFullYear(), viewDate.getMonth() + 2, 0);
      try {
        const events = await fetchGridEvents(googleToken, timeMin, timeMax, hubMembers);
        if (!active) return;
        setCalendarEvents(events);
        setLoadFailed(false);
      } catch (error) {
        console.error("Failed to fetch grid events:", error); // The last events stay on screen
        if (active) setLoadFailed(true);
      }
    };
    loadEvents();
    const eventsInterval = setInterval(loadEvents, 5 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(eventsInterval);
    };
  }, [viewDate, googleToken, hubMembers, savedCount]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  // --- EVENT HANDLERS ---
  // Load again, dropping any refresh that began before the change
  const reload = () => {
    setSavedCount(count => count + 1);
    onChanged();
  };
  const put = (event) => setCalendarEvents(prev => [...prev.filter(e => e.id !== event.id), event]);

  const addEvent = (day, minutes) => {
    setToast(null);
    setOpen({ draft: newForm({ day, minutes, now: currentTime, personId: people.length === 1 ? people[0] : null }) });
  };

  const handleSaved = ({ item, deletedId }) => {
    setOpen(null);
    if (deletedId) setCalendarEvents(prev => prev.filter(e => e.id !== deletedId && e.seriesId !== deletedId));
    const saved = item && !item.recurrence ? toEvent(item, hubMembers) : null;
    if (saved) {
      put(saved);
      if (eventsFor([saved], people).length === 0) setPeople([]); // or it would seem to have vanished
    }
    reload();
  };

  const moveTo = async (event, moved, canUndo) => {
    if (moving) return;
    if (!googleToken) {
      setToast({ text: "Google Calendar isn't connected right now, so this can't be moved." });
      return;
    }
    setMoving(true);
    setToast(null);
    put(moved);
    try {
      await saveEvent(googleToken, { id: event.id, body: moveRequest(moved, TIME_ZONE) });
      setToast({ text: `${moved.title}: ${describeWhen(moved)}`, undo: canUndo ? () => moveTo(moved, event, false) : undefined });
    } catch (error) {
      console.error("Failed to move the event:", error);
      put(event);
      setToast({ text: saveProblem(error) });
    }
    setMoving(false);
    reload();
  };

  const move = (step) => {
    if (activeView === 'month') setViewDate(addMonths(viewDate, step));
    else setViewDate(addDays(viewDate, step * STEPS[activeView]));
  };

  const handleToday = () => {
    setViewDate(startOfDay(currentTime));
    setTodayCount(count => count + 1);
  };

  const openDay = (day) => {
    setViewDate(day);
    setActiveView('day');
  };

  const togglePerson = (id) => setPeople(prev => (prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]));

  const shownEvents = eventsFor(calendarEvents, people);
  const agendaDays = Array.from({ length: STEPS.agenda }, (_, i) => addDays(viewDate, i));
  const headings = {
    day: () => viewDate.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
    week: () => rangeLabel(weekDays(viewDate, weekStart)),
    month: () => viewDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    agenda: () => rangeLabel(agendaDays),
  };

  return (
    <div className="calendar-screen">
      <header className="calendar-header">
        <div className="period">
          <h1>{headings[activeView]()}</h1>
          <button className="round" onClick={() => move(-1)} aria-label="Earlier"><Icon name="left" /></button>
          <button className="round" onClick={() => move(1)} aria-label="Later"><Icon name="right" /></button>
          <button className="quiet" onClick={handleToday}>Today</button>
        </div>
        <button className="quiet calendar-weather" aria-label="Show the 7-day forecast" onClick={() => setIsWeatherModalOpen(true)}>
          <Icon name={forecast?.icon ?? 'cloud'} />{forecast ? `${forecast.temp}°` : '--°'}
        </button>
        <div className={`calendar-people people ${people.length ? 'filtered' : ''}`} role="group" aria-label="Whose events to show">
          <button aria-pressed={people.length === 0} aria-label="Everyone" onClick={() => setPeople([])}><Face /></button>
          {hubMembers.map((member) => (
            <button key={member.id} title={member.name} aria-pressed={people.includes(member.id)} aria-label={member.name} onClick={() => togglePerson(member.id)}><Face person={member} /></button>
          ))}
        </div>
        <div className="segment" role="group" aria-label="View">
          {VIEWS.map(([view, name]) => (
            <button key={view} aria-pressed={activeView === view} onClick={() => setActiveView(view)}>{name}</button>
          ))}
        </div>
      </header>

      <div className={`calendar-board ${activeView === 'day' ? 'with-month' : ''}`}>
        {activeView === 'month' && <MonthGrid weekStart={weekStart} date={viewDate} events={shownEvents} now={currentTime} onSelect={(event) => setOpen({ event })} onOpenDay={openDay} />}
        {activeView === 'agenda' && <AgendaList days={agendaDays} events={shownEvents} members={hubMembers} now={currentTime} onSelect={(event) => setOpen({ event })} />}
        {activeView === 'day' && <MiniMonth weekStart={weekStart} date={viewDate} now={currentTime} events={shownEvents} onPick={setViewDate} />}
        {(activeView === 'day' || activeView === 'week') && (
          <TimeGrid
            key={`${activeView}-${todayCount}`}
            days={activeView === 'week' ? weekDays(viewDate, weekStart) : [viewDate]}
            events={shownEvents}
            now={currentTime}
            onSelect={(event) => setOpen({ event })}
            onAdd={addEvent}
            onOpenDay={openDay}
            canMove={(event) => !moving && canMove(event)}
            onHold={() => swipe.stop()}
            onMove={(event, days, minutes) => moveTo(event, moveEvent(event, days, minutes), true)}
          />
        )}
        <button className="add-event" onClick={() => addEvent(viewDate)} aria-label="Add an event"><Icon name="plus" /></button>
        <div className="calendar-status" role="status">
          {toast ? (
            <p>{toast.text}{toast.undo && <button onClick={toast.undo}>Undo</button>}</p>
          ) : loadFailed && <p>Can't reach Google Calendar. Some events may be missing or out of date.</p>}
        </div>
      </div>

      {isWeatherModalOpen && (
        <Dialog label="Weather" onClose={() => setIsWeatherModalOpen(false)}>
          <Forecast forecast={forecast} problem={weatherProblem} onClose={() => setIsWeatherModalOpen(false)} />
        </Dialog>
      )}

      {open && <EventDialog {...open} members={hubMembers} token={googleToken} onClose={() => setOpen(null)} onSaved={handleSaved} />}
    </div>
  );
}
