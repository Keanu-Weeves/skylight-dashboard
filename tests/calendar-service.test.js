import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { deleteEvent, fetchEvent, saveEvent, saveProblem } from '../src/services/calendarService.js'

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })
const google = (...answers) => {
  const calls = []
  globalThis.fetch = async (url, { method, body }) => {
    calls.push([method, url.split('/events')[1], body && JSON.parse(body)])
    const status = answers.shift()
    return { ok: status < 300, status, json: async () => ({ id: 'x' }) }
  }
  return calls
}

test('trying again after a lost answer updates the event instead of adding a second one', async () => {
  const calls = google(409, 200)
  await saveEvent('t', { createId: 'abc', body: { summary: 'Swim' } })
  assert.deepEqual(calls, [['POST', '', { id: 'abc', summary: 'Swim' }], ['PATCH', '/abc', { summary: 'Swim' }]])
})

test('guests are only emailed when asked', async () => {
  const calls = google(200, 200, 204)
  await saveEvent('t', { id: 'a b', body: {}, notify: true })
  await saveEvent('t', { id: 'a', body: {}, notify: false })
  await deleteEvent('t', { id: 'a', notify: true })
  assert.deepEqual(calls.map((c) => c[1]), ['/a%20b?sendUpdates=all', '/a', '/a?sendUpdates=all'])
})

test('deleting something already gone is fine, and other failures are not hidden', async () => {
  google(410, 404, 403)
  await deleteEvent('t', { id: 'a' })
  await deleteEvent('t', { id: 'a' })
  await assert.rejects(deleteEvent('t', { id: 'a' }), { status: 403 })
  assert.match(saveProblem({ status: 410 }), /already deleted/)
  assert.match(saveProblem(new TypeError('offline')), /connection/)
})

test('saving an event Google has marked as deleted is not reported as saved', async () => {
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ id: 'a', status: 'cancelled' }) })
  await assert.rejects(saveEvent('t', { id: 'a', body: {} }), { status: 410 })
  await assert.rejects(fetchEvent('t', 'a'), { status: 410 })
})
