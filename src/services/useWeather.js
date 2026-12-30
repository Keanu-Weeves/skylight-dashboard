import { useEffect, useState } from 'react';
import { WeatherError } from '../lib/weather';
import { fetchWeather } from './weatherService';

const REFRESH_MS = 10 * 60 * 1000; // often, for the alerts. The browser keeps the larger parts until they change.
const RETRY_MS = 60 * 1000;

/** The forecast, kept up to date. `problem` says why there isn't one, and the last good forecast stays if a refresh fails. */
export function useWeather(location, ready) {
  const [found, setFound] = useState({}); // { location, weather }, since another town's weather is worse than none
  const [problem, setProblem] = useState(null);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    let timer;
    const load = async () => {
      let wait = REFRESH_MS;
      try {
        const latest = await fetchWeather(location);
        if (!active) return;
        setFound((last) => ({ location, weather: { ...latest, alerts: latest.alerts ?? (last.location === location ? last.weather.alerts : []) } }));
        setProblem(null);
      } catch (error) {
        if (!active) return;
        console.error('Failed to load the weather:', error);
        if (!(error instanceof WeatherError)) wait = RETRY_MS;
        setProblem(error.reason ?? 'offline');
      }
      timer = setTimeout(load, wait);
    };
    load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [location, ready]);

  return { weather: found.location === location ? found.weather : null, problem };
}
