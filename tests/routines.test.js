import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boardTasks, isDone, safeTimeZone, taskFromForm, taskProblem, taskState, tasksLeft } from '../src/lib/routines.js'

const NY = 'America/New_York'
const task = (frequency, completed_at, is_completed = true) => ({ frequency, completed_at, is_completed })
const done = (t, now, zone = NY) => isDone(t, new Date(now), zone)

test('a daily task resets at midnight at home, not at midnight UTC', () => {
  const t = task('daily', '2026-12-29T23:00:00Z') // 6 PM on the 29th in New York
  assert.equal(done(t, '2026-12-30T04:59:00Z'), true) // 11:59 PM, already the 30th in UTC
  assert.equal(done(t, '2026-12-30T05:00:00Z'), false)
})

test('a phone in another time zone agrees with the wall display', () => {
  const t = task('daily', '2026-12-30T04:30:00Z')
  assert.equal(done(t, '2026-12-30T04:45:00Z', NY), true)
  assert.equal(done(t, '2026-12-30T05:10:00Z', NY), false)
})

test('a weekly task resets on Sunday, including across a new year', () => {
  const t = task('weekly', '2026-12-28T17:00:00Z') // Monday
  assert.equal(done(t, '2027-01-02T17:00:00Z'), true) // Saturday
  assert.equal(done(t, '2027-01-03T04:59:00Z'), true) // still Saturday night at home
  assert.equal(done(t, '2027-01-03T05:00:00Z'), false)
})

test('a weekly task survives a clock change in the middle of the week', () => {
  assert.equal(done(task('weekly', '2026-03-08T06:30:00Z'), '2026-03-14T12:00:00Z'), true)
  assert.equal(done(task('weekly', '2026-03-07T12:00:00Z'), '2026-03-08T12:00:00Z'), false)
})

test('a monthly task resets on the first, and the same month next year is not the same month', () => {
  const t = task('monthly', '2026-12-01T17:00:00Z')
  assert.equal(done(t, '2026-12-31T17:00:00Z'), true)
  assert.equal(done(t, '2027-01-01T17:00:00Z'), false)
  assert.equal(done(t, '2027-12-01T17:00:00Z'), false)
})

test('a one-off task stays done', () => {
  assert.equal(done(task('one-off', '2020-01-01T00:00:00Z'), '2026-12-29T12:00:00Z'), true)
})

test('an unchecked task is never done, even with an old time on it', () => {
  assert.equal(done(task('daily', '2026-12-29T12:00:00Z', false), '2026-12-29T13:00:00Z'), false)
  assert.equal(done(task('daily', null, null), '2026-12-29T13:00:00Z'), false)
})

test('a checked task with a missing or broken time stays checked instead of crashing', () => {
  for (const at of [null, undefined, '', 'soon']) assert.equal(done(task('daily', at), '2026-12-29T13:00:00Z'), true)
})

test('an unknown time zone falls back to this device', () => {
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone
  for (const zone of [undefined, null, '', 'Mars/Base', 5]) assert.equal(safeTimeZone(zone), here)
  assert.equal(safeTimeZone(NY), NY)
})

const WED = '2026-12-30T17:00:00Z' // a Wednesday
const at = (now) => [new Date(now), NY]
const chore = (more) => ({ id: 't', title: 'Bins', frequency: 'one-off', is_completed: false, completed_at: null, due_on: null, repeat_days: null, ...more })

test('chosen days: done lasts until the next chosen day', () => {
  const t = chore({ frequency: 'weekly', repeat_days: [2, 4], is_completed: true, completed_at: '2026-12-29T17:00:00Z', due_on: '2026-12-01' })
  assert.equal(done(t, WED), true)
  assert.equal(done(t, '2026-12-31T04:59:00Z'), true) // Wednesday night at home, already Thursday in UTC
  assert.equal(done(t, '2026-12-31T05:00:00Z'), false)
  assert.equal(done({ ...t, completed_at: '2026-12-30T17:00:00Z' }, '2026-12-31T04:59:00Z'), true) // a day late still counts
})

test('chosen days: a missed day says so, and a new schedule is never late before it starts', () => {
  const t = chore({ frequency: 'weekly', repeat_days: [2, 4], due_on: '2026-12-01' })
  assert.deepEqual(taskState(t, ...at(WED)), { done: false, later: false, late: true, label: 'Was due Tue' })
  assert.deepEqual(taskState({ ...t, due_on: '2026-12-30' }, ...at(WED)), { done: false, later: true, late: false, label: 'Tue and Thu' })
  assert.equal(taskState({ ...t, due_on: '2026-12-30' }, ...at('2026-12-31T17:00:00Z')).later, false)
})

test('odd chosen days fall back to any day of the week', () => {
  for (const repeat_days of [[], [9, -1], ['x'], 'tue', {}, null]) {
    const state = taskState(chore({ frequency: 'weekly', repeat_days }), ...at(WED))
    assert.deepEqual(state, { done: false, later: false, late: false, label: 'Every week' })
  }
})

test('schedules are named the way people say them', () => {
  const label = (repeat_days) => taskState(chore({ frequency: 'weekly', repeat_days, due_on: '2026-12-30' }), ...at(WED)).label
  assert.equal(label([5, 1, 2, 3, 4]), 'Weekdays')
  assert.equal(label([6, 0]), 'Weekends')
  assert.equal(label([3]), 'Wednesdays')
  assert.equal(label([5, 1, 3, 3]), 'Mon, Wed and Fri')
})

