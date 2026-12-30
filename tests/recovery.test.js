import assert from 'node:assert/strict'
import { test } from 'node:test'
import { afterCrash, describeError, worthReporting } from '../src/lib/recovery.js'

const MINUTE = 60 * 1000

test('a screen that keeps crashing waits longer each time, and starts over after a quiet hour', () => {
  let past = null
  const waits = []
  for (let i = 0; i < 5; i += 1) { past = afterCrash(past, 1000); waits.push(past.wait / 1000) }
  assert.deepEqual(waits, [10, 60, 300, 900, 900])
  assert.equal(afterCrash(past, 1000 + 61 * MINUTE).wait, 10 * 1000)
  for (const odd of [undefined, 'x', {}, { count: 'a', time: 'b' }, { count: -4, time: 1000 }, { count: 2, time: 9e15 }]) assert.equal(afterCrash(odd, 1000).wait, 10 * 1000)
})

test('an error is described by its first place in our own code', () => {
  const error = new TypeError('no')
  error.stack = 'TypeError: no\n    at x (chrome-extension://abc/a.js:1:1)\n    at Qe (https://app.test/assets/index-Ab1.js:12:3456)\n    at https://app.test/assets/index-Ab1.js:9:1'
  assert.deepEqual(describeError(error, 'https://app.test'), { name: 'TypeError', message: 'no', at: 'index-Ab1.js:12:3456' })
  error.stack = 'Qe@https://app.test/assets/index-Ab1.js:7:8' // Safari and Firefox
  assert.equal(describeError(error, 'https://app.test').at, 'index-Ab1.js:7:8')
  for (const odd of [undefined, null, 'text', 5, {}, { message: 5, stack: 5 }]) assert.equal(typeof describeError(odd, 'https://app.test').message, 'string')
})

test('lost connections, browser extensions and unknown scripts are not our crashes', () => {
  const ours = { name: 'TypeError', message: 'x is undefined', at: 'index.js:1:1' }
  assert.equal(worthReporting(ours), true)
  assert.equal(worthReporting({ ...ours, at: '' }), false)
  for (const message of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) assert.equal(worthReporting({ ...ours, message }), false)
  for (const name of ['AbortError', 'TimeoutError']) assert.equal(worthReporting({ ...ours, name }), false)
})
