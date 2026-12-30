import { safeTimeZone } from './routines.js';

// How HearthOS looks: six themes that each come in light and dark, twelve colors for people, and the Home scenes.

const TOKENS = ['--bg', '--surface', '--raised', '--line', '--ink', '--muted', '--accent', '--on-accent'];

export const THEMES = {
  ember: {
    name: 'Ember', note: 'Charcoal or ivory, copper',
    light: ['#f5efe4', '#fffbf4', '#ece2d2', '#ddd0bc', '#2a211a', '#6a5c4e', '#9f4a1c', '#fffaf3'],
    dark: ['#151210', '#1d1916', '#2a231e', '#3b322b', '#f5efe8', '#b8aa9c', '#e39461', '#1b120c'],
  },
  linen: {
    name: 'Linen', note: 'Soft white and sage',
    light: ['#f6f7f3', '#ffffff', '#e9ede5', '#d8ddd2', '#242a23', '#5d665a', '#47684b', '#ffffff'],
    dark: ['#151815', '#1c201c', '#282d28', '#3a413a', '#eff2ec', '#a9b2a5', '#a9c4a4', '#121812'],
  },
  midnight: {
    name: 'Midnight', note: 'Deep navy and silver',
    light: ['#edf0f6', '#fbfcfe', '#dfe5ef', '#c9d2e1', '#14203a', '#515e79', '#2b4375', '#ffffff'],
    dark: ['#0b1120', '#111a2e', '#1b2742', '#2c3a5b', '#edf2fb', '#a3b1cb', '#c8d4e8', '#0d1528'],
  },
  evergreen: {
    name: 'Evergreen', note: 'Forest green and brass',
    light: ['#edf1e8', '#fafcf6', '#dde6d7', '#c6d2c0', '#16291f', '#4e6054', '#1f5c41', '#ffffff'],
    dark: ['#0d1713', '#13201a', '#1d3027', '#2d463a', '#eef4ec', '#a5b8ab', '#d4ae62', '#17130a'],
  },
  clay: {
    name: 'Clay', note: 'Muted rose and sand',
    light: ['#f6ece7', '#fffaf7', '#eddcd5', '#dfc8bf', '#35211f', '#735650', '#97463d', '#fffaf7'],
    dark: ['#1a1415', '#241b1c', '#332627', '#4a3839', '#f7edea', '#c0a9a5', '#e0a297', '#221413'],
  },
  mono: {
    name: 'Mono', note: 'Pure black or white',
    light: ['#ffffff', '#ffffff', '#efefef', '#d9d9d9', '#000000', '#5c5c5c', '#000000', '#ffffff'],
    dark: ['#000000', '#000000', '#1a1a1a', '#303030', '#ffffff', '#a6a6a6', '#ffffff', '#000000'],
  },
};

// `color` is what the database stores. Each mode has a background for text and a stronger mark of the same hue.
export const PERSON_COLORS = [
  { name: 'Coral', color: '#ac5346', light: ['#fcd1c9', '#ac5346'], dark: ['#613832', '#f49383'] },
  { name: 'Apricot', color: '#a45d1a', light: ['#f7d5bd', '#a45d1a'], dark: ['#5d3d23', '#ea9d60'] },
  { name: 'Honey', color: '#8f6b02', light: ['#ecdbb7', '#8f6b02'], dark: ['#54421c', '#d4ab4f'] },
  { name: 'Olive', color: '#70790e', light: ['#dbe1bc', '#70790e'], dark: ['#444921', '#afba5c'] },
  { name: 'Fern', color: '#388447', light: ['#c7e6ca', '#388447'], dark: ['#2e4e32', '#79c685'] },
  { name: 'Teal', color: '#008474', light: ['#b9e8dd', '#008474'], dark: ['#174f46', '#42cab4'] },
  { name: 'Lagoon', color: '#008092', light: ['#b7e6f0', '#008092'], dark: ['#134d58', '#37c5dd'] },
  { name: 'Sky', color: '#2677b2', light: ['#c2e1fc', '#2677b2'], dark: ['#274863', '#6bb9f8'] },
  { name: 'Iris', color: '#6269b6', light: ['#d4dafe', '#6269b6'], dark: ['#3d4265', '#9fa9fc'] },
  { name: 'Orchid', color: '#875ca5', light: ['#e7d4f6', '#875ca5'], dark: ['#4f3c5d', '#c89bea'] },
  { name: 'Rose', color: '#a25281', light: ['#f6d0e4', '#a25281'], dark: ['#5c384c', '#e791c2'] },
  { name: 'Ruby', color: '#ab505f', light: ['#fdb9c0', '#ab505f'], dark: ['#5f212d', '#f3909d'] },
];

