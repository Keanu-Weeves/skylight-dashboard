// Which person each event belongs to, and the same event on several calendars.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayBoard, shownInHours } from '../src/lib/calendarBoard.js'
import { eventsFor, keepUnloaded, knownPeople, mergeCopies, toEvent } from '../src/lib/calendarDays.js'
import { calendarFor, changedEvent, formFromEvent, newForm } from '../src/lib/eventForm.js'
import { createDemoServer } from '../src/demo/server.js'
import { isShown } from '../src/lib/sharedEvents.js'

const members = [{ id: 'm', name: 'Maya', tone: 0 }, { id: 'l', name: 'Leo', tone: 7 }, { id: 'a', name: 'Ann', tone: 2 }, { id: 'ma', name: 'Mary Ann', tone: 3 }]
const calendars = [
  { id: 'maya', name: 'Maya', person_id: 'm', writable: true, detail: 'full', routine: false },
  { id: 'leo', name: 'Leo', person_id: 'l', writable: true, detail: 'full', routine: false },
  { id: 'work', name: 'Work', person_id: 'l', writable: true, detail: 'full', routine: true },
  { id: 'family', name: 'Family', person_id: null, writable: true, detail: 'full', routine: false },
  { id: 'team', name: 'Team', person_id: 'a', writable: false, detail: 'full', routine: false },
]
const day = new Date(2027, 0, 4)
const make = (calendar, summary, more) => toEvent({ id: 'e', uid: 'u', calendar, summary, start: { dateTime: new Date(2027, 0, 4, 10).toISOString() }, end: { dateTime: new Date(2027, 0, 4, 11).toISOString() }, ...more }, members, calendars)
const stored = (hearthosPerson) => ({ extendedProperties: { private: { hearthosPerson } } })

test('an event is for whoever it says, then whoever its calendar belongs to', () => {
  const who = (...event) => make(...event).personId
  assert.equal(who('maya', 'Dentist'), 'm')
  assert.equal(who('maya', 'Lunch with Leo'), 'm')
  assert.equal(who('maya', 'Dentist - Leo'), 'l')
  assert.equal(who('maya', 'Swim - Mary Ann'), 'ma')
  assert.equal(who('family', 'Lunch with Leo'), 'l')
  assert.equal(who('family', 'Movie night'), null)
  assert.equal(who('maya', 'Trip', stored('family')), null)
  assert.equal(who('maya', 'Trip', stored('l')), 'l')
  assert.equal(who('maya', 'Trip', stored('someone removed')), 'm')
  assert.equal(who('unknown', 'Trip'), null)
})

test('events on a view-only calendar, or shared only as busy, cannot be changed', () => {
  assert.equal(make('team', 'Practice').canEdit, false)
  assert.equal(make('maya', 'Busy', { hidden: true }).canEdit, false)
  assert.equal(make('maya', 'Dentist').canEdit, true)
})

test('the same id on two calendars is two events, and an invitation on both is one', () => {
  const [mine, theirs] = [make('maya', 'Date night', { organizer: { self: false } }), make('leo', 'Date night', { organizer: { self: true } })]
  assert.notEqual(mine.id, theirs.id)
  const [both, ...rest] = mergeCopies([mine, theirs], members)
  assert.equal(rest.length, 0)
  assert.deepEqual([both.people, both.calendarId, both.canEdit, both.tone], [['m', 'l'], 'leo', true, null])
  assert.deepEqual(['m', 'l', 'a'].map((id) => eventsFor([both], [id]).length), [1, 1, 0])
  assert.deepEqual(mergeCopies([mine, make('family', 'Date night')], members)[0].people, [])
  assert.equal(mergeCopies([mine, make('leo', 'Date night', { uid: 'other' })], members).length, 2)
  assert.equal(mergeCopies([make('maya', 'Busy', { uid: undefined }), make('leo', 'Busy', { uid: undefined })], members).length, 2)
  const next = make('leo', 'Date night', { start: { dateTime: new Date(2027, 0, 5, 10).toISOString() }, end: { dateTime: new Date(2027, 0, 5, 11).toISOString() } })
  assert.equal(mergeCopies([mine, next], members).length, 2) // another day of the same series
})

test('renaming an event on several calendars never gives it to someone else', () => {
  const invited = make('maya', 'Swim - Leo', { organizer: { self: false }, ...stored('m') })
  const rename = (...copies) => {
    const [event] = mergeCopies(copies, members)
    const before = formFromEvent(event)
    return changedEvent({ ...before, title: 'Swim lesson' }, before, 'America/New_York', members, null)
  }
  for (const other of [invited, make('family', 'Swim', { organizer: { self: false }, ...stored('family') })]) {
    const body = rename(other, make('leo', 'Swim - Leo'))
    assert.equal(body.summary, 'Swim lesson - Leo')
    assert.ok([undefined, 'l'].includes(body.extendedProperties?.private.hearthosPerson))
  }
})

