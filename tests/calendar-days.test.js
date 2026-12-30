import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { addMonths, agenda, agendaLabel, bannerLayout, dateKey, describeWhen, eventsFor, findMember, formatTime, fromWeekStart, monthEvents, monthWeeks, nextEvent, rangeLabel, timedLayout, toEvent, upcomingLabel, weekDays } from '../src/lib/calendarDays.js'

const zone = (name) => { process.env.TZ = name }
beforeEach(() => zone('America/New_York'))

const on = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min)
const timed = (title, start, end) => ({ id: title, title, start, end, allDay: false })
const allDay = (title, start, end) => toEvent({ id: title, summary: title, start: { date: start }, end: { date: end } })
const shape = (layout) => layout.map((s) => [s.event.title, s.top, s.top + s.height, s.column, s.columns])

for (const name of ['America/New_York', 'America/Los_Angeles', 'UTC', 'Asia/Tokyo', 'Pacific/Kiritimati']) {
  test(`an all-day event stays on its own day in ${name}`, () => {
    zone(name)
    const trash = allDay('Trash', '2026-12-29', '2026-12-30')
    assert.equal(dateKey(trash.start), '2026-12-29')
    assert.deepEqual([28, 29, 30].map((d) => monthEvents([trash], on(2026, 12, d)).length), [0, 1, 0])
    assert.deepEqual(timedLayout([trash], on(2026, 12, 29)), [])
  })
}

test('an all-day event on a day whose midnight does not exist', () => {
  zone('America/Santiago') // clocks jump from 23:59 to 01:00 on 6 September 2026
  const event = allDay('Feriado', '2026-09-06', '2026-09-07')
  assert.deepEqual([5, 6, 7].map((d) => monthEvents([event], on(2026, 9, d)).length), [0, 1, 0])
  assert.equal(weekDays(on(2026, 9, 9)).length, 7)
  assert.deepEqual(weekDays(on(2026, 9, 9)).map((d) => d.getDate()), [6, 7, 8, 9, 10, 11, 12])
})

test('all-day events that overlap take separate rows, and long ones are cut to the week', () => {
  const week = weekDays(on(2026, 12, 29))
  const layout = bannerLayout([allDay('Grandma', '2026-12-30', '2027-01-05'), allDay('Trash', '2026-12-29', '2026-12-30'), allDay('School break', '2026-12-20', '2026-12-31'), allDay('Before', '2026-12-26', '2026-12-27'), allDay('After', '2027-01-03', '2027-01-04')], week)
  assert.deepEqual(layout.map((b) => [b.event.title, b.from, b.to, b.lane, b.continuesBefore, b.continuesAfter]), [
    ['School break', 0, 3, 0, true, false],
    ['Trash', 2, 2, 1, false, false],
    ['Grandma', 3, 6, 1, false, true],
  ])
})

test('a timed event of a day or more goes in the all-day row, on every day it touches', () => {
  const trip = timed('Trip', on(2026, 12, 28, 15), on(2026, 12, 30, 11))
  assert.deepEqual(timedLayout([trip], on(2026, 12, 29)), [])
  assert.deepEqual(bannerLayout([trip], weekDays(on(2026, 12, 29))).map((b) => [b.from, b.to]), [[1, 3]])
  const untilMidnight = timed('Two days', on(2026, 12, 28), on(2026, 12, 30))
  assert.deepEqual(bannerLayout([untilMidnight], weekDays(on(2026, 12, 29))).map((b) => [b.from, b.to]), [[1, 2]])
})

test('an overnight event continues into the next morning', () => {
  const flight = timed('Flight', on(2027, 1, 2, 22), on(2027, 1, 3, 4))
  assert.deepEqual(shape(timedLayout([flight], on(2027, 1, 2))), [['Flight', 1320, 1440, 0, 1]])
  assert.deepEqual(shape(timedLayout([flight], on(2027, 1, 3))), [['Flight', 0, 240, 0, 1]])
  assert.deepEqual([2, 3].map((d) => monthEvents([flight], on(2027, 1, d)).length), [1, 0])
})

