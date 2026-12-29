import { upcomingLabel } from '../lib/calendarDays';
import { PERSON_COLORS, sceneAt } from '../lib/look';
import Icon from './Icon';
import Scene from './Scene';
import './GlanceView.css';

function greeting(hour) {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  if (hour >= 17 && hour < 21) return 'Good evening';
  return 'Good night';
}

export default function GlanceView({ currentTime, weatherData, hubData, upcomingEvents = [], scene }) {
  const [clock, half] = currentTime.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).split(/\s/);
  const date = currentTime.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const comingUp = upcomingEvents.filter((event) => event.end > currentTime).slice(0, 4);
  const forecast = weatherData?.forecast?.slice(0, 3) ?? [];

  // Marks take their shade from the scene behind them, which can be dark in light mode
  const { tone: sceneTone } = sceneAt(scene, currentTime);
  const markColor = ({ tone }) => {
    if (tone == null) return 'currentColor';
    return sceneTone ? PERSON_COLORS[tone][sceneTone][1] : `var(--person-${tone}-mark)`;
  };

  return (
    <div className="glance">
      <Scene id={scene} now={currentTime}>
        <div className="glance-top">
          <p className="glance-date">{date}</p>
          <section className="glance-weather" aria-label="Weather">
            <p className="glance-now"><Icon name={weatherData?.condition || 'cloud'} />{weatherData?.temp || '--°'}</p>
            <p>Feels like {weatherData?.feelsLike || '--°'}{hubData?.weather_location && ` in ${hubData.weather_location}`}</p>
            {forecast.map((day, i) => (
              <p key={day.day} className="glance-day">
                <span>{i === 0 ? 'Today' : day.day}</span><Icon name={day.icon} /><b>{day.max}</b><span>{day.min}</span>
              </p>
            ))}
          </section>
        </div>

        <div className="glance-bottom">
          <div>
            <h1 className="glance-clock">{clock}<small>{half}</small></h1>
            <p className="glance-greeting">{greeting(currentTime.getHours())}, {hubData?.family_name || 'Our'} family</p>
          </div>
          <section className="glance-next">
            <h2>Coming up</h2>
            {comingUp.map((event) => (
              <p key={event.id}>
                <i style={{ background: markColor(event) }}></i><b>{event.title}</b><span>{upcomingLabel(event, currentTime)}</span>
              </p>
            ))}
            {comingUp.length === 0 && <p className="glance-clear">Nothing on the calendar</p>}
          </section>
        </div>
      </Scene>
    </div>
  );
}
