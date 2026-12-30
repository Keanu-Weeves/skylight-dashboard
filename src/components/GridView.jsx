import { useState, useEffect } from 'react';
import { TIME_ZONE, UNREACHABLE, fetchGridEvents, loadProblem, saveEvent, saveProblem } from '../services/calendarService';
import { addDays, addMonths, describeWhen, eventsFor, keepUnloaded, knownPeople, mergeCopies, rangeLabel, startOfDay, toEvent, weekDays } from '../lib/calendarDays';
import { moveEvent, moveRequest, newForm } from '../lib/eventForm';
import { loadCalendar, saveCalendar } from '../lib/lookStorage';
import { useNarrow } from '../lib/useNarrow';
import AgendaList from './AgendaList';
import Dialog from './Dialog';
import EventDialog from './EventDialog';
import Face from './Face';
import Forecast from './Forecast';
import Icon from './Icon';
import MiniMonth from './MiniMonth';
import MonthGrid from './MonthGrid';
import TimeGrid from './TimeGrid';
import WeekBoard from './WeekBoard';
import './GridView.css';

const VIEWS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['agenda', 'Agenda']];
const LAYOUTS = [['person', 'By person'], ['together', 'All together']];
const STEPS = { day: 1, week: 7, agenda: 14 }; // days each arrow moves
const TOAST_MS = 8000;
// Moving an event with guests emails them, which is too easy to do by accident
// and moving sends Google a time, which an all-day event doesn't have.
const canMove = (event) => event.canEdit && !event.hasGuests && !event.allDay;

/**
 * The calendar. `swipe` controls the swipe between screens, and `version` goes up when the events need loading again.
 * `onChanged` runs after an event is added, changed or deleted, and makes that happen.
 */
