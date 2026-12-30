import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { dateKey, describeWhen, toEvent } from '../src/lib/calendarDays.js'
import { changedEvent, formFromEvent, formProblem, moveEvent, moveRequest, newForm, snapMinutes, withChange } from '../src/lib/eventForm.js'

beforeEach(() => { process.env.TZ = 'America/New_York' })

const ZONE = 'America/New_York'
const members = [{ id: 'sam', name: 'Sam', tone: 1 }, { id: 'leo', name: 'Leo', tone: 2 }]
const on = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min)
const google = (more = {}) => ({ id: 'g1', summary: 'Dentist - Sam', start: { dateTime: '2026-12-30T15:30:00-05:00' }, end: { dateTime: '2026-12-30T16:15:00-05:00' }, ...more })
const event = (more) => toEvent(google(more), members)
const edit = (item, change, series) => {
  const before = formFromEvent(toEvent(item, members), series)
  return changedEvent({ ...before, ...change }, before, ZONE, members)
}

test('who an event is for is stored, and only guessed when it is not', () => {
  const stored = (person, summary) => event({ summary, extendedProperties: { private: { hearthosPerson: person } } })
  assert.equal(event().personId, 'sam')
  assert.equal(stored('leo', 'Dentist with Sam').personId, 'leo')
  assert.equal(stored('family', 'Dinner at Sam and Leo’s').personId, null)
  assert.equal(stored('family', 'Dinner at Sam and Leo’s').tone, null)
  assert.equal(stored('removed-person', 'Swim - Leo').personId, 'leo')
  assert.equal(stored('removed-person', 'Swim').personId, null)
  assert.equal(stored('', 'Swim - Leo').personId, 'leo')
})

test('the name after the dash is left out of the title once its color says it', () => {
  assert.equal(event().title, 'Dentist')
  assert.equal(event({ summary: 'Dentist -  SAM ' }).title, 'Dentist')
  assert.equal(event({ summary: 'Lunch with Sam' }).title, 'Lunch with Sam')
  assert.equal(event({ summary: '- Sam' }).title, '- Sam')
  assert.equal(event({ summary: 'Follow-up - Sam' }).title, 'Follow-up')
  // Stored for Leo, so Sam's name still means something
  assert.equal(event({ extendedProperties: { private: { hearthosPerson: 'leo' } } }).title, 'Dentist - Sam')
})

test('events other people own can be seen but not edited', () => {
  assert.equal(event().canEdit, true)
  assert.equal(event({ organizer: { self: true } }).canEdit, true)
  assert.equal(event({ organizer: { email: 'x' } }).canEdit, false)
  assert.equal(event({ organizer: { email: 'x' }, guestsCanModify: true }).canEdit, true)
  for (const eventType of ['birthday', 'fromGmail', 'outOfOffice']) assert.equal(event({ eventType }).canEdit, false)
})

test('a new event starts where it was tapped, or at the next hour today', () => {
  const now = on(2026, 12, 30, 9, 20)
  const times = (form) => [form.date, form.start, form.endDate, form.end]
  assert.deepEqual(times(newForm({ day: on(2026, 12, 31), minutes: 870, now })), ['2026-12-31', '14:30', '2026-12-31', '15:30'])
  assert.deepEqual(times(newForm({ day: on(2026, 12, 30), now })), ['2026-12-30', '10:00', '2026-12-30', '11:00'])
  assert.deepEqual(times(newForm({ day: on(2026, 12, 31), now })), ['2026-12-31', '09:00', '2026-12-31', '10:00'])
  assert.deepEqual(times(newForm({ day: on(2026, 12, 30), minutes: 1410, now })), ['2026-12-30', '23:30', '2026-12-31', '00:30'])
  assert.deepEqual(times(newForm({ day: on(2026, 12, 30), now: on(2026, 12, 30, 23, 40) })), ['2026-12-30', '23:00', '2026-12-31', '00:00'])
})

