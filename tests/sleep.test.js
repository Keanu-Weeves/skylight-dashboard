import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { createSleeper } from '../src/lib/sleep.js'

const MINUTE = 60 * 1000
let time, changes, sleeper
beforeEach(() => {
  time = 0
  changes = []
  sleeper = createSleeper((asleep) => changes.push(asleep), () => time)
})
const after = (minutes, sleepAfter = 5, blocked = false) => { time += minutes * MINUTE; sleeper.check(sleepAfter, blocked) }

test('sleeps after the chosen time without a touch, and only once', () => {
  after(4.99)
  assert.deepEqual(changes, [])
  after(0.01)
  after(60)
  assert.deepEqual(changes, [true])
})

test('any touch starts the wait again', () => {
  after(4)
  sleeper.touched()
  after(4)
  assert.deepEqual(changes, [])
  after(1)
  assert.deepEqual(changes, [true])
})

test('never sleeps when turned off or over an open form', () => {
  after(600, 0)
  after(600, 5, true)
  assert.deepEqual(changes, [])
})

test('the tap that wakes it does nothing else, however long it is held', () => {
  sleeper.sleep()
  assert.equal(sleeper.press(), true)
  time += 3 * MINUTE
  assert.equal(sleeper.click(), true)
  assert.deepEqual(changes, [true, false])
  // The next tap works
  assert.equal(sleeper.press(), false)
  assert.equal(sleeper.click(), false)
})

test('a waking swipe, which never becomes a click, does not block the next tap', () => {
  sleeper.sleep()
  assert.equal(sleeper.press(), true)
  assert.equal(sleeper.press(), false)
  assert.equal(sleeper.click(), false)
})

test('waking starts the wait again', () => {
  after(5)
  time += 600 * MINUTE
  sleeper.press()
  after(4)
  assert.deepEqual(changes, [true, false])
})

test('a click with no press before it, as screen readers send, also only wakes', () => {
  sleeper.sleep()
  assert.equal(sleeper.click(), true)
  assert.equal(sleeper.click(), false)
  assert.deepEqual(changes, [true, false])
})

test('the button that starts sleep does not wake it with the same tap', () => {
  assert.equal(sleeper.press(), false)
  assert.equal(sleeper.click(), false)
  sleeper.sleep()
  sleeper.sleep()
  assert.deepEqual(changes, [true])
})

test('a screen that never sleeps wakes when night hours end', () => {
  after(1, 1) // night
  after(480, 1)
  after(0, 0) // morning
  assert.deepEqual(changes, [true, false])
  // But one put to sleep by hand stays asleep
  sleeper.sleep()
  after(60, 0)
  assert.deepEqual(changes, [true, false, true])
})

test('a screen that sleeps anyway stays asleep when night hours end', () => {
  after(1, 1)
  after(480, 5)
  assert.deepEqual(changes, [true])
})
