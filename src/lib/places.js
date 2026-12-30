// Finds towns in the Census Bureau's public list of places, which is free to use in any app.

const STATES = `01 AL Alabama|02 AK Alaska|04 AZ Arizona|05 AR Arkansas|06 CA California|08 CO Colorado|09 CT Connecticut|10 DE Delaware|11 DC District of Columbia|12 FL Florida|13 GA Georgia|15 HI Hawaii|16 ID Idaho|17 IL Illinois|18 IN Indiana|19 IA Iowa|20 KS Kansas|21 KY Kentucky|22 LA Louisiana|23 ME Maine|24 MD Maryland|25 MA Massachusetts|26 MI Michigan|27 MN Minnesota|28 MS Mississippi|29 MO Missouri|30 MT Montana|31 NE Nebraska|32 NV Nevada|33 NH New Hampshire|34 NJ New Jersey|35 NM New Mexico|36 NY New York|37 NC North Carolina|38 ND North Dakota|39 OH Ohio|40 OK Oklahoma|41 OR Oregon|42 PA Pennsylvania|44 RI Rhode Island|45 SC South Carolina|46 SD South Dakota|47 TN Tennessee|48 TX Texas|49 UT Utah|50 VT Vermont|51 VA Virginia|53 WA Washington|54 WV West Virginia|55 WI Wisconsin|56 WY Wyoming|72 PR Puerto Rico`
  .split('|').map((line) => ({ code: line.slice(0, 2), short: line.slice(3, 5), name: line.slice(6) }));

const findState = (text) => {
  const typed = text.replace(/\./g, '').trim().toLowerCase();
  return STATES.find(({ short, name }) => typed === short.toLowerCase() || typed === name.toLowerCase());
};

/** What to look for, best first: { zip } or { name, state }. Empty if there isn't enough to go on. */
export function placeSearches(text) {
  const typed = (typeof text === 'string' ? text : '').trim().replace(/,\s*(usa?|u\.s\.a?\.?|united states)$/i, '');
  const zip = typed.match(/^(\d{5})(-\d{4})?$/)?.[1];
  if (zip) return [{ zip }];
  if ((typed.match(/\p{L}/gu) ?? []).length < 2) return [];

  const comma = typed.lastIndexOf(',');
  if (comma >= 0) {
    const [name, state] = [typed.slice(0, comma).trim(), findState(typed.slice(comma + 1))];
    if (state) return name ? [{ name, state: state.short }] : [];
  }
  // Without a comma only an abbreviation counts, since "West New York" is a town
  const [, name, ending] = typed.match(/^(.*\S)\s+([a-z]{2})$/i) ?? [];
  const state = ending && findState(ending);
  // A state in full comes last for the same reason, and the longest wins, so "West Virginia" isn't Virginia
  const words = typed.replace(/\s+/g, ' ');
  const [spelled] = STATES.filter((s) => words.toLowerCase().endsWith(` ${s.name.toLowerCase()}`)).sort((a, b) => b.name.length - a.name.length);
  return [
    ...(state ? [{ name, state: state.short }] : []),
    { name: typed },
    ...(spelled ? [{ name: words.slice(0, -spelled.name.length - 1), state: spelled.short }] : []),
  ];
}

/** Whether a saved town says which one it is. "Toronto" doesn't: Ohio has one too. */
export function saysWhere(text) {
  const [first] = placeSearches(text);
  return Boolean(first?.zip || first?.state);
}

const ACCENTS = { A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'ÚÜ', N: 'Ñ' };
const MOST_SPELLINGS = 16; // the search goes in an address, which can't be too long

// The list has Española and Mayagüez, but few people type the accent. No town there needs more than one.
const withAccents = (name) => [...name].flatMap((letter, i) => [...(ACCENTS[letter] ?? '')].map((accent) => name.slice(0, i) + accent + name.slice(i + 1))).slice(0, MOST_SPELLINGS);

/** The part of the search that picks places by name. */
export function nameFilter({ name, state }) {
  const plain = name.normalize('NFC').replace(/[‘’]/g, "'").replace(/[^\p{L}\p{N} .'-]/gu, '').replace(/\s+/g, ' ').trim().toUpperCase()
    .replace(/^FT\.? /, 'FORT ').replace(/^MT\.? /, 'MOUNT ');
  const saint = plain.match(/^(?:ST\.?|SAINT) (.+)/)?.[1];
  const names = saint ? [`ST. ${saint}`, `SAINT ${saint}`] : [plain];
  if (/\S CITY$/.test(plain)) names.push(plain.slice(0, -5)); // New York City is listed as New York
  if (plain.length > 3 && 'HONOLULU'.startsWith(plain)) names.push(`URBAN ${plain}`); // how the list has it
  names.push(...withAccents(plain));
  // _ stands for any one character, so "Winston Salem" finds Winston-Salem
  const starts = names.map((start) => `UPPER(BASENAME) LIKE '${start.replaceAll("'", "''").replace(/[ -]/g, '_')}%'`);
  const code = STATES.find(({ short }) => short === state)?.code;
  return `(${starts.join(' OR ')})${code ? ` AND STATE='${code}'` : ''}`;
}

// "Nashville-Davidson metropolitan government (balance)" is Nashville to everyone who lives there
function commonName({ BASENAME, NAME }) {
  if (BASENAME === 'Urban Honolulu') return 'Honolulu';
  if (!/\(balance\)|government|urban county/i.test(`${BASENAME} ${NAME}`)) return BASENAME;
  return BASENAME.replace(/ city \(balance\)$/i, '').split(/[-/]/)[0].trim();
}

const simple = (name) => name.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').replace(/^saint/, 'st');
// The Weather Service accepts at most four decimals
const degrees = (text) => (typeof text === 'string' && text.trim() ? Number(Number(text).toFixed(4)) : NaN);

/** Places from the search's rows: an exact name first, then the most people, and each name once per state. */
export function readPlaces(rows, { name, zip }) {
  const found = (Array.isArray(rows) ? rows : []).flatMap((row) => {
    const place = row?.attributes;
    const [latitude, longitude] = [degrees(place?.INTPTLAT), degrees(place?.INTPTLON)];
    if (Number.isNaN(latitude) || Number.isNaN(longitude)) return [];
    if (zip) return [{ label: zip, name: null, latitude, longitude }];
    const state = STATES.find(({ code }) => code === place.STATE);
    if (!state || !place.BASENAME) return [];
    const town = commonName(place);
    const label = `${town}, ${state.short}`;
    return [{ label, name: label, latitude, longitude, exact: simple(town) === simple(name), people: Number(place.POP100) || 0 }];
  });
  found.sort((a, b) => b.exact - a.exact || b.people - a.people);
  return found
    .filter((place, i) => found.findIndex(({ label }) => label === place.label) === i)
    .map(({ label, name: shown, latitude, longitude }) => ({ label, name: shown, latitude, longitude }));
}