test('an event ending exactly at midnight does not leak into the next day', () => {
  assert.deepEqual(timedLayout([timed('Party', on(2026, 12, 29, 20), on(2026, 12, 30))], on(2026, 12, 30)), [])
})

test('events at the same time sit side by side, and others keep the full width', () => {
  const day = on(2026, 12, 29)
  const events = [
    timed('Parent night', on(2026, 12, 29, 16, 45), on(2026, 12, 29, 17, 45)),
    timed('Swim', on(2026, 12, 29, 16), on(2026, 12, 29, 17)),
    timed('Soccer', on(2026, 12, 29, 16, 30), on(2026, 12, 29, 17, 45)),
    timed('Next', on(2026, 12, 29, 17), on(2026, 12, 29, 18)),
    timed('Later', on(2026, 12, 29, 18), on(2026, 12, 29, 19)),
  ]
  assert.deepEqual(shape(timedLayout(events, day)), [
    ['Swim', 960, 1020, 0, 3], ['Soccer', 990, 1065, 1, 3], ['Parent night', 1005, 1065, 2, 3], ['Next', 1020, 1080, 0, 3], ['Later', 1080, 1140, 0, 1],
  ])
})

test('short and zero-length events stay big enough to read, without covering their neighbor or leaving the day', () => {
  const day = on(2026, 12, 29)
  const events = [timed('Pill', on(2026, 12, 29, 9), on(2026, 12, 29, 9)), timed('Call', on(2026, 12, 29, 9, 10), on(2026, 12, 29, 10)), timed('Lights', on(2026, 12, 29, 23, 55), on(2026, 12, 29, 23, 59))]
  assert.deepEqual(shape(timedLayout(events, day)), [['Pill', 540, 570, 0, 2], ['Call', 550, 600, 1, 2], ['Lights', 1410, 1440, 0, 1]])
})

test('days with a clock change keep events at the time on the clock', () => {
  const spring = timed('Brunch', on(2026, 3, 8, 11), on(2026, 3, 8, 12))
  assert.deepEqual(shape(timedLayout([spring], on(2026, 3, 8))), [['Brunch', 660, 720, 0, 1]])
  // 1:45 AM to 1:15 AM on the clock, but half an hour long because the hour repeats
  const repeated = timed('Night shift', new Date('2026-11-01T05:45:00Z'), new Date('2026-11-01T06:15:00Z'))
  assert.deepEqual(shape(timedLayout([repeated], on(2026, 11, 1))), [['Night shift', 105, 135, 0, 1]])
  assert.equal(monthEvents([allDay('Fall back', '2026-11-01', '2026-11-02')], on(2026, 11, 2)).length, 0)
})

test('months have only the weeks they need', () => {
  assert.equal(monthWeeks(on(2026, 2, 10)).length, 4) // starts on Sunday, 28 days
  assert.equal(monthWeeks(on(2026, 12, 29)).length, 5)
  assert.equal(monthWeeks(on(2026, 8, 1)).length, 6)
  for (const m of [2, 8, 12]) {
    const weeks = monthWeeks(on(2026, m, 1))
    assert.ok(weeks.every((w) => w.length === 7))
    assert.equal(weeks.flat().filter(Boolean).length, new Date(2026, m, 0).getDate())
  }
})

test('moving a month from the 31st does not skip a month', () => {
  assert.equal(dateKey(addMonths(on(2027, 1, 31), 1)), '2027-02-28')
  assert.equal(dateKey(addMonths(on(2027, 3, 31), -1)), '2027-02-28')
  assert.equal(dateKey(addMonths(on(2026, 12, 5), 1)), '2027-01-05')
})