test('declined invitations are left out, and so is free time wherever only "Busy" would show', () => {
  const [full, busy] = [{ detail: 'full' }, { detail: 'busy' }]
  const answered = (responseStatus) => ({ attendees: [{ responseStatus: 'declined' }, { self: true, responseStatus }] })
  assert.deepEqual(['declined', 'accepted', 'tentative', 'needsAction', undefined].map((said) => isShown(answered(said), full)), [false, true, true, true, true])
  assert.equal(isShown(answered('declined'), busy), false)
  assert.deepEqual([isShown({}, full), isShown({}, busy)], [true, true])
  const free = { transparency: 'transparent' }
  assert.deepEqual([isShown(free, full), isShown(free, busy), isShown({ ...free, visibility: 'private' }, full)], [true, false, false])
  assert.equal(isShown({ transparency: 'opaque' }, busy), true)
})

test('losing one of two people leaves the event with the other', () => {
  const [both] = mergeCopies([make('maya', 'Trip'), make('leo', 'Trip')], members)
  const left = members.filter(({ id }) => id !== 'm')
  const [kept] = knownPeople([both], left)
  assert.deepEqual([kept.people, kept.tone], [['l'], 7])
  assert.deepEqual(knownPeople([kept], [])[0].people, [])
})

test('a work calendar folds its meetings, unless one is marked as a plan', () => {
  assert.equal(make('work', 'Budget review').routine, true)
  assert.equal(make('work', 'Leaving party', { extendedProperties: { private: { hearthosKind: 'plan' } } }).routine, false)
  assert.equal(make('leo', 'Budget review').routine, false)
})

test('shared work folds for each person, and shows when either line is open', () => {
  const [both] = mergeCopies([make('work', 'Fair'), make('maya', 'Fair', { extendedProperties: { private: { hearthosKind: 'routine' } } })], members)
  const board = dayBoard([both], day, true)
  assert.deepEqual(board.routines.map(({ personId }) => personId).sort(), ['l', 'm'])
  assert.deepEqual(dayBoard([both], day, true, 'l').routines.map(({ personId }) => personId), ['l'])
  assert.equal(shownInHours([both], board, () => false).length, 0)
  assert.equal(shownInHours([both], board, (id) => id === 'm').length, 1)
})

test('a calendar that could not load keeps its last events, and a removed one does not', () => {
  const before = [make('maya', 'A'), make('leo', 'B'), make('family', 'C')]
  const kept = keepUnloaded([make('maya', 'New')], before, [{ calendar: 'leo', why: 'try_again' }, { calendar: 'family', why: 'gone' }])
  assert.deepEqual(kept.map(({ title }) => title), ['New', 'B'])
})

test('new events go to one calendar: the person’s, the family’s, or any that allows it', () => {
  const pick = (list, person) => calendarFor(list, person)?.id
  assert.equal(pick(calendars, 'm'), 'maya')
  assert.equal(pick(calendars, 'l'), 'leo')
  assert.equal(pick(calendars.map((c) => (c.id === 'work' ? { ...c, default_since: '2027' } : c)), 'l'), 'work')
  assert.equal(pick(calendars, 'a'), 'family') // hers is view only
  assert.equal(pick(calendars, null), 'family')
  assert.equal(pick(calendars.slice(0, 2), null), 'maya')
  assert.equal(pick([{ ...calendars[0], detail: 'busy' }, calendars[4]], 'm'), undefined)
  assert.equal(calendarFor([], null), null)
})

test('a name is added to the title only on someone else’s calendar', () => {
  const form = { ...newForm({ day, now: day, personId: 'm' }), title: 'Dentist' }
  assert.equal(changedEvent(form, undefined, 'UTC', members, 'm').summary, 'Dentist')
  assert.equal(changedEvent(form, undefined, 'UTC', members, null).summary, 'Dentist - Maya')
  assert.equal(changedEvent(form, undefined, 'UTC', members, 'm').extendedProperties.private.hearthosPerson, 'm')
})

test('the demo answers like the server, and keeps a busy calendar to itself', async () => {
  const send = createDemoServer(day)
  const call = async (method, path, body) => { const res = await send(`/api/${path}`, { method, body: body && JSON.stringify(body) }); return { status: res.status, body: await res.json() } }
  const range = `events?from=${day.toISOString()}&to=${new Date(2027, 0, 11).toISOString()}`
  const { events, calendars: shown } = (await call('GET', range)).body
  assert.equal(shown.length, 4)
  assert.ok(events.some((e) => e.hidden) && !JSON.stringify(events).includes('Team call'))
  const [mayas, , , work] = shown
  assert.equal((await call('POST', 'events', { calendar: work.id, body: { id: 'n', summary: 'x' } })).status, 403)
  const body = { id: 'n', summary: 'Tea', start: { date: '2027-01-05' }, end: { date: '2027-01-06' } }
  assert.equal((await call('POST', 'events', { calendar: mayas.id, body })).body.event.summary, 'Tea')
  assert.equal((await call('POST', 'events', { calendar: mayas.id, body })).body.error, 'exists')
  const [account] = (await call('GET', 'calendars')).body.accounts
  await call('PUT', 'calendars', { account: account.id, calendar: account.calendars[0].google_calendar_id, detail: 'off' })
  assert.equal((await call('GET', range)).body.calendars.length, 3)
  await call('DELETE', 'calendars', { account: account.id })
  assert.equal((await call('GET', range)).body.calendars.length, 2)
})
