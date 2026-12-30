import assert from 'node:assert/strict'
import { test } from 'node:test'
import { WeatherError, choosePlace, forecastView, iconFor, placeQueries, toWeather } from '../src/lib/weather.js'

const hour = (startTime, more = {}) => ({
  startTime, endTime: new Date(+new Date(startTime) + 36e5).toISOString(), isDaytime: true, temperature: 50, temperatureUnit: 'F',
  probabilityOfPrecipitation: { value: 0 }, relativeHumidity: { value: 60 }, windSpeed: '5 mph', shortForecast: 'Sunny', ...more,
})
const hoursFrom = (first, count, each = () => ({})) => Array.from({ length: count }, (_, i) => {
  const local = new Date(+new Date(`${first}Z`) + i * 36e5).toISOString().slice(0, 19)
  return hour(`${local}-05:00`, each(i))
})
const part = (startTime, isDaytime, temperature, rain = 0, shortForecast = 'Sunny') =>
  ({ startTime, isDaytime, temperature, temperatureUnit: 'F', probabilityOfPrecipitation: { value: rain }, shortForecast })
const point = { timeZone: 'America/New_York', astronomicalData: { sunrise: '2026-12-28T07:41:16-05:00', sunset: '2026-12-28T17:37:07-05:00' } }
const build = (parts) => toWeather({ place: 'Atlanta, Georgia', point, hourly: [], daily: [], feels: null, alerts: [], ...parts })
const at = (time) => new Date(`${time}-05:00`)

test('forecast words become the right icon', () => {
  const cases = [
    ['Sunny', 'sun'], ['Mostly Sunny', 'sun'], ['Partly Sunny', 'partly'], ['Mostly Cloudy', 'cloud'], ['Hot', 'sun'],
    ['Slight Chance Rain Showers then Partly Sunny', 'rain'], ['Showers And Thunderstorms Likely', 'storm'], ['Chance T-storms', 'storm'],
    ['Rain And Snow Likely', 'snow'], ['Light Snow', 'snow'], ['Chance Flurries', 'snow'], ['Sleet', 'snow'], ['Wintry Mix', 'snow'],
    ['Freezing Rain', 'rain'], ['Patchy Drizzle', 'rain'], ['Patchy Fog then Sunny', 'sun'], ['Areas Of Fog', 'fog'], ['Haze', 'fog'],
    ['', 'cloud'], [null, 'cloud'], [undefined, 'cloud'], ['Something New', 'cloud'],
  ]
  for (const [words, icon] of cases) assert.equal(iconFor(words, true), icon, String(words))
  assert.deepEqual(['Clear', 'Mostly Clear', 'Partly Cloudy', 'Rain'].map((words) => iconFor(words, false)), ['moon', 'moon', 'cloud', 'rain'])
})

test('the current hour comes from the clock, so an older forecast still shows the right one', () => {
  const weather = build({ hourly: hoursFrom('2026-12-30T08:00:00', 30, (i) => ({ temperature: 30 + i })) })
  assert.equal(forecastView(weather, at('2026-12-30T08:59:59')).temp, 30)
  assert.equal(forecastView(weather, at('2026-12-30T09:00:00')).temp, 31)
  assert.equal(forecastView(weather, at('2026-12-30T13:10:00')).hours[0].label, 'Now')
  assert.equal(forecastView(weather, at('2026-12-30T13:10:00')).hours[1].label, '2 PM')
})

test('a forecast that starts with the next hour is used right away, but not one from later on', () => {
  const weather = build({ hourly: hoursFrom('2026-12-30T15:00:00', 5) })
  assert.equal(forecastView(weather, at('2026-12-30T14:50:00')).temp, 50)
  assert.equal(forecastView(weather, at('2026-12-30T13:59:00')), null)
})

test('a forecast that has run out shows nothing instead of old numbers', () => {
  const weather = build({ hourly: hoursFrom('2026-12-30T08:00:00', 3) })
  assert.equal(forecastView(weather, at('2026-12-30T11:00:00')), null)
  assert.equal(forecastView(build({}), at('2026-12-30T11:00:00')), null)
  assert.equal(forecastView(null, new Date()), null)
})

