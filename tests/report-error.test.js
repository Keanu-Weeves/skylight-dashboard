import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { POST } from '../api/report-error.js'

let sent, user, ntfy, person = 0
beforeEach(() => {
  Object.assign(process.env, { VITE_SUPABASE_URL: 'https://db.test', VITE_SUPABASE_ANON_KEY: 'anon', ALERT_URL: 'https://ntfy.test/secret-topic', VERCEL_GIT_COMMIT_SHA: 'abcdef1234567' })
  sent = []
  person += 1 // alerts are limited per person, so each test is someone new
  const id = `user-${person}`
  user = () => Response.json({ id })
  ntfy = () => new Response('ok')
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith('https://db.test')) return user()
    sent.push({ url: String(url), text: options.body, headers: options.headers })
    return ntfy()
  }
  console.error = () => {}
})
const report = (body, auth = 'Bearer s') => POST(new Request('https://app.test/api/report-error', { method: 'POST', headers: auth ? { authorization: auth } : {}, body: typeof body === 'string' ? body : JSON.stringify(body) }))

test('a crash becomes one short alert that says where it happened', async () => {
  const res = await report({ name: 'TypeError', message: 'x is not a function', at: 'index-Ab1.js:12:345', screen: 'calendar' })
  assert.equal(res.status, 204)
  assert.equal(sent[0].url, 'https://ntfy.test/secret-topic')
  assert.equal(sent[0].text, 'TypeError on calendar: x is not a function\nindex-Ab1.js:12:345, version abcdef1')
})

test('family details never leave in an alert', async () => {
  const messages = [
    `Unexpected token 'D', "Dentist - Sam" is not valid JSON`, `Can't read "Dinner "with" Sam" now`, "Can't parse 'Sam's party'", 'Bad value "Dentist for Sam',
    'No match for `Sam` or “Sam”', 'Refused sam@example.com', 'Lost https://x.test/cal?q=Sam', 'Token eyJSamSamSamSamSamSamSamSamSam',
  ]
  for (const message of messages) {
    user = () => Response.json({ id: message })
    await report({ name: 'SyntaxError', message, screen: 'Sam Rivera', at: 'Dentist for Sam' })
  }
  assert.equal(sent.length, messages.length)
  for (const { text } of sent) assert.doesNotMatch(text, /sam|dentist|dinner|party/i)
  assert.match(sent[1].text, /^SyntaxError: Can't read …\nUnknown place/)
})

test('malformed reports never throw', async () => {
  for (const body of ['', 'nope', 'null', '[]', '7', '{"message":{"a":1},"name":[],"at":5,"screen":null}']) assert.equal((await report(body)).status, 204, body)
  assert.ok(sent.every(({ text }) => !text.includes('object')))
})

test('only signed-in screens can send alerts', async () => {
  assert.equal((await report({}, null)).status, 401)
  user = () => new Response('', { status: 403 })
  assert.equal((await report({})).status, 401)
  user = () => new Response('', { status: 503 })
  assert.equal((await report({})).status, 502)
  assert.equal(sent.length, 0)
})

test('a crash loop sends only a few alerts', async () => {
  for (let i = 0; i < 20; i += 1) assert.equal((await report({ name: 'Error', message: `Number ${i}` })).status, 204)
  assert.equal(sent.length, 5)
})

test('without an address, or when the alert cannot be sent, the app is not bothered', async () => {
  ntfy = () => { throw new Error('down') }
  assert.equal((await report({ name: 'Error' })).status, 204)
  delete process.env.ALERT_URL
  sent = []
  assert.equal((await report({ name: 'Error' })).status, 204)
  assert.equal(sent.length, 0)
})