test('due dates: late, today, tomorrow, this week and further away', () => {
  const state = (due_on, now = WED) => taskState(chore({ due_on }), ...at(now))
  assert.deepEqual(state('2026-12-30'), { done: false, later: false, late: false, label: 'Today' })
  assert.deepEqual(state('2026-12-31'), { done: false, later: true, late: false, label: 'Tomorrow' })
  assert.equal(state('2027-01-05').label, 'Tuesday')
  assert.equal(state('2027-01-06').label, 'Jan 6')
  assert.equal(state('2028-01-06').label, 'Jan 6, 2028')
  assert.deepEqual(state('2026-12-28'), { done: false, later: false, late: true, label: 'Was due Mon' })
  assert.equal(state('2026-11-02').label, 'Was due Nov 2')
  assert.equal(state('2026-12-30', '2026-12-31T04:59:00Z').label, 'Today') // the 31st in UTC
  for (const odd of [null, '', 'soon', '2026-02-31', 5]) assert.equal(state(odd).label, '')
})

test('the board: late first, later ones last, ticking one off never moves it, and old finished ones leave', () => {
  const list = [
    chore({ id: 'later', due_on: '2027-01-04' }), chore({ id: 'any' }), chore({ id: 'daily', frequency: 'daily' }),
    chore({ id: 'late', due_on: '2026-12-20' }), chore({ id: 'gone', is_completed: true, completed_at: '2026-12-29T17:00:00Z' }),
    chore({ id: 'just', is_completed: true, completed_at: '2026-12-30T14:00:00Z' }),
  ]
  const ids = (l) => boardTasks(l, ...at(WED)).map((t) => t.id)
  assert.deepEqual(ids(list), ['late', 'daily', 'any', 'just', 'later'])
  assert.deepEqual(ids(list.map((t) => (t.id === 'late' ? { ...t, is_completed: true, completed_at: WED } : t))), ['late', 'daily', 'any', 'just', 'later'])
  assert.equal(tasksLeft(list, ...at(WED)), 3)
})

test('saving a task tidies it, and only a new schedule starts today', () => {
  const form = { title: '  Bins ', frequency: 'weekly', repeat_days: [4, 2, 2], due_on: '2026-01-01', assigned_to: 'm' }
  assert.deepEqual(taskFromForm(form, null, ...at(WED)), { title: 'Bins', frequency: 'weekly', repeat_days: [2, 4], due_on: '2026-12-30', assigned_to: 'm' })
  const before = chore({ frequency: 'weekly', repeat_days: [2, 4], due_on: '2026-12-01' })
  assert.equal(taskFromForm(form, before, ...at(WED)).due_on, '2026-12-01')
  assert.equal(taskFromForm({ ...form, repeat_days: [2] }, before, ...at(WED)).due_on, '2026-12-30')
  assert.deepEqual(taskFromForm({ ...form, repeat_days: [] }, null, ...at(WED)), { title: 'Bins', frequency: 'weekly', repeat_days: null, due_on: null, assigned_to: 'm' })
  const all = taskFromForm({ ...form, repeat_days: [0, 1, 2, 3, 4, 5, 6] }, null, ...at(WED))
  assert.deepEqual([all.frequency, all.repeat_days, all.due_on], ['daily', null, null])
  assert.equal(taskFromForm({ ...form, frequency: 'one-off' }, null, ...at(WED)).due_on, '2026-01-01')
  assert.equal(taskFromForm({ ...form, frequency: 'monthly' }, null, ...at(WED)).due_on, null)
})

test('a task needs a name, and a half-typed year is caught', () => {
  assert.match(taskProblem({ title: ' ', frequency: 'one-off', due_on: '' }), /needs/)
  assert.match(taskProblem({ title: 'x', frequency: 'one-off', due_on: '0202-12-30' }), /year/)
  assert.equal(taskProblem({ title: 'x', frequency: 'daily', due_on: '0202-12-30' }), null)
  assert.equal(taskProblem({ title: 'x', frequency: 'one-off', due_on: '' }), null)
})

test('a routine that is due again stays on the board when it becomes a one-off', () => {
  const daily = chore({ frequency: 'daily', is_completed: true, completed_at: '2026-12-29T17:00:00Z' })
  const form = { title: 'Bins', frequency: 'one-off', repeat_days: [], due_on: '2027-01-01', assigned_to: null }
  const saved = { ...daily, ...taskFromForm(form, daily, ...at(WED)) }
  assert.deepEqual([saved.is_completed, saved.completed_at], [false, null])
  assert.equal(boardTasks([saved], ...at(WED)).length, 1)
  assert.ok(!('is_completed' in taskFromForm(form, { ...daily, completed_at: WED }, ...at(WED)))) // done today, so it stays done
  assert.ok(!('is_completed' in taskFromForm({ ...form, frequency: 'weekly' }, daily, ...at(WED))))
})

test('weekly routines can start again on Monday instead', () => {
  const t = chore({ frequency: 'weekly', is_completed: true, completed_at: '2026-12-26T17:00:00Z' }) // Saturday
  const sunday = at('2026-12-27T17:00:00Z')
  const monday = at('2026-12-28T17:00:00Z')
  assert.deepEqual([isDone(t, ...sunday), isDone(t, ...sunday, 1), isDone(t, ...monday, 1)], [false, true, false])
  assert.deepEqual([tasksLeft([t], ...sunday), tasksLeft([t], ...sunday, 1)], [1, 0])
  assert.equal(taskState({ ...t, completed_at: '2026-12-28T04:59:00Z' }, ...monday, 1).done, false) // Sunday night at home
})
