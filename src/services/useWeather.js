import { useEffect, useState } from 'react';
import { WeatherError } from '../lib/weather';
import { fetchWeather } from './weatherService';

const REFRESH_MS = 10 * 60 * 1000; // often, for the alerts. The browser keeps the larger parts until they change.
const RETRY_MS = 60 * 1000;

/** The forecast, kept up to date. `problem` says why there isn't one, and the last good forecast stays if a refresh fails. */
export function useWeather(location, ready) {
  const [weather, setWeather] = useState(null);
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
        setWeather((last) => ({ ...latest, alerts: latest.alerts ?? last?.alerts ?? [] }));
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

  return { weather, problem };
}
