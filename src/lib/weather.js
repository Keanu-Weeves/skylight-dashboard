// Turns what the National Weather Service sends into what the screens show.
// Its times are local to the forecast, such as 2026-12-30T08:00:00-05:00, so days and hours are read straight from the text.

/** Why there's no forecast: 'no-place', 'not-found' or 'abroad'. */
export class WeatherError extends Error {
  constructor(reason) {
    super(`No forecast: ${reason}`);
    this.reason = reason;
  }
}

const list = (value) => (Array.isArray(value) ? value : []);
const number = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const time = (text) => new Date(text ?? NaN).getTime();
const fahrenheit = (value, unit) => (number(value) === null ? null : Math.round(/C$/.test(unit ?? '') ? value * 1.8 + 32 : value));

/** What to search for, best first. The search needs a comma before the state. */
export function placeQueries(text) {
  const typed = (text ?? '').trim();
  const [, zip] = typed.match(/^(\d{5})(-\d{4})?$/) ?? [];
  if (zip) return [{ name: zip, countryCode: 'US' }]; // other countries use the same numbers
  const [, town, state] = typed.match(/^([^,]*[^,\s])\s+([a-z]{2})$/i) ?? [];
  return [state && `${town}, ${state}`, typed].filter(Boolean).map((name) => ({ name }));
}

/** The town to use from the search results, or null if there isn't one. */
export function choosePlace(results) {
  const found = list(results);
  const place = found.find((result) => result.feature_code?.startsWith('PPL')) ?? found[0]; // a town, not a dam or a park
  if (!place) return null;
  if (place.country_code !== 'US') throw new WeatherError('abroad');
  // The Weather Service accepts at most four decimals
  const round = (degrees) => Number(degrees.toFixed(4));
  return { name: [place.name, place.admin1].filter(Boolean).join(', '), latitude: round(place.latitude), longitude: round(place.longitude) };
}

const KINDS = [
  ['storm', /thunder|t-storm|tornado|hurricane|tropical/i],
  ['snow', /snow|flurr|blizzard|sleet|wintry|ice pellets/i],
  ['rain', /rain|shower|drizzle/i],
  ['fog', /fog|haze|smoke|dust|mist/i],
  ['partly', /partly/i],
  ['sun', /sunny|clear|\bhot\b|\bfair\b/i],
];

/** The icon for a short forecast, such as "Patchy Fog then Mostly Sunny". */
export function iconFor(words, isDay) {
  const parts = (words ?? '').split(/ then /i).map((part) => KINDS.find(([, pattern]) => pattern.test(part))?.[0] ?? 'cloud');
  const wet = ['storm', 'snow', 'rain'].find((kind) => parts.includes(kind));
  const kind = wet ?? parts.findLast?.((part) => part !== 'fog') ?? parts[parts.length - 1];
  if (isDay) return kind;
  return { sun: 'moon', partly: 'cloud' }[kind] ?? kind;
}

// "2026-12-30T16:00:00+00:00/P1DT6H" as a start and an end
function span(text) {
  const [from, length] = (text ?? '').split('/');
  const [, days = 0, hours = 0] = length?.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/) ?? [];
  return [time(from), time(from) + (Number(days) * 24 + Number(hours)) * 60 * 60 * 1000];
}

const minutesOfDay = (text) => {
  const [, hours, minutes] = text?.match(/T(\d\d):(\d\d)/) ?? [];
  return hours ? Number(hours) * 60 + Number(minutes) : null;
};

const SEVERITY = ['Extreme', 'Severe', 'Moderate', 'Minor'];
const rank = (severity) => (SEVERITY.indexOf(severity) + 1 || SEVERITY.length + 1);

