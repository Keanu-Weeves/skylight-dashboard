import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { DEFAULT_CALENDAR, dayBoard, readCalendar, routineLabel, shownInHours } from '../src/lib/calendarBoard.js'
import { eventsFor, knownPeople, nextEvent, toEvent } from '../src/lib/calendarDays.js'

beforeEach(() => { process.env.TZ = 'America/New_York' })

const members = [{ id: 'm', name: 'Maya', tone: 0 }, { id: 'l', name: 'Leo', tone: 7 }]
const on = (d, h = 0, min = 0) => new Date(2026, 11, d, h, min)
const google = (summary, start, end, stored) => ({ id: summary, summary, start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() }, extendedProperties: { private: stored } })
const make = (title, start, end, stored = {}) => toEvent(google(title, start, end, { hearthosPerson: 'm', ...stored }), members)
const work = { hearthosKind: 'routine' }
const names = (list) => list.map((event) => event.title)
const brief = (board) => ({ allDay: names(board.allDay), routines: board.routines.map((r) => [r.personId, names(r.blocks), r.extra]), parts: board.parts.map(names) })

test('Work and School fold by themselves, and only when that is the whole title', () => {
  const folds = (title, stored) => make(title, on(30, 9), on(30, 17), stored).routine
  for (const title of ['Work', ' school ', 'WORK', 'Work - Maya', 'Daycare', 'Day care']) assert.equal(folds(title), true, title)
  for (const title of ['Work party', 'No school', 'School play', 'Homework', 'Fireworks', 'Work on the fence', '']) assert.equal(folds(title), false, title)
  assert.equal(folds('Team call', work), true)
  assert.equal(folds('Work', { hearthosKind: 'plan' }), false) // someone turned it off
  assert.equal(folds('Team call', { hearthosKind: 'nonsense' }), false)
})

test('a family appointment during work hours is never folded away', () => {
  const events = [make('Work', on(30, 9), on(30, 17)), make('Standup', on(30, 9), on(30, 9, 30), work), make('Dentist', on(30, 12, 30), on(30, 13))]
  assert.deepEqual(brief(dayBoard(events, on(30), true)), { allDay: [], routines: [['m', ['Work'], 1]], parts: [[], ['Dentist'], []] })
  assert.deepEqual(brief(dayBoard(events, on(30), false)), { allDay: [], routines: [], parts: [['Work', 'Standup'], ['Dentist'], []] })
})

test('every event is somewhere on each day it touches, folded or not', () => {
  const events = [
    make('Work', on(30, 22), on(31, 6)), make('Handover', on(31, 5, 30), on(31, 6, 30), work), make('Late film', on(30, 23), on(31, 1)),
    make('Noon', on(30, 12), on(30, 13)), make('Five', on(30, 17), on(30, 17)), make('Until midnight', on(30, 20), on(31, 0)),
    make('Trip', on(29, 9), on(31, 9)), make('School', on(30, 0), on(31, 0)),
    toEvent({ id: 'a', summary: 'Work', start: { date: '2026-12-30' }, end: { date: '2026-12-31' } }, members),
  ]
  for (const fold of [true, false]) {
    const count = (d) => { const b = dayBoard(events, on(d), fold); return b.allDay.length + b.parts.flat().length + b.routines.flatMap((r) => r.events).length }
    assert.deepEqual([28, 29, 30, 31].map(count), [0, 1, 8, 4])
  }
  const thirty = brief(dayBoard(events, on(30), true))
  assert.deepEqual(thirty.allDay, ['Trip', 'School', 'Work']) // all day means all day, whatever it's called
  assert.deepEqual(thirty.parts, [[], ['Noon'], ['Five', 'Until midnight', 'Late film']])
  assert.deepEqual(brief(dayBoard(events, on(31), true)).parts, [['Late film'], [], []])
})

