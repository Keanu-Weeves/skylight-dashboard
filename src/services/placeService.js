import { nameFilter, placeSearches, readPlaces } from '../lib/places.js';

const CENSUS = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb';
const PLACES = `${CENSUS}/tigerWMS_Census2020/MapServer`;
const ZIPS = `${CENSUS}/PUMA_TAD_TAZ_UGA_ZCTA/MapServer/1`;
// Cities, places without a city government, and then towns, townships and boroughs. The last also has areas that are only for counting people.
const LAYERS = [[26, ''], [28, ''], [20, " AND FUNCSTAT IN ('A','F','G')"]];
const MOST = 8;

async function find(layer, where, extra, signal) {
  const query = new URLSearchParams({ where, returnGeometry: 'false', f: 'json', ...extra });
  const response = await fetch(`${layer}/query?${query}`, { signal });
  if (!response.ok) throw new Error(`The town search answered ${response.status}`);
  const { features, error } = await response.json();
  if (error) throw new Error(`The town search answered ${error.code}`); // sent with a normal status
  return features ?? [];
}

/** Towns in the United States that match what was typed, best first. Throws if the search can't be reached. */
export async function searchPlaces(text, signal = AbortSignal.timeout?.(15 * 1000)) {
  for (const search of placeSearches(text)) {
    const rows = search.zip
      ? await find(ZIPS, `ZCTA5='${search.zip}'`, { outFields: 'INTPTLAT,INTPTLON' }, signal)
      : (await Promise.all(LAYERS.map(([id, only]) => find(`${PLACES}/${id}`, nameFilter(search) + only, {
        outFields: 'BASENAME,NAME,STATE,POP100,INTPTLAT,INTPTLON', orderByFields: 'POP100 DESC', resultRecordCount: 25,
      }, signal)))).flat();
    const places = readPlaces(rows, search);
    if (places.length) return places.slice(0, MOST);
  }
  return [];
}