test('moving the start keeps the length, even past midnight or into another month', () => {
  const form = newForm({ day: on(2026, 12, 30), minutes: 540, now: on(2026, 12, 1) })
  const pick = ({ date, start, endDate, end }) => [date, start, endDate, end]
  assert.deepEqual(pick(withChange(form, { start: '23:30' })), ['2026-12-30', '23:30', '2026-12-31', '00:30'])
  assert.deepEqual(pick(withChange(form, { date: '2027-01-31' })), ['2027-01-31', '09:00', '2027-01-31', '10:00'])
  assert.deepEqual(pick(withChange(form, { end: '09:15' })), ['2026-12-30', '09:00', '2026-12-30', '09:15'])
  // A date input is empty while someone types in it
  assert.deepEqual(pick(withChange(form, { date: '' })), ['', '09:00', '2026-12-30', '10:00'])
  assert.deepEqual(pick(withChange({ ...form, date: '' }, { date: '2026-12-31' })), ['2026-12-31', '09:00', '2026-12-31', '10:00'])
  assert.deepEqual(pick(withChange({ ...form, end: '08:00' }, { start: '10:00' })), ['2026-12-30', '10:00', '2026-12-30', '11:00'])
})

test('mistakes in the form are explained before anything is sent', () => {
  const form = { ...newForm({ day: on(2026, 12, 30), minutes: 540, now: on(2026, 12, 1) }), title: 'Swim' }
  assert.equal(formProblem(form), null)
  assert.match(formProblem({ ...form, title: '  ' }), /title/i)
  assert.match(formProblem({ ...form, end: '09:00' }), /after/)
  assert.match(formProblem({ ...form, endDate: '2026-12-29' }), /after/)
  assert.match(formProblem({ ...form, date: '' }), /day/)
  assert.match(formProblem({ ...form, date: '0202-12-30' }), /day/) // a half-typed year
  assert.match(formProblem({ ...form, start: '' }), /time/)
  assert.equal(formProblem({ ...form, allDay: true, start: '', end: '' }), null)
  assert.match(formProblem({ ...form, allDay: true, endDate: '2026-12-29' }), /last day/)
  assert.equal(formProblem({ ...form, end: '00:00' }), null) // midnight at the end of the day
  assert.match(formProblem({ ...form, repeat: 'weekly', until: '2026-12-29' }), /stop/i)
  assert.equal(formProblem({ ...form, repeat: 'weekly', until: '2026-12-30' }), null)
  assert.match(formProblem({ ...form, repeat: 'weekdays', date: '2027-01-02', endDate: '2027-01-02' }), /Monday to Friday/)
})

test('a new event becomes what Google expects', () => {
  const form = { ...newForm({ day: on(2026, 12, 30), minutes: 1380, now: on(2026, 12, 1), personId: 'sam' }), title: ' Swim ', location: ' Pool ' }
  assert.deepEqual(changedEvent(form, null, ZONE, members), {
    summary: 'Swim - Sam', location: 'Pool', extendedProperties: { private: { hearthosPerson: 'sam' } },
    start: { dateTime: '2026-12-31T04:00:00.000Z', timeZone: ZONE }, end: { dateTime: '2026-12-31T05:00:00.000Z', timeZone: ZONE },
  })
  const holiday = changedEvent({ ...form, personId: null, allDay: true, endDate: '2027-01-01', repeat: 'yearly' }, null, ZONE, members)
  assert.deepEqual([holiday.start, holiday.end], [{ date: '2026-12-30' }, { date: '2027-01-02' }])
  assert.deepEqual(holiday.recurrence, ['RRULE:FREQ=YEARLY'])
  assert.equal(holiday.extendedProperties.private.hearthosPerson, 'family')
})

