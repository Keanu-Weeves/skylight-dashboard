import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { deleteEvent, fetchEvent, fetchGridEvents, loadProblem, saveEvent, saveProblem } from '../src/services/calendarService.js'

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })
const server = (...answers) => {
  const calls = []
  globalThis.fetch = async (url, { method, body }) => {
    calls.push([method, body && JSON.parse(body)])
    const [status, answer] = answers.shift()
    return Response.json(answer ?? { event: { id: 'x' } }, { status })
  }
  return calls
}

test('trying again after a lost answer updates the event instead of adding a second one', async () => {
  const calls = server([409, { error: 'exists' }], [200])
  await saveEvent({ calendar: 'c', createId: 'abc', body: { summary: 'Swim' } })
  assert.deepEqual(calls, [['POST', { calendar: 'c', body: { id: 'abc', summary: 'Swim' } }], ['PATCH', { calendar: 'c', event: 'abc', body: { summary: 'Swim' } }]])
})

test('guests are only emailed when asked', async () => {
  const calls = server([200], [200], [200, { event: null }])
  await saveEvent({ calendar: 'c', id: 'a', body: {}, notify: true })
  await saveEvent({ calendar: 'c', id: 'a', body: {}, notify: false })
  await deleteEvent({ calendar: 'c', id: 'a', notify: true })
  assert.deepEqual(calls.map(([, sent]) => sent.notify), [true, false, true])
})

test('deleting something already gone is fine, and other failures are not hidden', async () => {
  server([410, { error: 'gone' }], [403, { error: 'not_allowed' }])
  await deleteEvent({ calendar: 'c', id: 'a' })
  await assert.rejects(deleteEvent({ calendar: 'c', id: 'a' }), { code: 'not_allowed' })
  assert.match(saveProblem({ code: 'gone' }), /isn't there/)
  assert.match(saveProblem(new TypeError('offline')), /connection/)
})

test('saving an event Google has marked as deleted is not reported as saved', async () => {
  server([200, { event: { id: 'a', status: 'cancelled' } }], [200, { event: { id: 'a', status: 'cancelled' } }])
  await assert.rejects(saveEvent({ calendar: 'c', id: 'a', body: {} }), { code: 'gone' })
  await assert.rejects(fetchEvent({ calendar: 'c', id: 'a' }), { code: 'gone' })
})

test('an answer that is not from the server functions counts as a failure', async () => {
  globalThis.fetch = async () => new Response('<!doctype html>', { status: 200 })
  await assert.rejects(fetchGridEvents(new Date(0), new Date(1), []))
})

test('calendars that could not load are named', () => {
  assert.equal(loadProblem([]), null)
  assert.match(loadProblem([{ name: 'Soccer' }, { name: 'Soccer' }]), /load Soccer right/)
  assert.match(loadProblem([{ name: 'A' }, { name: 'B' }, { name: 'C' }]), /3 calendars/)
})