/** The whole forecast, to be read with forecastView. Anything missing is left out. */
export function toWeather({ place, point, hourly, daily, feels, alerts }) {
  const feelings = list(feels?.values).map(({ validTime, value }) => ({ span: span(validTime), value: fahrenheit(value, feels.uom) }));

  const hours = list(hourly).flatMap((period) => {
    const [start, end] = [time(period?.startTime), time(period?.endTime)];
    const temp = fahrenheit(period?.temperature, period?.temperatureUnit);
    if (!(end > start) || temp === null) return [];
    return [{
      start, end, temp,
      day: period.startTime.slice(0, 10),
      hour: Number(period.startTime.slice(11, 13)),
      rain: number(period.probabilityOfPrecipitation?.value) ?? 0,
      icon: iconFor(period.shortForecast, period.isDaytime),
      feelsLike: feelings.find(({ span: [from, to] }) => from <= start && start < to)?.value ?? null,
      wind: period.windSpeed || null,
      humidity: number(period.relativeHumidity?.value),
    }];
  });

  // Each date has a day and the night that follows it
  const days = new Map();
  for (const period of list(daily)) {
    const temp = fahrenheit(period?.temperature, period?.temperatureUnit);
    if (Number.isNaN(time(period?.startTime)) || temp === null) continue;
    const key = period.startTime.slice(0, 10);
    const day = days.get(key) ?? { key, high: null, low: null, rain: 0, icon: null };
    const icon = iconFor(period.shortForecast, period.isDaytime);
    day.rain = Math.max(day.rain, number(period.probabilityOfPrecipitation?.value) ?? 0);
    if (period.isDaytime) Object.assign(day, { high: temp, icon });
    else Object.assign(day, { low: temp, icon: day.high === null ? icon : day.icon });
    days.set(key, day);
  }

  const warnings = list(alerts).map((alert) => alert?.properties)
    .filter((alert) => alert?.event && alert.status === 'Actual' && alert.messageType !== 'Cancel')
    .sort((a, b) => rank(a.severity) - rank(b.severity))
    .map(({ id, event, severity, onset, expires, ends }) => ({ id, event, severity, onset, ends, until: time(ends ?? expires) }));

  const [sunrise, sunset] = [minutesOfDay(point?.astronomicalData?.sunrise), minutesOfDay(point?.astronomicalData?.sunset)];
  return { place, timeZone: point?.timeZone, sunrise, sunset, hours, days: [...days.values()], alerts: warnings };
}

const hourName = (hour) => `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
const clockName = (minutes) => (minutes === null ? null : `${Math.floor(minutes / 60) % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${minutes < 720 ? 'AM' : 'PM'}`);
const weekday = (key) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });

const isWet = (hour) => hour.rain >= 50;
const WET_NAMES = { snow: 'Snow', storm: 'Storms' };

function summarize(hours) {
  const change = hours.findIndex((hour) => isWet(hour) !== isWet(hours[0]));
  const name = WET_NAMES[(isWet(hours[0]) ? hours[0] : hours[change])?.icon] ?? 'Rain';
  if (change < 0) return `${isWet(hours[0]) ? name : 'Dry'} for the next 12 hours.`;
  const when = hourName(hours[change].hour);
  return isWet(hours[0]) ? `${name} until about ${when}.` : `Dry until ${name.toLowerCase()} around ${when}.`;
}

// "Wind Advisory until Thu 7 AM", or "from" if it hasn't started
function alertText({ event, onset, ends }, now, today) {
  const later = time(onset) > now;
  const text = later ? onset : ends;
  if (!text) return event;
  const day = text.slice(0, 10) === today ? '' : `${weekday(text.slice(0, 10))} `;
  return `${event} ${later ? 'from' : 'until'} ${day}${clockName(minutesOfDay(text)).replace(':00', '')}`;
}

/** What to show at this moment, or null if the forecast doesn't reach it. */
export function forecastView(weather, now) {
  const first = weather?.hours.findIndex((hour) => now < hour.end) ?? -1;
  // A new forecast can start with the coming hour
  if (first < 0 || weather.hours[first].start - now > 60 * 60 * 1000) return null;
  const current = weather.hours[first];
  const label = (hour) => ({ ...hour, label: hour === current ? 'Now' : hourName(hour.hour) });
  const next = weather.hours.slice(first, first + 13);

  const events = new Set(); // one place can have the same alert twice, from two offices
  const alerts = weather.alerts
    .filter(({ event, until }) => until > now && !events.has(event) && events.add(event))
    .map((alert) => ({ id: alert.id, severity: alert.severity, text: alertText(alert, now, current.day) }));

  return {
    place: weather.place,
    temp: current.temp,
    icon: current.icon,
    feelsLike: current.feelsLike,
    wind: current.wind,
    humidity: current.humidity,
    sunrise: clockName(weather.sunrise),
    sunset: clockName(weather.sunset),
    summary: summarize(next),
    alerts,
    hours: next.map(label),
    days: weather.days.filter(({ key }) => key >= current.day).slice(0, 7).map((day) => ({
      ...day,
      name: day.key === current.day ? 'Today' : weekday(day.key),
      hours: weather.hours.filter((hour) => hour.day === day.key).map(label),
    })),
  };
}
