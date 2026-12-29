import { useState, useEffect, useRef } from 'react';
import { fetchGridEvents, createGoogleEvent } from '../services/calendarService';
import { addDays, addMonths, dateKey, describeWhen, startOfDay, toEvent, weekDays, weekLabel } from '../lib/calendarDays';
import { toneStyle } from '../lib/look';
import Dialog from './Dialog';
import Face from './Face';
import Icon from './Icon';
import MonthGrid from './MonthGrid';
import TimeGrid from './TimeGrid';
import './GridView.css';

export default function GridView({ currentTime = new Date(), weatherData, hubData, hubMembers, googleToken }) {
  // --- STATE ---
  const [activeView, setActiveView] = useState('week'); 
  const [viewDate, setViewDate] = useState(new Date()); 
  const [calendarEvents, setCalendarEvents] = useState([]);
  const [todayCount, setTodayCount] = useState(0); // going up scrolls back to the current time
  const [savedCount, setSavedCount] = useState(0); // going up reloads the events
  
  // Modal States
  const [isAddEventOpen, setIsAddEventOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false); // set at once, so a double tap can't save twice
  const [eventToEdit, setEventToEdit] = useState(null);
  const [isWeatherModalOpen, setIsWeatherModalOpen] = useState(false);
  const [selectedForecastDay, setSelectedForecastDay] = useState(0);
  
  const defaultUserId = hubMembers?.length > 0 ? hubMembers[0].id : null;
  const [newEvent, setNewEvent] = useState({ title: '', date: '', start: '09:00', end: '10:00', userId: defaultUserId });

  // --- FETCH GOOGLE EVENTS ---
  useEffect(() => {
    if (!googleToken) return;
    let active = true;
    const loadEvents = async () => {
      const timeMin = new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1);
      const timeMax = new Date(viewDate.getFullYear(), viewDate.getMonth() + 2, 0);
      try {
        const events = await fetchGridEvents(googleToken, timeMin, timeMax, hubMembers);
        if (active) setCalendarEvents(events);
      } catch (error) {
        console.error("Failed to fetch grid events:", error); // The last events stay on screen
      }
    };
    loadEvents();
    const eventsInterval = setInterval(loadEvents, 5 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(eventsInterval);
    };
  }, [viewDate, googleToken, hubMembers, savedCount]);

  // --- EVENT HANDLERS ---
  const openAddEvent = () => {
    setNewEvent(event => ({ ...event, date: dateKey(viewDate) }));
    setFormError('');
    setIsAddEventOpen(true);
  };

  const handleAddEvent = async (e) => {
    e.preventDefault();
    if (savingRef.current) return;
    if (!googleToken) {
      setFormError("Google Calendar isn't connected right now, so this event can't be saved.");
      return;
    }
    const start = new Date(`${newEvent.date}T${newEvent.start}:00`);
    let end = new Date(`${newEvent.date}T${newEvent.end}:00`);
    if (newEvent.end === '00:00' && newEvent.start !== '00:00') end = addDays(end, 1); // midnight at the end of the day
    if (!(end > start)) {
      setFormError('The end time needs to be after the start time.');
      return;
    }
    const assignedUser = hubMembers.find(u => u.id === newEvent.userId);
    const title = assignedUser ? `${newEvent.title} - ${assignedUser.name}` : newEvent.title;

    savingRef.current = true;
    setSaving(true);
    setFormError('');
    try {
      const created = toEvent(await createGoogleEvent(googleToken, { title, start, end }), hubMembers);
      if (created) setCalendarEvents(prev => [...prev, created]);
      // Load again, dropping any refresh that began before this event was saved
      setSavedCount(count => count + 1);
      setIsAddEventOpen(false);
      setNewEvent({ title: '', date: '', start: '09:00', end: '10:00', userId: defaultUserId }); 
    } catch (error) {
      console.error("Error creating event:", error);
      setFormError("That didn't save to Google Calendar. Check your connection and try again.");
    }
    savingRef.current = false;
    setSaving(false);
  };

  const move = (step) => {
    if (activeView === 'month') setViewDate(addMonths(viewDate, step));
    else setViewDate(addDays(viewDate, activeView === 'week' ? step * 7 : step));
  };

  const handleToday = () => {
    setViewDate(startOfDay(currentTime));
    setTodayCount(count => count + 1);
  };

  const openDay = (day) => {
    setViewDate(day);
    setActiveView('day');
  };

  const headerDisplay = activeView === 'month' 
    ? viewDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : activeView === 'week'
      ? weekLabel(viewDate)
      : viewDate.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

  const chosenDay = weatherData?.forecast?.[selectedForecastDay];

  return (
    <div className="calendar-screen">
      <header className="calendar-header">
        <div className="period">
          <h1>{headerDisplay}</h1>
          <button className="round" onClick={() => move(-1)} aria-label="Earlier"><Icon name="left" /></button>
          <button className="round" onClick={() => move(1)} aria-label="Later"><Icon name="right" /></button>
          <button className="quiet" onClick={handleToday}>Today</button>
        </div>
        <button className="quiet calendar-weather" aria-label="Show the 7-day forecast" onClick={() => { setIsWeatherModalOpen(true); setSelectedForecastDay(0); }}>
          <Icon name={weatherData?.condition || 'cloud'} />{weatherData?.temp || '--°'}
        </button>
        <div className="calendar-people" aria-label="Whose color is whose">
          {hubMembers.map((member) => <span key={member.id} title={member.name}><Face person={member} /></span>)}
        </div>
        <div className="segment" role="group" aria-label="View">
          {['day', 'week', 'month'].map((view) => (
            <button key={view} aria-pressed={activeView === view} onClick={() => setActiveView(view)}>{view.charAt(0).toUpperCase() + view.slice(1)}</button>
          ))}
        </div>
      </header>

      <div className="calendar-board">
        {activeView === 'month' ? (
          <MonthGrid date={viewDate} events={calendarEvents} now={currentTime} onSelect={setEventToEdit} onOpenDay={openDay} />
        ) : (
          <TimeGrid
            key={`${activeView}-${todayCount}`}
            days={activeView === 'week' ? weekDays(viewDate) : [viewDate]}
            events={calendarEvents}
            now={currentTime}
            onSelect={setEventToEdit}
          />
        )}
        <button className="add-event" onClick={openAddEvent} aria-label="Add an event"><Icon name="plus" /></button>
      </div>

      {isWeatherModalOpen && (
        <Dialog label="Weather" wide onClose={() => setIsWeatherModalOpen(false)}>
          <header className="forecast-header">
            <h2>{hubData?.weather_location || 'Your weather'}</h2>
            <button className="round" aria-label="Close" onClick={() => setIsWeatherModalOpen(false)}><Icon name="close" /></button>
          </header>
          <div className="forecast-now">
            <Icon name={weatherData?.condition || 'cloud'} />
            <strong>{weatherData?.temp || '--°'}</strong>
            <p>Feels like {weatherData?.feelsLike || '--°'}</p>
          </div>
          <div className="forecast-days">
            {weatherData?.forecast?.map((day, i) => (
              <button key={day.day} aria-pressed={selectedForecastDay === i} onClick={() => setSelectedForecastDay(i)}>
                <span>{i === 0 ? 'Today' : day.day}</span>
                <Icon name={day.icon} />
                <b>{day.max}</b>
                <span>{day.min}</span>
              </button>
            ))}
          </div>
          {chosenDay && (
            <>
              <h3>{selectedForecastDay === 0 ? 'Today' : chosenDay.day} by the hour</h3>
              <div className="forecast-hours" tabIndex={0}>
                {chosenDay.hourly.map((hour) => (
                  <div key={hour.time}><span>{hour.time}</span><Icon name={hour.icon} /><b>{hour.temp}</b></div>
                ))}
              </div>
            </>
          )}
        </Dialog>
      )}

      {isAddEventOpen && (
        <Dialog label="Add an event" onClose={() => setIsAddEventOpen(false)}>
          <h2>Add an event</h2>
          <form onSubmit={handleAddEvent}>
            <label className="field"><span className="field-label">What</span>
              <input type="text" required autoFocus autoComplete="off" value={newEvent.title} onChange={e => setNewEvent({ ...newEvent, title: e.target.value })} />
            </label>
            <div className="field-row">
              <label className="field"><span className="field-label">Day</span>
                <input type="date" required value={newEvent.date} onChange={e => setNewEvent({ ...newEvent, date: e.target.value })} />
              </label>
              <label className="field"><span className="field-label">Starts</span>
                <input type="time" required value={newEvent.start} onChange={e => setNewEvent({ ...newEvent, start: e.target.value })} />
              </label>
              <label className="field"><span className="field-label">Ends</span>
                <input type="time" required value={newEvent.end} onChange={e => setNewEvent({ ...newEvent, end: e.target.value })} />
              </label>
            </div>
            <fieldset>
              <legend className="field-label">Who</legend>
              <div className="people">
                {hubMembers.map(member => (
                  <button key={member.id} type="button" aria-pressed={newEvent.userId === member.id} aria-label={member.name} onClick={() => setNewEvent({ ...newEvent, userId: member.id })}>
                    <Face person={member} />
                  </button>
                ))}
              </div>
            </fieldset>
            {formError && <p className="notice" role="alert">{formError}</p>}
            <footer>
              <button type="button" className="quiet" onClick={() => setIsAddEventOpen(false)}>Cancel</button>
              <button type="submit" className="solid" disabled={saving}>{saving ? 'Saving…' : 'Save to Google Calendar'}</button>
            </footer>
          </form>
        </Dialog>
      )}

      {eventToEdit && (
        <Dialog label={eventToEdit.title} onClose={() => setEventToEdit(null)}>
          <h2 className="event-heading"><i style={toneStyle(eventToEdit.tone)}></i>{eventToEdit.title}</h2>
          <p>{describeWhen(eventToEdit)}</p>
          <p className="hint">From Google Calendar. Change or delete it there.</p>
          <footer><button className="solid" onClick={() => setEventToEdit(null)}>Done</button></footer>
        </Dialog>
      )}
    </div>
  );
}