// `tone` says whether the scene needs light or dark text over it. Videos and their stills are in public/videos.
// `large` means there is also a 1440p version for sharper screens.
export const SCENES = {
  hearth: { name: 'Fireplace', video: 'hearth', tone: 'dark' },
  afternoon: { name: 'Lake house', video: 'afternoon', large: true, tone: 'dark' },
  evening: { name: 'Rainy night', video: 'evening', large: true, tone: 'dark' },
  morning: { name: 'Sunlit pines', video: 'morning', tone: 'dark' },
  night: { name: 'Night sky', video: 'night', tone: 'dark' },
  lakecabin: { name: 'Rainy lake cabin', video: 'lakecabin', tone: 'dark' },
  lakesunset: { name: 'Lakeside sunset', video: 'lakesunset', tone: 'dark' },
  wintercabin: { name: 'Winter cabin', video: 'wintercabin', tone: 'dark' },
  lodge: { name: 'Snowy night lodge', video: 'lodge', tone: 'dark' },
  candles: { name: 'Candlelight', video: 'candles', tone: 'dark' },
  milkyway: { name: 'Milky Way', video: 'milkyway', tone: 'dark' },
  cabinlights: { name: 'Northern lights', video: 'cabinlights', tone: 'dark' },
  cityrain: { name: 'City rain', video: 'cityrain', tone: 'dark' },
  wildflowers: { name: 'Wildflowers', video: 'wildflowers', tone: 'dark' },
  meadow: { name: 'Green meadow', video: 'meadow', tone: 'dark' },
  window: { name: 'Open window', video: 'window', tone: 'light' },
  snowfall: { name: 'Snowfall', video: 'snowfall', tone: 'light' },
  clouds: { name: 'White clouds', video: 'clouds', tone: 'light' },
  beach: { name: 'White sand beach', video: 'beach', tone: 'light' },
  daybreak: { name: 'Daybreak', tone: 'light', colors: ['#f7e6d4', '#f2c6aa', '#fbf3e6', '#e6cfe0'] },
  seaglass: { name: 'Sea glass', tone: 'light', colors: ['#dcebe6', '#b2dad3', '#f1f6ee', '#c2d6ea'] },
  aurora: { name: 'Aurora', tone: 'dark', colors: ['#08151c', '#145442', '#3a2b61', '#0e3550'] },
  dusk: { name: 'Dusk', tone: 'dark', colors: ['#241c33', '#743f50', '#3a3463', '#7f4b3a'] },
  day: { name: 'Follows the day' },
  none: { name: 'No scene' },
};

export const SCENE_GROUPS = [
  { name: 'Cozy fires', scenes: ['hearth', 'evening', 'lakecabin', 'afternoon', 'lakesunset', 'wintercabin', 'lodge', 'candles'] },
  { name: 'After dark', scenes: ['night', 'milkyway', 'cabinlights', 'cityrain'] },
  { name: 'Nature', scenes: ['morning', 'meadow', 'wildflowers'] },
  { name: 'Bright and airy', scenes: ['window', 'snowfall', 'clouds', 'beach', 'daybreak', 'seaglass'] },
  { name: 'Soft and dark', scenes: ['aurora', 'dusk'] },
  { name: 'Simple', scenes: ['day', 'none'] },
];

// Minutes without a touch before Home shows just the scene. 0 is never.
export const SLEEP_AFTER = [1, 5, 15, 0];

export const DEFAULT_LOOK = { mode: 'auto', theme: 'ember', scene: 'hearth', sleep: 5, asleep: 'clock', night: false, nightFrom: '21:00', nightTo: '06:00' };

/** The look saved on this screen. Anything missing or no longer offered goes back to the default. */
export function readLook(text) {
  let saved;
  try { saved = JSON.parse(text); } catch { /* damaged, so nothing is kept */ }
  const time = (name) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(saved?.[name]) ? saved[name] : DEFAULT_LOOK[name]);
  const has = (options, value) => Object.keys(options).includes(value);
  return {
    mode: ['light', 'dark', 'auto'].includes(saved?.mode) ? saved.mode : DEFAULT_LOOK.mode,
    theme: has(THEMES, saved?.theme) ? saved.theme : DEFAULT_LOOK.theme,
    scene: has(SCENES, saved?.scene) ? saved.scene : DEFAULT_LOOK.scene,
    sleep: SLEEP_AFTER.includes(saved?.sleep) ? saved.sleep : DEFAULT_LOOK.sleep,
    asleep: ['clock', 'scene'].includes(saved?.asleep) ? saved.asleep : DEFAULT_LOOK.asleep,
    night: saved?.night === true,
    nightFrom: time('nightFrom'),
    nightTo: time('nightTo'),
  };
}