test('missing values never become numbers', () => {
  const blank = hoursFrom('2026-12-30T08:00:00', 14, () => ({ probabilityOfPrecipitation: { value: null }, relativeHumidity: undefined, windSpeed: null, shortForecast: null }))
  const view = forecastView(build({ hourly: blank, point: {} }), at('2026-12-30T08:00:00'))
  assert.equal(view.hours[0].rain, 0)
  assert.equal(view.feelsLike, null)
  assert.equal(view.humidity, null)
  assert.equal(view.wind, null)
  assert.equal(view.sunrise, null)
  assert.deepEqual(view.alerts, [])
})

test('an answer in another form is refused, so the last good forecast stays', () => {
  for (const bad of [undefined, null, 'x', {}, [{}], [{ startTime: 'soon', endTime: 'later', temperature: 5 }]]) {
    assert.deepEqual(build({ hourly: bad, daily: bad, alerts: bad }).hours, [], JSON.stringify(bad))
  }
})

test('days read in Celsius are changed to Fahrenheit', () => {
  const weather = build({ hourly: hoursFrom('2026-12-30T08:00:00', 1, () => ({ temperature: 10, temperatureUnit: 'C' })) })
  assert.equal(forecastView(weather, at('2026-12-30T08:00:00')).temp, 50)
})

test('feels-like covers spans of several hours and of days', () => {
  const feels = { uom: 'wmoUnit:degC', values: [
    { validTime: '2026-12-30T13:00:00+00:00/PT1H', value: 0 },
    { validTime: '2026-12-30T14:00:00+00:00/PT2H', value: 10 },
    { validTime: '2026-12-30T16:00:00+00:00/P1DT6H', value: 20 },
    { validTime: 'nonsense', value: 90 },
    { validTime: '2027-01-01T00:00:00+00:00/PT5H', value: null },
  ] }
  const weather = build({ hourly: hoursFrom('2026-12-30T08:00:00', 60), feels })
  const feel = (time) => forecastView(weather, at(time)).feelsLike
  assert.deepEqual(['2026-12-30T08:30:00', '2026-12-30T10:59:00', '2026-12-31T16:00:00', '2026-12-31T17:30:00', '2026-12-31T20:00:00'].map(feel), [32, 50, 68, null, null])
})

test('each day joins its high, its night low and the higher rain chance', () => {
  const daily = [
    part('2026-12-30T06:00:00-05:00', true, 51, 10), part('2026-12-30T18:00:00-05:00', false, 29, 40, 'Rain'),
    part('2026-12-31T06:00:00-05:00', true, 54, null),
  ]
  const { days } = forecastView(build({ hourly: hoursFrom('2026-12-30T08:00:00', 40), daily }), at('2026-12-30T08:00:00'))
  assert.deepEqual(days.map(({ name, high, low, rain, icon }) => [name, high, low, rain, icon]), [['Today', 51, 29, 40, 'sun'], ['Thu', 54, null, 0, 'sun']])
})

test('in the evening, and after midnight, today still makes sense', () => {
  const hourly = hoursFrom('2026-12-30T19:00:00', 48)
  const evening = [part('2026-12-30T19:00:00-05:00', false, 29, 0, 'Clear'), part('2026-12-31T06:00:00-05:00', true, 54)]
  const tonight = forecastView(build({ hourly, daily: evening }), at('2026-12-30T19:30:00')).days[0]
  assert.deepEqual([tonight.name, tonight.high, tonight.low, tonight.icon], ['Today', null, 29, 'moon'])

  // Before dawn there are two nights on one date. The low shown is for the night to come.
  const overnight = [part('2026-12-31T00:00:00-05:00', false, 31), part('2026-12-31T06:00:00-05:00', true, 54), part('2026-12-31T18:00:00-05:00', false, 25)]
  const days = forecastView(build({ hourly, daily: overnight }), at('2026-12-31T00:30:00')).days
  assert.deepEqual(days.map(({ name, high, low }) => [name, high, low]), [['Today', 54, 25]])

  // A forecast from before midnight drops yesterday
  assert.deepEqual(forecastView(build({ hourly, daily: evening }), at('2026-12-31T00:30:00')).days.map((d) => d.name), ['Today'])
})

test('a chosen day lists its own hours', () => {
  const view = forecastView(build({ hourly: hoursFrom('2026-12-30T20:00:00', 40), daily: [part('2026-12-31T06:00:00-05:00', true, 54)] }), at('2026-12-30T20:00:00'))
  assert.equal(view.days[0].hours.length, 24)
  assert.equal(view.days[0].hours[0].label, '12 AM')
  assert.equal(view.hours.length, 13)
})

