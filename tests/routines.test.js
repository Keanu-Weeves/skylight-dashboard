import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isDone, safeTimeZone } from '../src/lib/routines.js'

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
