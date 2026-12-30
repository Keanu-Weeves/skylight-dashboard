import { readCalendar } from './calendarBoard';
import { lookVariables, readLook } from './look';

// Each screen keeps its own look, so the kitchen display can be light while a tablet is dark
const LOOK_KEY = 'hearthos-look';
const SUN_KEY = 'hearthos-sun';
const CALENDAR_KEY = 'hearthos-calendar';
const BACKGROUND_KEY = 'hearthos-bg'; // read in index.html, so the page never flashes the wrong color

// Storage can be full or turned off. The look then lasts until the page closes.
const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* see above */ } };

export const loadLook = () => readLook(read(LOOK_KEY));
export const saveLook = (look) => write(LOOK_KEY, JSON.stringify(look));

/** How the calendar is laid out on this screen. */
export const loadCalendar = () => readCalendar(read(CALENDAR_KEY));
export const saveCalendar = (calendar) => write(CALENDAR_KEY, JSON.stringify(calendar));

/** The last sunrise, sunset and time zone, for Auto to use until the weather loads. */
export const loadSun = () => { try { return JSON.parse(read(SUN_KEY)); } catch { return null; } };
export const saveSun = (sun) => write(SUN_KEY, JSON.stringify(sun));

export function applyLook(themeId, dark) {
  const root = document.documentElement;
  const variables = lookVariables(themeId, dark);
  for (const [name, value] of Object.entries(variables)) root.style.setProperty(name, value);
  root.style.colorScheme = dark ? 'dark' : 'light';
  root.dataset.mode = dark ? 'dark' : 'light';
  write(BACKGROUND_KEY, variables['--bg']);
}
