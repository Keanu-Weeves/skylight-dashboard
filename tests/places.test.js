import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nameFilter, placeSearches, readPlaces, saysWhere } from '../src/lib/places.js'

const row = (BASENAME, STATE, POP100, more = {}) => ({ attributes: { BASENAME, NAME: `${BASENAME} city`, STATE, POP100, INTPTLAT: '+33.7629088', INTPTLON: '-084.4226745', ...more } })
// The search without the spellings that add an accent, which have their own test
const plainFilter = (search) => nameFilter(search).replace(/ OR UPPER\(BASENAME\) LIKE '[^%]*[ÁÉÍÓÚÜÑ][^%]*%'/g, '')
const labels = (rows, name) => readPlaces(rows, { name }).map((p) => p.label)

test('towns, states and zip codes are read the way people type them', () => {
  assert.deepEqual(placeSearches(' atlanta ga '), [{ name: 'atlanta', state: 'GA' }, { name: 'atlanta ga' }])
  assert.deepEqual(placeSearches('Atlanta, Georgia, USA'), [{ name: 'Atlanta', state: 'GA' }])
  assert.deepEqual(placeSearches('Atlanta, GA'), [{ name: 'Atlanta', state: 'GA' }])
  assert.deepEqual(placeSearches('30309-1234'), [{ zip: '30309' }])
  assert.deepEqual(placeSearches('Santa Fe'), [{ name: 'Santa Fe' }]) // "Fe" isn't a state
  assert.deepEqual(placeSearches('West New York'), [{ name: 'West New York' }, { name: 'West', state: 'NY' }]) // a town in New Jersey, so that comes first
  assert.deepEqual(placeSearches('Atlanta Georgia'), [{ name: 'Atlanta Georgia' }, { name: 'Atlanta', state: 'GA' }])
  assert.deepEqual(placeSearches('charleston  west virginia').at(-1), { name: 'charleston', state: 'WV' })
  assert.deepEqual(placeSearches('New York'), [{ name: 'New York' }])
  assert.deepEqual(placeSearches('Washington, D.C.'), [{ name: 'Washington', state: 'DC' }])
  assert.deepEqual(placeSearches('London, UK'), [{ name: 'London, UK' }])
  for (const none of ['', '  ', 'a', ',', ', GA', null, undefined, 42, '%%%', '123']) assert.deepEqual(placeSearches(none), [], String(none))
})

test('the search is safe and forgiving', () => {
  assert.equal(plainFilter({ name: "Coeur d'Alene" }), "(UPPER(BASENAME) LIKE 'COEUR_D''ALENE%')")
  assert.equal(plainFilter({ name: 'Coeur d’Alene', state: 'ID' }), "(UPPER(BASENAME) LIKE 'COEUR_D''ALENE%') AND STATE='16'")
  assert.equal(plainFilter({ name: 'st paul' }), "(UPPER(BASENAME) LIKE 'ST._PAUL%' OR UPPER(BASENAME) LIKE 'SAINT_PAUL%')")
  assert.equal(plainFilter({ name: 'Ft. Worth' }), "(UPPER(BASENAME) LIKE 'FORT_WORTH%')")
  assert.equal(plainFilter({ name: 'mt pleasant' }), "(UPPER(BASENAME) LIKE 'MOUNT_PLEASANT%')")
  assert.equal(plainFilter({ name: 'New York City' }), "(UPPER(BASENAME) LIKE 'NEW_YORK_CITY%' OR UPPER(BASENAME) LIKE 'NEW_YORK%')")
  assert.equal(plainFilter({ name: 'City' }), "(UPPER(BASENAME) LIKE 'CITY%')")
  const odd = plainFilter({ name: "x%' OR 1=1; --_" })
  assert.equal(odd, "(UPPER(BASENAME) LIKE 'X''_OR_11___%')")
})