// Creating a formatter is slow and the time is checked every second, so keep one per time zone
const clocks = new Map();
function minutesAt(now, timeZone) {
  if (!clocks.has(timeZone)) {
    clocks.set(timeZone, new Intl.DateTimeFormat('en-GB', { timeZone: safeTimeZone(timeZone), hour: '2-digit', minute: '2-digit' }));
  }
  const [hours, minutes] = clocks.get(timeZone).format(now).split(':').map(Number);
  return (hours % 24) * 60 + minutes;
}

/** Whether to use the dark version now. Sunrise and sunset are minutes after midnight at home. */
export function isDark(look, now, sun, timeZone) {
  if (look.mode !== 'auto') return look.mode === 'dark';
  const known = Number.isFinite(sun?.sunrise) && Number.isFinite(sun?.sunset) && sun.sunset > sun.sunrise;
  const [sunrise, sunset] = known ? [sun.sunrise, sun.sunset] : [7 * 60, 18 * 60];
  const minutes = minutesAt(now, timeZone);
  return minutes < sunrise || minutes >= sunset;
}

/** Whether it's the hours this screen should be dark, which can run past midnight. The same time twice is no hours at all. */
export function isNight(look, now, timeZone) {
  if (!look.night) return false;
  const [from, to] = [look.nightFrom, look.nightTo].map((time) => { const [hours, minutes] = time.split(':').map(Number); return hours * 60 + minutes; });
  const minutes = minutesAt(now, timeZone);
  return from <= to ? minutes >= from && minutes < to : minutes >= from || minutes < to;
}

/** The scene to show now. "Follows the day" is a different one in the morning, afternoon, evening and at night. */
export function sceneAt(id, now) {
  if (id !== 'day') return SCENES[id];
  const hour = now.getHours();
  return SCENES[hour < 5 || hour >= 21 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'];
}

/** The video to load. Tablets often can't decode more than 1080p, so the large one is only for screens that show the difference. */
export const videoFile = ({ video, large }, width, height) =>
  `/videos/${video}${large && Math.min(width, height) > 1200 ? '-large' : ''}.mp4`;

/** Every color a theme needs, as CSS variables. */
export function lookVariables(themeId, dark) {
  const mode = dark ? 'dark' : 'light';
  const variables = {};
  THEMES[themeId][mode].forEach((value, i) => { variables[TOKENS[i]] = value; });
  PERSON_COLORS.forEach((color, i) => {
    [variables[`--person-${i}`], variables[`--person-${i}-mark`]] = color[mode];
  });
  return variables;
}

function hueOf(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color ?? '')) return null;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const range = Math.max(r, g, b) - Math.min(r, g, b);
  if (range < 16) return null; // a gray has no hue to match
  const sector = r >= g && r >= b ? (g - b) / range : g >= b ? 2 + (b - r) / range : 4 + (r - g) / range;
  return (sector * 60 + 360) % 360;
}

const ALL_TONES = PERSON_COLORS.map((_, i) => i);

/** The first color nobody has, or the first of all if every one is taken. */
export const unusedTone = (members) => Math.max(0, ALL_TONES.findIndex((tone) => !members.some((m) => m.tone === tone)));

/** Gives each person a `tone`, their place in PERSON_COLORS. Colors from before there was a set list move to the nearest one still free. */
export function withTones(members) {
  const toned = members.map((member) => {
    const tone = PERSON_COLORS.findIndex(({ color }) => color === String(member.color).toLowerCase());
    return { ...member, tone: tone < 0 ? null : tone };
  });
  for (const member of toned) {
    if (member.tone !== null) continue;
    const hue = hueOf(member.color);
    if (hue === null) { member.tone = unusedTone(toned); continue; }
    const free = ALL_TONES.filter((tone) => !toned.some((m) => m.tone === tone));
    const distance = (tone) => { const gap = Math.abs(hueOf(PERSON_COLORS[tone].color) - hue); return Math.min(gap, 360 - gap); };
    member.tone = (free.length ? free : ALL_TONES).reduce((best, tone) => (distance(tone) < distance(best) ? tone : best));
  }
  return toned;
}

/** The background for something that belongs to a person, or to the whole family if tone is null. */
export const toneStyle = (tone) => ({ background: tone === null ? 'var(--raised)' : `var(--person-${tone})` });