export default function GridView({ currentTime = new Date(), forecast, weatherProblem, hubMembers, weekStart, swipe, version, onChanged, onConnect }) {
  const [activeView, setActiveView] = useState('week');
  const [{ layout, fold }, setCalendar] = useState(loadCalendar); // for Day and Week
  const narrow = useNarrow();
  const [viewDate, setViewDate] = useState(new Date());
  const [chosenPeople, setPeople] = useState([]); // ids of the people to show, or none for everyone
  const people = chosenPeople.filter((id) => hubMembers.some((member) => member.id === id)); // someone may have been removed in Settings
  const [calendarEvents, setCalendarEvents] = useState([]); // each copy of an event by itself
  const [calendars, setCalendars] = useState(null); // null until they load
  const [problem, setProblem] = useState(null); // what couldn't be loaded, in words
  const [todayCount, setTodayCount] = useState(0); // going up scrolls back to the current time
  const [open, setOpen] = useState(null); // { event } or { draft }
  const [moving, setMoving] = useState(false);
  const [toast, setToast] = useState(null); // { text, undo }
  const [isWeatherModalOpen, setIsWeatherModalOpen] = useState(false);

  // --- FETCH GOOGLE EVENTS ---
  useEffect(() => {
    if (!version) return;
    let active = true;
    const loadEvents = async () => {
      const timeMin = new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1);
      const timeMax = new Date(viewDate.getFullYear(), viewDate.getMonth() + 2, 0);
      try {
        const loaded = await fetchGridEvents(timeMin, timeMax, hubMembers);
        if (!active) return;
        setCalendarEvents((was) => keepUnloaded(loaded.events, was, loaded.problems));
        setCalendars(loaded.calendars);
        setProblem(loadProblem(loaded.problems));
      } catch (error) {
        console.error("Failed to fetch grid events:", error); // The last events stay on screen
        if (active) setProblem(UNREACHABLE);
      }
    };
    loadEvents();
    const eventsInterval = setInterval(loadEvents, 5 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(eventsInterval);
    };
  }, [viewDate, hubMembers, version]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  // --- EVENT HANDLERS ---
  const put = (event) => setCalendarEvents(prev => [...prev.filter(e => !(event.copies ?? [event.id]).includes(e.id)), event]);

  const changeCalendar = (change) => {
    const next = { layout, fold, ...change };
    setCalendar(next);
    saveCalendar(next);
  };

  const addEvent = (day, more) => {
    setToast(null);
    setOpen({ draft: newForm({ day, now: currentTime, personId: people.length === 1 ? people[0] : null, ...more }) });
  };

  const handleSaved = ({ item, deleted }) => {
    setOpen(null);
    if (deleted) setCalendarEvents(prev => prev.filter(e => e.calendarId !== deleted.calendar || (e.googleId !== deleted.id && e.seriesId !== deleted.id)));
    const saved = item && !item.recurrence ? toEvent(item, hubMembers, calendars ?? []) : null;
    if (saved) {
      put(saved);
      if (eventsFor([saved], people).length === 0) setPeople([]); // or it would seem to have vanished
    }
    onChanged();
  };

  const moveTo = async (event, moved, canUndo) => {
    if (moving) return;
    setMoving(true);
    setToast(null);
    put(moved);
    try {
      await saveEvent({ calendar: event.calendarId, id: event.googleId, body: moveRequest(moved, TIME_ZONE) });
      setToast({ text: `${moved.title}: ${describeWhen(moved)}`, undo: canUndo ? () => moveTo(moved, event, false) : undefined });
    } catch (error) {
      console.error("Failed to move the event:", error);
      put(event);
      setToast({ text: saveProblem(error) });
    }
    setMoving(false);
    onChanged();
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

  const shownEvents = eventsFor(mergeCopies(knownPeople(calendarEvents, hubMembers), hubMembers), people);
  const agendaDays = Array.from({ length: STEPS.agenda }, (_, i) => addDays(viewDate, i));
  const headings = {
    day: () => viewDate.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
    week: () => rangeLabel(weekDays(viewDate, weekStart)),
    month: () => viewDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    agenda: () => rangeLabel(agendaDays),
  };

  const byDay = activeView === 'day' || activeView === 'week';
  // A phone is too narrow for a column each, so a day by person uses the rows of the week instead
  const rows = activeView === 'week' || (activeView === 'day' && narrow && layout === 'person');
  const grid = {
    layout, fold, people, events: shownEvents, members: hubMembers, now: currentTime,
    onSelect: (event) => setOpen({ event }),
    onAdd: addEvent,
    canMove: (event) => !moving && canMove(event),
    onHold: () => swipe.stop(),
    onMove: (event, days, minutes) => moveTo(event, moveEvent(event, days, minutes), true),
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
        <div className="calendar-tools">
          <div className="segment" role="group" aria-label="View">
            {VIEWS.map(([view, name]) => (
              <button key={view} aria-pressed={activeView === view} onClick={() => setActiveView(view)}>{name}</button>
            ))}
          </div>
          {byDay && (
            <div className="calendar-layout">
              <div className="segment" role="group" aria-label="Layout">
                {LAYOUTS.map(([id, name]) => <button key={id} aria-pressed={layout === id} onClick={() => changeCalendar({ layout: id })}>{name}</button>)}
              </div>
              <label className="switch">
                <input type="checkbox" role="switch" checked={fold} onChange={(e) => changeCalendar({ fold: e.target.checked })} />
                <span>Fold<span className="fold-what"> work and school</span></span>
              </label>
            </div>
          )}
        </div>
      </header>

      <div className={`calendar-board ${activeView === 'day' ? 'with-month' : ''}`}>
        {activeView === 'month' && <MonthGrid weekStart={weekStart} date={viewDate} events={shownEvents} now={currentTime} onSelect={(event) => setOpen({ event })} onOpenDay={openDay} />}
        {activeView === 'agenda' && <AgendaList days={agendaDays} events={shownEvents} members={hubMembers} now={currentTime} onSelect={(event) => setOpen({ event })} />}
        {activeView === 'day' && <MiniMonth weekStart={weekStart} date={viewDate} now={currentTime} events={shownEvents} onPick={setViewDate} />}
        {rows && (
          <WeekBoard
            {...grid}
            key={`${activeView}-${todayCount}`}
            week={activeView === 'week' ? weekDays(viewDate, weekStart) : []}
            days={activeView === 'week' && !narrow ? weekDays(viewDate, weekStart) : [viewDate]}
            onPickDay={narrow ? setViewDate : openDay}
          />
        )}
        {activeView === 'day' && !rows && <TimeGrid {...grid} key={`day-${todayCount}`} day={viewDate} />}
        <button className="add-event" onClick={() => addEvent(viewDate)} aria-label="Add an event"><Icon name="plus" /></button>
        <div className="calendar-status" role="status">
          {toast ? (
            <p>{toast.text}{toast.undo && <button onClick={toast.undo}>Undo</button>}</p>
          ) : calendars?.length === 0 ? (
            <p>No calendar is connected yet.<button onClick={onConnect}>Connect one</button></p>
          ) : problem && <p>{problem}</p>}
        </div>
      </div>

      {isWeatherModalOpen && (
        <Dialog label="Weather" onClose={() => setIsWeatherModalOpen(false)}>
          <Forecast forecast={forecast} problem={weatherProblem} onClose={() => setIsWeatherModalOpen(false)} />
        </Dialog>
      )}

      {open && <EventDialog {...open} members={hubMembers} calendars={calendars} onClose={() => setOpen(null)} onSaved={handleSaved} />}
    </div>
  );
}
