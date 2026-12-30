import { useEffect, useRef, useState } from 'react';
import { agenda, nextEvent, upcomingLabel } from '../lib/calendarDays';
import { useToday } from '../services/useToday';
import EventDialog from './EventDialog';
import Forecast from './Forecast';
import Icon from './Icon';
import Plan from './Plan';
import Scene from './Scene';
import './GlanceView.css';

function greeting(hour) {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  if (hour >= 17 && hour < 21) return 'Good evening';
  return 'Good night';
}

/** Home: the scene and clock, with today or the forecast beside them. Asleep, only the scene stays. */
export default function GlanceView({ currentTime, forecast, weatherProblem, timeZone, hubData, events, look, asleep, night, disconnected, hubMembers, calendars, onSleep, onNavigate, onEventsChanged, eventsNote, onConnect }) {
  const [showForecast, setShowForecast] = useState(false);
  const [openEvent, setOpenEvent] = useState(null);
  const lists = useToday(hubData?.id);
  const panelRef = useRef(null);
  const weatherRef = useRef(null);

  // Waking always starts from today
  const [wasAsleep, setWasAsleep] = useState(asleep);
  if (asleep !== wasAsleep) {
    setWasAsleep(asleep);
    setShowForecast(false);
    setOpenEvent(null);
  }

  // On a phone the panel is below the scene, so bring it up
  useEffect(() => {
    if (showForecast) panelRef.current.scrollIntoView({ block: 'nearest' });
    panelRef.current.scrollTop = 0;
  }, [showForecast]);

  const closeForecast = () => {
    setShowForecast(false);
    weatherRef.current.focus();
  };

  const [clock, half] = currentTime.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).split(/\s/);
  const date = currentTime.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const upcoming = events && nextEvent(events, currentTime);
  const hello = `${greeting(currentTime.getHours())}, ${hubData?.family_name || 'Our'} family`;
  const upcomingLine = upcoming && (upcoming.start <= currentTime ? `Now: ${upcoming.title}` : `Next: ${upcoming.title}, ${upcomingLabel(upcoming, currentTime)}`);
  const sceneOnly = asleep && look.asleep === 'scene' && look.scene !== 'none'; // with no scene, that would be a blank screen
  const dimmed = asleep && night;

  return (
    <div className={`glance ${asleep ? 'asleep' : ''} ${sceneOnly ? 'scene-only' : ''}`}>
      {dimmed && (
        <div className="night-clock">
          <p>{clock}<small>{half}</small></p>
          {disconnected && <p className="night-note">Calendar disconnected. Tap to wake.</p>}
        </div>
      )}
      <Scene id={dimmed ? 'none' : look.scene} now={currentTime}>
        <div className="glance-top">
          <p className="glance-date">{date}</p>
          <button
            ref={weatherRef}
            className="glance-weather"
            aria-expanded={showForecast}
            aria-label={forecast ? `${forecast.temp} degrees. ${forecast.alerts[0]?.text ?? ''} Show the forecast` : 'Show the forecast'}
            onClick={() => setShowForecast((open) => !open)}
          >
            <span className="glance-now"><Icon name={forecast?.icon ?? 'cloud'} />{forecast ? `${forecast.temp}°` : '--°'}</span>
            {forecast?.alerts[0] && <span className="glance-alert">{forecast.alerts[0].text}</span>}
          </button>
        </div>
        <div className="glance-bottom">
          <div>
            <h1 className="glance-clock">{clock}<small>{half}</small></h1>
            <p className="glance-greeting">{(asleep && upcomingLine) || hello}</p>
          </div>
          {asleep
            ? <p className={`glance-wake ${disconnected ? 'stays' : ''}`}>{disconnected ? 'Calendar disconnected. Tap to wake.' : 'Tap anywhere to wake'}</p>
            : <button className="glance-sleep" onClick={onSleep}><Icon name="expand" />Just the scene</button>}
        </div>
      </Scene>
      <section ref={panelRef} className="glance-panel" aria-label={showForecast ? 'Weather' : 'Today and tomorrow'}>
        {showForecast
          ? <Forecast forecast={forecast} problem={weatherProblem} onClose={closeForecast} />
          : <Plan agenda={events && agenda(events, currentTime)} now={currentTime} lists={lists} unconnected={calendars?.length === 0} note={eventsNote} onConnect={onConnect} timeZone={timeZone} weekStart={hubData?.week_starts_on} onOpenEvent={setOpenEvent} onNavigate={onNavigate} />}
      </section>
      {openEvent && <EventDialog event={openEvent} members={hubMembers} calendars={calendars} onClose={() => setOpenEvent(null)} onSaved={() => { setOpenEvent(null); onEventsChanged(); }} />}
    </div>
  );
}
