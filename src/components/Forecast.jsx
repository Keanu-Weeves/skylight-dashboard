import { useState } from 'react';
import Icon from './Icon';
import './Forecast.css';

const PROBLEMS = {
  'no-place': 'Add where you live in Settings to see the weather.',
  'not-found': "HearthOS couldn't find where you live. Check the town or zip code in Settings.",
  abroad: 'Forecasts only cover the United States for now. Check the town in Settings.',
  offline: "Can't reach the weather right now. HearthOS keeps trying.",
};

const [WIDTH, FLOOR] = [380, 118];
const degrees = (value) => (value === null ? '–' : `${value}°`);

/** Temperature as a line, with bars for the chance of rain. */
function Chart({ hours, label }) {
  const temps = hours.map((hour) => hour.temp);
  const [low, high] = [Math.min(...temps), Math.max(...temps)];
  const x = (i) => 18 + (i * (WIDTH - 36)) / Math.max(hours.length - 1, 1);
  const y = (temp) => 84 - ((temp - low) / Math.max(high - low, 1)) * 48;
  const curve = temps.slice(1).map((temp, i) => {
    const middle = (x(i) + x(i + 1)) / 2;
    return `C${middle} ${y(temps[i])} ${middle} ${y(temp)} ${x(i + 1)} ${y(temp)}`;
  }).join('');
  const line = `M${x(0)} ${y(temps[0])}${curve}`;
  const every = hours.length > 13 ? 4 : hours.length > 7 ? 2 : 1;
  const wettest = Math.max(...hours.map((hour) => hour.rain));

  return (
    <>
      <svg className="forecast-chart" viewBox={`0 0 ${WIDTH} 146`} role="img" aria-label={`${label}: ${low} to ${high} degrees, up to ${wettest}% chance of rain`}>
        <path className="area" d={`${line}V${FLOOR}H${x(0)}z`} />
        <path d={line} />
        {hours.map((hour, i) => hour.rain > 0 && <rect key={hour.start} x={x(i) - 4} y={FLOOR - hour.rain * 0.5} width="8" height={hour.rain * 0.5} rx="3" />)}
        {hours.map((hour, i) => i % every === 0 && (
          <g key={hour.start}>
            <text x={x(i)} y={y(hour.temp) - 12}>{hour.temp}°</text>
            <text className="when" x={x(i)} y="140">{hour.label}</text>
          </g>
        ))}
      </svg>
      <p className="hint">{wettest > 0 ? `Bars show the chance of rain or snow, up to ${wettest}%.` : 'No rain or snow expected.'}</p>
    </>
  );
}

/** The full forecast: now, the next hours, seven days, alerts and sun times. */
export default function Forecast({ forecast, problem, onClose }) {
  const [chosenKey, setChosenKey] = useState(null); // the day whose hours are showing, or null for the next 12 hours
  const header = (
    <header className="forecast-header">
      <h2>{forecast?.place ?? 'Weather'}</h2>
      <button className="round" aria-label="Close the forecast" onClick={onClose}><Icon name="close" /></button>
    </header>
  );
  if (!forecast) return <div className="forecast">{header}<p role="status">{PROBLEMS[problem] ?? 'Loading the forecast…'}</p></div>;

  const { days } = forecast;
  const chosen = days.find((day) => day.key === chosenKey && day.hours.length > 1);
  const lows = days.flatMap((day) => [day.low, day.high]).filter((temp) => temp !== null);
  const [coldest, warmest] = [Math.min(...lows), Math.max(...lows)];
  const place = (temp) => ((temp - coldest) / Math.max(warmest - coldest, 1)) * 100;
  const facts = [['Sunrise', forecast.sunrise], ['Sunset', forecast.sunset], ['Wind', forecast.wind], ['Humidity', forecast.humidity === null ? null : `${forecast.humidity}%`]]
    .filter(([, value]) => value !== null);

  return (
    <div className="forecast">
      {header}
      <div className="forecast-now">
        <strong>{forecast.temp}°</strong>
        <p>{forecast.feelsLike !== null && <>Feels like {forecast.feelsLike}°<br /></>}{forecast.summary}</p>
      </div>
      {forecast.alerts.map((alert) => <p key={alert.id} className="notice">{alert.text}</p>)}
      <h3>{chosen ? `${chosen.name === 'Today' ? 'The rest of today' : chosen.name} by the hour` : 'Next 12 hours'}</h3>
      <Chart hours={chosen?.hours ?? forecast.hours} label={chosen?.name ?? 'Next 12 hours'} />
      <div className="forecast-days">
        {days.map((day) => {
          const [low, high] = [day.low ?? day.high, day.high ?? day.low];
          return (
            <button key={day.key} aria-pressed={chosen === day} onClick={() => setChosenKey(chosen === day ? null : day.key)}>
              <b>{day.name}</b>
              <Icon name={day.icon} />
              <small>{day.rain >= 15 && `${day.rain}%`}</small>
              <span>{degrees(day.low)}</span>
              <i><em style={{ left: `${place(low)}%`, right: `${100 - place(high)}%` }}></em></i>
              <span>{degrees(day.high)}</span>
            </button>
          );
        })}
      </div>
      <dl className="forecast-facts">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      <p className="hint">From the National Weather Service. Don't rely on HearthOS alone for emergency warnings.</p>
    </div>
  );
}