test('Honolulu is the city, not the far end of its islands', () => {
  assert.equal(plainFilter({ name: 'honolulu' }), "(UPPER(BASENAME) LIKE 'HONOLULU%' OR UPPER(BASENAME) LIKE 'URBAN_HONOLULU%')")
  assert.ok(!plainFilter({ name: 'Ho' }).includes('URBAN')) // Houston
  assert.deepEqual(labels([row('Urban Honolulu', '15', 350964)], 'honolulu'), ['Honolulu, HI'])
})

test('an exact name comes first, then the biggest, once per state', () => {
  assert.deepEqual(labels([row('Springfield', '29', 169176), row('Spring', '48', 62559), row('Springfield', '25', 155929), row('Springfield', '29', 5)], 'spring'), ['Spring, TX', 'Springfield, MO', 'Springfield, MA'])
})

test('official names become the ones people use', () => {
  const names = { 'Nashville-Davidson metropolitan government (balance)': 'Nashville', 'Louisville/Jefferson County metro government (balance)': 'Louisville', 'Indianapolis city (balance)': 'Indianapolis', 'Athens-Clarke County unified government (balance)': 'Athens', 'Winston-Salem': 'Winston-Salem', 'Boise City': 'Boise City' }
  for (const [official, name] of Object.entries(names)) assert.deepEqual(labels([row(official, '47', 1)], name), [`${name}, TN`])
  assert.deepEqual(labels([row('Lexington-Fayette', '21', 1, { NAME: 'Lexington-Fayette urban county' })], 'lexington'), ['Lexington, KY'])
  assert.deepEqual(labels([row('Nashville', '18', 9999), row('Nashville-Davidson metropolitan government (balance)', '47', 689447)], 'nashville'), ['Nashville, TN', 'Nashville, IN'])
})

test('coordinates suit the Weather Service, and damaged rows are left out', () => {
  assert.deepEqual(readPlaces([row('Atlanta', '13', 1)], { name: 'atlanta' })[0], { label: 'Atlanta, GA', name: 'Atlanta, GA', latitude: 33.7629, longitude: -84.4227 })
  assert.deepEqual(readPlaces([row('Atlanta', '99', 1), row('Atlanta', '13', 1, { INTPTLAT: null }), {}, null, row(null, '13', 1)], { name: 'a' }), [])
  for (const none of [null, undefined, {}, 'x']) assert.deepEqual(readPlaces(none, { name: 'a' }), [])
  const zip = readPlaces([{ attributes: { ZCTA5: '30309', INTPTLAT: '+33.7998506', INTPTLON: '-084.3858370' } }], { zip: '30309' })
  assert.deepEqual(zip, [{ label: '30309', name: null, latitude: 33.7999, longitude: -84.3858 }])
})

test('accents can be left out', () => {
  assert.ok(nameFilter({ name: 'Espanola', state: 'NM' }).includes("LIKE 'ESPAÑOLA%'"))
  assert.ok(nameFilter({ name: 'canon city' }).includes("LIKE 'CAÑON_CITY%'"))
  assert.ok(nameFilter({ name: 'Mayaguez' }).includes("LIKE 'MAYAGÜEZ%'"))
  assert.ok(nameFilter({ name: 'Espan\u0303ola' }).includes("LIKE 'ESPAÑOLA%'")) // some keyboards send the accent on its own
  assert.ok(nameFilter({ name: 'n'.repeat(80) }).length < 2500) // it goes in an address
  assert.deepEqual(labels([row('Española City', '35', 90), row('Española', '35', 10)], 'espanola'), ['Española, NM', 'Española City, NM'])
})

test('a saved town only counts if it says which one it is', () => {
  for (const clear of ['Atlanta, GA', 'atlanta ga', 'Paris, Texas', '30309', 'Washington, D.C.']) assert.equal(saysWhere(clear), true, clear)
  // Each is also a town in America, so guessing could show the wrong place's alerts
  for (const vague of ['Toronto', 'London', 'Vancouver', 'London, UK', 'Toronto ON', 'Springfield', 'Port Washington', '', null]) assert.equal(saysWhere(vague), false, String(vague))
})