test('only what changed is sent, so nothing else is overwritten', () => {
  assert.deepEqual(edit(google(), {}), {})
  assert.deepEqual(edit(google(), { location: 'Main St' }), { location: 'Main St' })
  assert.deepEqual(edit(google({ location: 'Main St' }), { location: '' }), { location: '' })
  assert.deepEqual(edit(google(), { title: 'Checkup' }), { summary: 'Checkup - Sam', extendedProperties: { private: { hearthosPerson: 'sam' } } })
  // Changing the person changes the name after the dash, which is all Google Calendar shows
  assert.deepEqual(edit(google(), { personId: 'leo' }), { summary: 'Dentist - Leo', extendedProperties: { private: { hearthosPerson: 'leo' } } })
  assert.deepEqual(edit(google(), { personId: null }), { summary: 'Dentist', extendedProperties: { private: { hearthosPerson: 'family' } } })
  assert.equal(edit(google(), { title: 'Checkup - sam' }).summary, 'Checkup - Sam')
  assert.deepEqual(edit(google({ summary: 'Lunch with Sam' }), { title: 'Brunch with Sam' }), { summary: 'Brunch with Sam' })
  assert.deepEqual(edit(google({ summary: 'Lunch', extendedProperties: { private: { other: '1' } } }), { personId: 'leo' }), { summary: 'Lunch - Leo', extendedProperties: { private: { other: '1', hearthosPerson: 'leo' } } })
  assert.equal(edit(google(), { title: 'Untitled Event' }).summary, 'Untitled Event - Sam')
  assert.deepEqual(edit(google({ summary: undefined }), { location: 'x' }), { location: 'x' })
})

test('switching between all-day and timed clears the other kind', () => {
  assert.deepEqual(edit(google(), { allDay: true }), { start: { date: '2026-12-30', dateTime: null, timeZone: null }, end: { date: '2026-12-31', dateTime: null, timeZone: null } })
  const allDay = google({ start: { date: '2026-12-30' }, end: { date: '2027-01-01' } })
  assert.deepEqual(edit(allDay, { allDay: false }), {
    start: { date: null, dateTime: '2026-12-30T14:00:00.000Z', timeZone: ZONE }, end: { date: null, dateTime: '2026-12-31T15:00:00.000Z', timeZone: ZONE },
  })
  const form = formFromEvent(toEvent(allDay, members))
  assert.deepEqual([form.date, form.endDate], ['2026-12-30', '2026-12-31']) // the last day, as people say it
})

const rule = (recurrence, start = '2026-12-02T15:30:00-05:00') => {
  const master = google({ start: { dateTime: start }, end: { dateTime: new Date(+new Date(start) + 45 * 6e4).toISOString() }, recurrence })
  return formFromEvent(event({ recurringEventId: 'm' }), toEvent(master, members)) // 2 and 30 December 2026 are Wednesdays
}

test('common repeats are understood, and anything else is left alone', () => {
  const repeat = (text, start) => rule([text], start).repeat
  assert.equal(repeat('RRULE:FREQ=DAILY'), 'daily')
  assert.equal(repeat('RRULE:FREQ=WEEKLY;BYDAY=WE'), 'weekly')
  assert.equal(repeat('RRULE:FREQ=WEEKLY;WKST=SU;INTERVAL=2;BYDAY=WE'), 'biweekly')
  assert.equal(repeat('RRULE:FREQ=WEEKLY;BYDAY=FR,MO,TU,WE,TH'), 'weekdays')
  assert.equal(repeat('RRULE:FREQ=MONTHLY;BYMONTHDAY=2'), 'monthly')
  assert.equal(repeat('RRULE:FREQ=YEARLY'), 'yearly')
  for (const other of ['RRULE:FREQ=WEEKLY;BYDAY=MO,WE', 'RRULE:FREQ=WEEKLY;BYDAY=TH', 'RRULE:FREQ=MONTHLY;BYDAY=1WE', 'RRULE:FREQ=DAILY;COUNT=5', 'RRULE:FREQ=DAILY;INTERVAL=3', 'RRULE:FREQ=HOURLY', 'EXDATE:20261209', '']) {
    assert.equal(repeat(other), 'custom', other)
  }
  assert.equal(rule(['RRULE:FREQ=DAILY', 'EXDATE:20261209']).repeat, 'custom')
  assert.equal(rule(undefined).repeat, 'custom') // a series with no rule we can read
  assert.equal(formFromEvent(event()).repeat, 'never')
})