test('the week heading shows the days in that week', () => {
  assert.equal(rangeLabel(weekDays(on(2026, 12, 29))), 'Dec 27, 2026 – Jan 2, 2027')
  assert.equal(rangeLabel(weekDays(on(2026, 12, 9))), 'Dec 6 – 12, 2026')
  assert.equal(rangeLabel(weekDays(on(2026, 9, 30))), 'Sep 27 – Oct 3, 2026')
})

test('people are matched by their whole name', () => {
  const members = ['', '  ', null, 'Sam', 'Leo', 'Maya', 'Al (dad)', 'Zoë', '小明'].map((name, id) => ({ id, name }))
  const who = (title) => findMember(title, members)?.name
  assert.equal(who('Same-day delivery'), undefined)
  assert.equal(who('Dentist'), undefined)
  assert.equal(who(''), undefined)
  assert.equal(who(undefined), undefined)
  assert.equal(who('SAM dentist'), 'Sam')
  assert.equal(who("Sam's party"), 'Sam')
  assert.equal(who('Lunch (Leo)'), 'Leo')
  assert.equal(who('Gym - Al (dad)'), 'Al (dad)')
  assert.equal(who('Pick up Zoe\u0308'), 'Zoë')
  assert.equal(who('Swim - 小明'), '小明')
})

test('the person after the dash wins over anyone else in the title', () => {
  const members = [{ name: 'Leo' }, { name: 'Maya' }, { name: 'Ann' }, { name: 'Mary Ann' }]
  assert.equal(findMember('Pick up Leo - Maya', members).name, 'Maya')
  assert.equal(findMember('Dentist - Mary Ann', members).name, 'Mary Ann')
  assert.equal(findMember('Mary Ann dentist', members).name, 'Mary Ann')
})

test('odd items from Google do not break the calendar', () => {
  assert.equal(toEvent({ id: '1' }), null)
  assert.equal(toEvent({ id: '1', start: {}, end: {} }), null)
  assert.equal(toEvent({ id: '1', start: { dateTime: 'soon' } }), null)
  const noEnd = toEvent({ id: '1', start: { dateTime: '2026-12-29T09:00:00-05:00' } })
  assert.equal(noEnd.title, 'Untitled Event')
  assert.equal(+noEnd.end, +noEnd.start)
})

test('Home says when things happen', () => {
  const now = on(2026, 12, 29, 15)
  const label = (event) => upcomingLabel(event, now)
  assert.equal(label(timed('a', on(2026, 12, 29, 16), on(2026, 12, 29, 17))), formatTime(on(2026, 12, 29, 16)))
  assert.equal(label(timed('b', on(2026, 12, 29, 14), on(2026, 12, 29, 17))), 'Now')
  assert.equal(label(timed('c', on(2026, 12, 30, 10, 30), on(2026, 12, 30, 11))), `Tomorrow ${formatTime(on(2026, 12, 30, 10, 30))}`)
  assert.equal(label(timed('d', on(2027, 1, 1, 19), on(2027, 1, 1, 22))), `Fri ${formatTime(on(2027, 1, 1, 19))}`)
  assert.equal(label(timed('e', on(2027, 1, 5, 19), on(2027, 1, 5, 22))), `Jan 5 ${formatTime(on(2027, 1, 5, 19))}`)
  assert.equal(label(allDay('f', '2026-12-20', '2026-12-31')), 'Today')
  assert.equal(label(allDay('g', '2026-12-30', '2026-12-31')), 'Tomorrow')
})

test('details describe all-day, overnight and ordinary events', () => {
  assert.equal(describeWhen(allDay('a', '2026-12-29', '2026-12-30')), 'Tue, Dec 29, all day')
  assert.equal(describeWhen(allDay('b', '2026-12-30', '2027-01-02')), 'Wed, Dec 30 – Fri, Jan 1, all day')
  assert.equal(describeWhen(timed('c', on(2026, 12, 29, 9), on(2026, 12, 29, 10))), `Tue, Dec 29, ${formatTime(on(2026, 12, 29, 9))} – ${formatTime(on(2026, 12, 29, 10))}`)
  assert.equal(describeWhen(timed('d', on(2027, 1, 2, 22), on(2027, 1, 3, 4))), `Sat, Jan 2, ${formatTime(on(2027, 1, 2, 22))} – Sun, Jan 3, ${formatTime(on(2027, 1, 3, 4))}`)
})

