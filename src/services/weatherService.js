import { placeSearches, saysWhere } from '../lib/places';
import { WeatherError, toWeather } from '../lib/weather';
import { searchPlaces } from './placeService';

const POINT_URL = 'https://api.weather.gov/points';
const ALERTS_URL = 'https://api.weather.gov/alerts/active';

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout?.(20 * 1000) });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return response.json();
}

// Where each town is, so refreshes don't look it up again and the forecast doesn't depend on the search staying up
const PLACES_KEY = 'hearthos-place';
let known = null; // { location, place }
const savedPlace = () => { try { return JSON.parse(localStorage.getItem(PLACES_KEY)); } catch { return null; } };

async function findPlace(location) {
  known ??= savedPlace();
  if (known?.location === location && Number.isFinite(known.place?.latitude) && Number.isFinite(known.place?.longitude)) return known.place;
  if (placeSearches(location).length === 0) throw new WeatherError('no-place');
  // Guessing between towns with the same name could show the wrong one's alerts
  const [place] = saysWhere(location) ? await searchPlaces(location) : [];
  if (!place) throw new WeatherError('not-found');
  known = { location, place };
  try { localStorage.setItem(PLACES_KEY, JSON.stringify(known)); } catch { /* looked up again next time */ }
  return place;
}

const nearest = (point) => {
  const { city, state } = point.relativeLocation?.properties ?? {};
  return city && state ? `${city}, ${state}` : null;
};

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
    place: name ?? nearest(point) ?? location, // a zip code has no name of its own
    point,
    daily: daily.properties?.periods,
    hourly: hourly.properties?.periods,
    feels: grid?.properties?.apparentTemperature,
    alerts: alerts?.features,
  });
  if (weather.hours.length === 0) throw new Error('The forecast was empty');
  return { ...weather, alerts: alerts ? weather.alerts : null };
}