test('the last day of a repeat is a date at home, whichever way Google writes it', () => {
  assert.equal(rule(['RRULE:FREQ=WEEKLY;UNTIL=20270201T045959Z']).until, '2027-01-31')
  assert.equal(rule(['RRULE:FREQ=WEEKLY;UNTIL=20270131']).until, '2027-01-31')
  assert.equal(rule(['RRULE:FREQ=WEEKLY;UNTIL=soon']).repeat, 'custom')
})

test('changing every one moves the whole series by the same amount', () => {
  const before = rule(['RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20270201T045959Z'])
  assert.deepEqual([before.date, before.start], ['2026-12-30', '15:30']) // the one that was tapped
  const change = (more) => changedEvent({ ...before, ...more }, before, ZONE, members)
  assert.deepEqual(change({}), {})
  assert.deepEqual(change({ location: 'Pool' }), { location: 'Pool' })
  const moved = change({ date: '2026-12-31', endDate: '2026-12-31', start: '16:00', end: '17:00' })
  assert.equal(moved.start.dateTime, '2026-12-03T21:00:00.000Z')
  assert.equal(moved.end.dateTime, '2026-12-03T22:00:00.000Z')
  assert.deepEqual(moved.recurrence, ['RRULE:FREQ=WEEKLY;UNTIL=20270201T045959Z'])
  assert.deepEqual(change({ until: '' }).recurrence, ['RRULE:FREQ=WEEKLY'])
  assert.deepEqual(change({ until: '2026-12-31' }).recurrence, ['RRULE:FREQ=WEEKLY;UNTIL=20270101T045959Z'])
  // All-day repeats need a plain date
  assert.deepEqual(change({ allDay: true }).recurrence, ['RRULE:FREQ=WEEKLY;UNTIL=20270131'])
})

test('a series keeps its clock time across a clock change', () => {
  const before = rule(['RRULE:FREQ=WEEKLY;BYDAY=WE'], '2026-07-01T15:30:00-04:00')
  const later = changedEvent({ ...before, start: '16:30', end: '17:15' }, before, ZONE, members)
  assert.equal(later.start.dateTime, '2026-07-01T20:30:00.000Z') // 4:30 PM in summer
})

test('dragging keeps the length and can cross midnight or a clock change', () => {
  const show = ({ start, end }) => [dateKey(start), start.getHours() * 60 + start.getMinutes(), (end - start) / 6e4]
  assert.deepEqual(show(moveEvent(event(), 1, 45)), ['2026-12-31', 975, 45])
  assert.deepEqual(show(moveEvent(event(), -1, -930)), ['2026-12-29', 0, 45])
  assert.deepEqual(show(moveEvent(event(), 0, 540)), ['2026-12-31', 30, 45])
  const party = { ...event(), start: on(2027, 3, 13, 9), end: on(2027, 3, 13, 10) }
  assert.deepEqual(show(moveEvent(party, 1, 0)), ['2027-03-14', 540, 60])
  assert.deepEqual(moveRequest(moveEvent(event(), 1, 0), ZONE), { start: { dateTime: '2026-12-31T20:30:00.000Z', timeZone: ZONE }, end: { dateTime: '2026-12-31T21:15:00.000Z', timeZone: ZONE } })
  assert.match(describeWhen(moveEvent(event(), 1, 0)), /Dec 31/)
})

test('a dragged event lands on a quarter hour and stays within its day', () => {
  assert.deepEqual([snapMinutes(540, 5), snapMinutes(540, 10), snapMinutes(547, 10), snapMinutes(30, -300), snapMinutes(1380, 500)], [0, 15, 8, -30, 45])
})