test('the summary says when it will start or stop', () => {
  const say = (first, chance, words = 'Rain') => forecastView(
    build({ hourly: hoursFrom(first, 14, (i) => ({ probabilityOfPrecipitation: { value: chance(i) }, shortForecast: chance(i) >= 50 ? words : 'Cloudy' })) }), at(first),
  ).summary
  assert.equal(say('2026-12-30T15:00:00', (i) => (i >= 5 ? 70 : 10)), 'Dry until rain around 8 PM.')
  assert.equal(say('2026-12-30T15:00:00', (i) => (i < 9 ? 70 : 0)), 'Rain until about 12 AM.')
  assert.equal(say('2026-12-30T15:00:00', () => 0), 'Dry for the next 12 hours.')
  assert.equal(say('2026-12-30T15:00:00', () => 90, 'Snow'), 'Snow for the next 12 hours.')
  assert.equal(say('2026-12-30T15:00:00', (i) => (i >= 2 ? 50 : 0), 'Thunderstorms'), 'Dry until storms around 5 PM.')
})

const alert = (event, more = {}) => ({ properties: {
  id: event + (more.id ?? ''), event, severity: 'Moderate', status: 'Actual', messageType: 'Alert',
  onset: '2026-12-30T06:00:00-05:00', expires: '2026-12-30T18:00:00-05:00', ends: null, ...more,
} })

test('alerts show the worst first and go away when they end', () => {
  const alerts = [
    alert('Wind Advisory'), alert('Tornado Warning', { severity: 'Extreme' }), alert('Test', { status: 'Test' }), alert('Old', { messageType: 'Cancel' }),
    alert('Flood Watch', { expires: '2026-12-30T09:00:00-05:00', ends: '2026-12-31T07:00:00-05:00' }), alert('Wind Advisory', { id: 2 }), alert('Over', { expires: '2026-12-30T07:00:00-05:00' }),
    {}, null, alert(undefined),
  ]
  const names = (time) => forecastView(build({ hourly: hoursFrom('2026-12-30T08:00:00', 40), alerts }), at(time)).alerts.map((a) => a.text)
  assert.deepEqual(names('2026-12-30T10:00:00'), ['Tornado Warning', 'Wind Advisory', 'Flood Watch until Thu 7 AM'])
  assert.deepEqual(names('2026-12-30T18:00:00'), ['Flood Watch until Thu 7 AM'])
  assert.deepEqual(names('2026-12-31T07:00:00'), [])
})

test('an alert says if it starts later', () => {
  const later = alert('Winter Storm Watch', { onset: '2026-12-31T13:30:00-05:00', ends: '2027-01-01T06:00:00-05:00' })
  const view = forecastView(build({ hourly: hoursFrom('2026-12-30T08:00:00', 40), alerts: [later] }), at('2026-12-30T10:00:00'))
  assert.equal(view.alerts[0].text, 'Winter Storm Watch from Thu 1:30 PM')
})

test('the town is found even when it is typed loosely', () => {
  assert.deepEqual(placeQueries('  atlanta ga '), [{ name: 'atlanta, ga' }, { name: 'atlanta ga' }])
  assert.deepEqual(placeQueries('Atlanta, GA'), [{ name: 'Atlanta, GA' }])
  // 75001 is in Texas, and also in Paris
  for (const zip of ['75001', ' 75001-1234 ']) assert.deepEqual(placeQueries(zip), [{ name: '75001', countryCode: 'US' }])
  for (const empty of ['', '  ', null, undefined]) assert.deepEqual(placeQueries(empty), [])

  const dam = { name: 'Atlanta Dam', feature_code: 'DAM', country_code: 'US', latitude: 1, longitude: 2 }
  const town = { name: 'Atlanta', admin1: 'Georgia', feature_code: 'PPLA', country_code: 'US', latitude: 33.749, longitude: -84.38798 }
  assert.deepEqual(choosePlace([dam, town]), { name: 'Atlanta, Georgia', latitude: 33.749, longitude: -84.388 })
  assert.equal(choosePlace([dam]).name, 'Atlanta Dam')
  for (const none of [undefined, null, [], {}]) assert.equal(choosePlace(none), null)
})

test('a town outside the United States is named as the problem', () => {
  assert.throws(() => choosePlace([{ name: 'London', feature_code: 'PPLC', country_code: 'GB', latitude: 51, longitude: 0 }]),
    (error) => error instanceof WeatherError && error.reason === 'abroad')
})
