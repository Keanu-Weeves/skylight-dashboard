import { WeatherError, choosePlace, placeQueries, toWeather } from '../lib/weather';

const SEARCH_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const POINT_URL = 'https://api.weather.gov/points';
const ALERTS_URL = 'https://api.weather.gov/alerts/active';

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout?.(20 * 1000) });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return response.json();
}

const places = new Map(); // so each refresh doesn't look the town up again
async function findPlace(location) {
  if (places.has(location)) return places.get(location);
  const queries = placeQueries(location);
  if (queries.length === 0) throw new WeatherError('no-place');
  for (const query of queries) {
    const { results } = await get(`${SEARCH_URL}?${new URLSearchParams({ ...query, count: 10 })}`);
    const place = choosePlace(results);
    if (place) {
      places.set(location, place);
      return place;
    }
  }
  throw new WeatherError('not-found');
}

/** The forecast for a town or zip code, from the National Weather Service. `alerts` is null if only they couldn't be checked. */
export async function fetchWeather(location) {
  const { name, latitude, longitude } = await findPlace(location);
  const at = `${latitude},${longitude}`;
  const { properties: point } = await get(`${POINT_URL}/${at}`);
  const optional = (request) => request.catch((error) => { console.error('Weather is missing a part:', error); return null; });
  const [daily, hourly, grid, alerts] = await Promise.all([
    get(point.forecast),
    get(point.forecastHourly),
    optional(get(point.forecastGridData)),
    optional(get(`${ALERTS_URL}?point=${at}`)),
  ]);
  const weather = toWeather({
    place: name,
    point,
    daily: daily.properties?.periods,
    hourly: hourly.properties?.periods,
    feels: grid?.properties?.apparentTemperature,
    alerts: alerts?.features,
  });
  if (weather.hours.length === 0) throw new Error('The forecast was empty');
  return { ...weather, alerts: alerts ? weather.alerts : null };
}