test('a series given a new repeat still falls on the day that was tapped', () => {
  const daily = google({ start: { dateTime: '2026-12-07T15:30:00-05:00' }, end: { dateTime: '2026-12-07T16:15:00-05:00' }, recurrence: ['RRULE:FREQ=DAILY'] }) // a Monday
  const before = formFromEvent(event({ recurringEventId: 'm' }), toEvent(daily, members)) // Wednesday 30 December
  const day = (more) => changedEvent({ ...before, ...more }, before, ZONE, members).start?.dateTime.slice(0, 10)
  assert.equal(day({ repeat: 'weekly' }), '2026-12-09')
  assert.equal(day({ repeat: 'biweekly' }), '2026-12-16')
  assert.equal(day({ repeat: 'weekdays' }), '2026-12-09')
  assert.equal(day({ repeat: 'monthly' }), '2026-12-30')
  assert.equal(day({ until: '2027-02-01' }), undefined) // the day didn't change
  assert.equal(day({ start: '16:00', end: '17:00' }), '2026-12-07')
  assert.equal(day({ repeat: 'weekly', date: '2026-12-31', endDate: '2026-12-31' }), '2026-12-10')
  // The new rule starts on the 9th, so it can't stop on the 8th
  assert.match(formProblem({ ...before, repeat: 'weekly', until: '2026-12-08' }, before), /stop/)
  assert.equal(formProblem({ ...before, until: '2026-12-08' }, before), null)
  // The 31st comes only in some months
  const old = google({ start: { dateTime: '2026-08-02T10:00:00-04:00' }, end: { dateTime: '2026-08-02T11:00:00-04:00' }, recurrence: ['RRULE:FREQ=DAILY'] })
  const last = formFromEvent(toEvent(google({ recurringEventId: 'm', start: { dateTime: '2026-12-31T10:00:00-05:00' }, end: { dateTime: '2026-12-31T11:00:00-05:00' } }), members), toEvent(old, members))
  assert.equal(changedEvent({ ...last, repeat: 'monthly' }, last, ZONE, members).start.dateTime.slice(0, 10), '2026-08-31')
})

test('typing a year digit by digit leaves the last day right', () => {
  for (const allDay of [true, false]) {
    let form = { ...newForm({ day: on(2026, 12, 30), now: on(2026, 12, 1) }), allDay, endDate: '2027-01-01' }
    for (const year of ['0002', '0020', '0202', '2028']) form = withChange(form, { date: `${year}-12-30` })
    assert.equal(form.endDate, '2029-01-01', `all day: ${allDay}`)
  }
})

test('the work or school switch follows the title until someone touches it', () => {
  const blank = newForm({ day: new Date(2026, 11, 30), now: new Date(2026, 11, 1) })
  const kind = (form, before) => changedEvent(form, before, 'UTC').extendedProperties?.private.hearthosKind
  assert.equal(blank.routine, null)
  assert.equal(kind({ ...blank, title: 'Work' }), undefined)
  assert.equal(kind({ ...blank, title: 'Team call', routine: true }), 'routine')
  assert.equal(kind({ ...blank, title: 'Work', routine: false }), 'plan')

  const event = toEvent({ id: '1', summary: 'Team call', start: { dateTime: '2026-12-30T15:00:00Z' }, end: { dateTime: '2026-12-30T16:00:00Z' }, extendedProperties: { private: { other: 'kept', hearthosPerson: 'family' } } }, [])
  const before = formFromEvent(event)
  assert.deepEqual(changedEvent(before, before, 'UTC'), {})
  assert.deepEqual(changedEvent({ ...before, routine: true }, before, 'UTC'), { extendedProperties: { private: { other: 'kept', hearthosPerson: 'family', hearthosKind: 'routine' } } })
})

test('adding from the all-day row starts and ends on that day, even late at night', () => {
  const day = new Date(2026, 11, 30)
  const form = newForm({ day, now: new Date(2026, 11, 30, 23, 40), allDay: true })
  assert.deepEqual([form.allDay, form.date, form.endDate], [true, '2026-12-30', '2026-12-30'])
})