test('each person has their own line, and the whole family can have one too', () => {
  const events = [make('Work', on(30, 9), on(30, 17)), make('School', on(30, 8), on(30, 15), { hearthosPerson: 'l' }), make('School', on(30, 8), on(30, 15), { hearthosPerson: 'family' })]
  assert.deepEqual(dayBoard(events, on(30), true).routines.map((r) => r.personId).sort(), ['l', 'm', null].sort())
})

test('the line says the hours, and leaves out no part of the day that is taken', () => {
  const label = (...events) => routineLabel(dayBoard(events, on(30), true).routines[0], on(30))
  assert.equal(label(make('Work', on(30, 9), on(30, 17))), '9–5')
  assert.equal(label(make('School', on(30, 8, 15), on(30, 15, 15))), '8:15–3:15')
  assert.equal(label(make('Work', on(29, 22), on(30, 6))), 'Until 6')
  assert.equal(label(make('Work', on(30, 22), on(31, 6))), '10–6')
  assert.equal(label(make('Work', on(30, 9), on(30, 12)), make('Work', on(30, 13), on(30, 17))), '9–12, 1–5') // a split shift
  assert.equal(label(make('Work', on(30, 9), on(30, 17)), make('Standup', on(30, 9), on(30, 10), work), make('Late call', on(30, 18), on(30, 19), work)), '9–5, 6–7')
  assert.equal(label(...[9, 11, 13].map((h) => make('Call', on(30, h), on(30, h + 1), work))), 'From 9')
})

test('the count is of what the hours do not already stand for', () => {
  const line = (...events) => { const r = dayBoard(events, on(30), true).routines[0]; return [r.title, names(r.blocks), r.extra] }
  assert.deepEqual(line(make('Work', on(30, 9), on(30, 17))), ['Work', ['Work'], 0])
  assert.deepEqual(line(make('Offsite', on(30, 9), on(30, 17), work), make('Work', on(30, 9), on(30, 17))), ['Work', ['Work'], 1])
  assert.deepEqual(line(make('Work', on(30, 13), on(30, 17)), make('Work', on(30, 9), on(30, 12))), ['Work', ['Work', 'Work'], 2])
  assert.deepEqual(line(make('Call', on(30, 9), on(30, 10), work), make('Review', on(30, 15), on(30, 16), work)), ['Work or school', ['Call', 'Review'], 2])
})

test('opening one person’s line puts only their events back in the hours', () => {
  const events = [make('Work', on(30, 9), on(30, 17)), make('School', on(30, 8), on(30, 15), { hearthosPerson: 'l' }), make('Dentist', on(30, 12), on(30, 13))]
  const board = dayBoard(events, on(30), true)
  assert.deepEqual(names(shownInHours(events, board, () => false)), ['Dentist'])
  assert.deepEqual(names(shownInHours(events, board, (id) => id === 'l')), ['School', 'Dentist'])
})

test('events for someone removed from the family go to everyone', () => {
  const events = [make('Work', on(30, 9), on(30, 17)), make('Swim', on(30, 18), on(30, 19), { hearthosPerson: 'l' })]
  const left = knownPeople(events, [members[1]])
  assert.deepEqual(left.map((e) => [e.title, e.personId, e.tone]), [['Work', null, null], ['Swim', 'l', 7]])
  assert.equal(left[1], events[1])
  assert.equal(eventsFor(left, ['l']).length, 2)
})

test('Home says what is next, not that someone is at work', () => {
  const events = [make('Work', on(30, 9), on(30, 17)), make('Dentist', on(30, 12), on(30, 13))]
  assert.equal(nextEvent(events, on(30, 10)).title, 'Dentist')
  assert.equal(nextEvent(events, on(30, 14)).title, 'Work') // nothing else is left
})

test('a damaged or old saved layout goes back to the default', () => {
  for (const bad of [null, '', '{', '[]', '"x"', 'null', '{"layout":"constructor","fold":"no"}']) assert.deepEqual(readCalendar(bad), DEFAULT_CALENDAR, String(bad))
  assert.deepEqual(readCalendar('{"layout":"together","fold":false,"extra":1}'), { layout: 'together', fold: false })
})