test("Home's list keeps an overnight event, says when it ends, and finds what is next", () => {
  const timed = (title, start, end) => toEvent({ id: title, summary: title, start: { dateTime: `${start}:00-05:00` }, end: { dateTime: `${end}:00-05:00` } })
  const events = [
    timed('Flight', '2026-12-29T22:00', '2026-12-30T04:00'), allDay('Trash day', '2026-12-30', '2026-12-31'), allDay('Yesterday', '2026-12-29', '2026-12-30'),
    timed('School', '2026-12-30T07:45', '2026-12-30T08:15'), timed('Call', '2026-12-30T09:00', '2026-12-30T10:00'), timed('Swim', '2026-12-30T16:00', '2026-12-30T17:00'),
    timed('Midnight', '2026-12-31T00:00', '2026-12-31T01:00'), timed('Trip', '2026-12-29T09:00', '2027-01-02T15:00'),
  ]
  const now = new Date('2026-12-30T09:30:00-05:00')
  const { today, tomorrow, next, earlier } = agenda(events, now)
  assert.deepEqual(today.map((e) => e.title), ['Trip', 'Trash day', 'School', 'Call', 'Swim'])
  assert.equal(earlier, 1) // the flight, which was the first to end
  assert.equal(next.title, 'Call')
  assert.deepEqual(tomorrow.map((e) => e.title), ['Trip', 'Midnight'])
  const label = (title) => agendaLabel(events.find((e) => e.title === title), now)
  assert.deepEqual(['Trip', 'Trash day', 'Flight', 'Swim'].map(label), ['All day', 'All day', 'Until 4:00 AM', '4:00 PM'].map((t) => t.replace(' ', formatTime(now).match(/\s/)[0])))
  // What's next skips the trip, even when it's days away
  assert.equal(nextEvent(events, now).title, 'Call')
  assert.equal(nextEvent(events, new Date('2026-12-30T18:00:00-05:00')).title, 'Midnight')
  assert.equal(nextEvent([], now), undefined)
  assert.deepEqual(agenda([], now), { today: [], tomorrow: [], next: undefined, earlier: 0 })
})

test('choosing people keeps the whole family’s events, and choosing nobody shows everything', () => {
  const events = [{ personId: 'sam' }, { personId: 'leo' }, { personId: null }]
  assert.equal(eventsFor(events, []).length, 3)
  assert.deepEqual(eventsFor(events, ['sam']).map((e) => e.personId), ['sam', null])
  assert.equal(eventsFor(events, ['sam', 'leo']).length, 3)
})

test('weeks that start on Monday', () => {
  const sunday = new Date(2026, 10, 1) // November 2026 begins on a Sunday
  assert.deepEqual([dateKey(weekDays(sunday, 1)[0]), dateKey(weekDays(sunday, 1)[6])], ['2026-10-26', '2026-11-01'])
  assert.equal(dateKey(weekDays(new Date(2026, 10, 2), 1)[0]), '2026-11-02')
  assert.deepEqual([monthWeeks(sunday).length, monthWeeks(sunday, 1).length], [5, 6])
  assert.deepEqual(monthWeeks(sunday, 1)[0].map((day) => day?.getDate() ?? null), [null, null, null, null, null, null, 1])
  assert.equal(monthWeeks(sunday, 1).flat().filter(Boolean).length, 30)
  assert.deepEqual(fromWeekStart(['S', 'M', 'T'], 1), ['M', 'T', 'S'])
})
