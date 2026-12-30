// Tries the calendar server functions against a stand-in for Supabase and Google.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { beforeEach, test } from 'node:test'
import * as calendars from '../api/calendars.js'
import * as events from '../api/events.js'
import * as connect from '../api/google-connect.js'
import * as signIn from '../api/google-token.js'
import { seal, secretOwner, unseal } from '../api/_google.js'

const SITE = 'https://app.test'
const uuid = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [HOME, THEIRS] = ['home', 'theirs']
let family, tables, calls, refused, googleSays, revoked, logged

// Rows are limited to the asker's family, as the database does
const mine = (table, user) => tables[table].filter((row) => row.hub_id === family[user])
function supabase(url, { method = 'GET', headers, body }) {
  const user = headers.Authorization.replace('Bearer ', '')
  const path = url.pathname.split('/rest/v1/')[1]
  const sent = body && JSON.parse(body)
  if (url.pathname === '/auth/v1/user') return family[user] === undefined ? new Response('{}', { status: 401 }) : Response.json({ id: user })
  if (path === 'hub_accounts') return Response.json(family[user] ? [{ hub_id: family[user] }] : [])
  if (path === 'google_accounts') return Response.json(mine(path, user).filter((a) => a.secret))
  if (path === 'shared_calendars' && method === 'GET') return Response.json(mine(path, user))
  if (path === 'rpc/disconnect_google_account') {
    const account = mine('google_accounts', user).find((a) => a.id === sent.p_id)
    const { secret } = account
    account.secret = null
    return Response.json(secret)
  }
  if (path === 'rpc/add_google_account') { tables.added.push({ user, ...sent }); return Response.json(uuid(9)) }
  tables.changes.push({ method, query: url.search, sent })
  return new Response('', { status: 201 })
}

const lists = {
  'maya@test': [{ id: 'e1', iCalUID: 'u1', summary: 'Dentist', location: 'Main St', start: { dateTime: '2027-01-04T10:00:00Z' }, end: { dateTime: '2027-01-04T11:00:00Z' }, organizer: { self: true, email: 'maya@test' }, description: 'SECRET notes', hangoutLink: 'SECRET link', attendees: [{ email: 'SECRET@test' }] }],
  'work@test': [{ id: 'w1', iCalUID: 'u2', summary: 'SECRET layoffs', location: 'SECRET room', start: { dateTime: '2027-01-04T12:00:00Z' }, end: { dateTime: '2027-01-04T13:00:00Z' }, extendedProperties: { private: { a: 'SECRET' } } }],
}
function google(url, { method = 'GET', headers, body }) {
  if (url.pathname.endsWith('/userinfo')) return Response.json({ sub: 'maya', email: 'maya@test' })
  if (url.pathname === '/revoke') { revoked.push(body.get('token')); return new Response('{}') }
  if (url.pathname === '/token') {
    if (refused.has(body.get('refresh_token') ?? body.get('code'))) return Response.json({ error: 'invalid_grant' }, { status: 400 })
    return Response.json({ access_token: `access ${body.get('refresh_token') ?? 'new'}`, refresh_token: 'refresh-new', expires_in: 3599, scope: googleSays.scope })
  }
  if (googleSays.ended?.delete(headers.Authorization)) return new Response('{}', { status: 401 })
  if (url.pathname.endsWith('/calendarList/primary')) return Response.json({ id: 'maya@test', summary: 'Maya' })
  if (url.pathname.endsWith('/calendarList')) return Response.json({ items: [{ id: 'maya@test', summary: 'Maya', accessRole: 'owner', primary: true }, { id: 'team@test', summary: 'Soccer', accessRole: 'reader' }] })
  const [, calendar, id] = url.pathname.match(/calendars\/([^/]+)\/events\/?(.*)$/).map(decodeURIComponent)
  if (googleSays.status) return new Response('{}', { status: googleSays.status })
  if (method === 'DELETE') return new Response(null, { status: 204 })
  if (method === 'GET' && !id) return Response.json({ items: lists[calendar] })
  return Response.json({ ...lists[calendar][0], ...(body && JSON.parse(body)), id: id || 'new1' })
}

const calendar = (n, account, google_calendar_id, more) => ({ id: uuid(n), hub_id: HOME, account_id: account, google_calendar_id, name: google_calendar_id, person_id: null, detail: 'full', writable: true, default_since: null, ...more })
let round = 0
beforeEach(() => {
  Object.assign(process.env, { VITE_SUPABASE_URL: 'https://db.test', VITE_SUPABASE_ANON_KEY: 'anon', GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'CLIENT-SECRET', CALENDAR_KEY: randomBytes(32).toString('base64') })
  round += 1
  family = { maya: HOME, leo: HOME, other: THEIRS, fresh: null }
  const account = (n, hub, google_id) => ({ id: uuid(n), hub_id: hub, google_id, email: `${google_id}@test`, secret: seal(`refresh-${google_id}-${round}`, secretOwner(hub, google_id)) })
  tables = {
    google_accounts: [account(1, HOME, 'maya'), account(2, THEIRS, 'sam')],
    shared_calendars: [calendar(11, uuid(1), 'maya@test'), calendar(12, uuid(1), 'work@test', { detail: 'busy' }), calendar(13, uuid(2), 'sam@test', { hub_id: THEIRS })],
    added: [], changes: [],
  }
  calls = []; refused = new Set(); revoked = []; logged = []
  googleSays = { scope: 'openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly' }
  console.error = (...text) => logged.push(text.join(' '))
  globalThis.fetch = async (address, options = {}) => {
    const url = new URL(address)
    calls.push({ url, options })
    return url.host === 'db.test' ? supabase(url, options) : google(url, options)
  }
})
const googleCalls = () => calls.filter(({ url }) => url.host !== 'db.test')

async function ask(api, method, path, { user = 'maya', body, cookie } = {}) {
  const response = await api[method](new Request(`${SITE}/api/${path}`, { method, headers: { ...(user && { authorization: `Bearer ${user}` }), ...(cookie && { cookie }) }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }))
  const text = await response.text()
  assert.doesNotMatch(text + logged.join(), /SECRET|refresh-|"access /) // whatever happens, no answer or log gives these away
  return { status: response.status, body: text ? JSON.parse(text) : null, cookie: response.headers.get('set-cookie') }
}
const JANUARY = 'events?from=2027-01-01T00:00:00Z&to=2027-02-01T00:00:00Z'
const everyRequest = [
  [events, 'GET', JANUARY], [events, 'POST', 'events', { calendar: uuid(11), body: { summary: 'x' } }], [events, 'PATCH', 'events', { calendar: uuid(11), event: 'e1', body: { summary: 'x' } }],
  [events, 'DELETE', 'events', { calendar: uuid(11), event: 'e1' }], [calendars, 'GET', 'calendars'], [calendars, 'PUT', 'calendars', { account: uuid(1), calendar: 'maya@test', detail: 'full' }],
  [calendars, 'DELETE', 'calendars', { account: uuid(1) }], [connect, 'POST', 'google-connect', {}], [signIn, 'PUT', 'google-token', { refresh_token: 'r' }],
]

test('screens get events, and nothing a calendar shared as busy holds', async () => {
  const { body } = await ask(events, 'GET', JANUARY)
  const [dentist, busy] = body.events
  assert.deepEqual([dentist.summary, dentist.location, dentist.hasGuests, dentist.uid], ['Dentist', 'Main St', true, 'u1'])
  assert.deepEqual(Object.keys(busy).sort(), ['calendar', 'end', 'hidden', 'id', 'start', 'summary'])
  assert.equal(busy.summary, 'Busy')
  assert.notEqual(busy.id, 'w1')
  assert.deepEqual(body.calendars.map((c) => c.id), [uuid(11), uuid(12)])
  assert.ok(!('google_calendar_id' in body.calendars[0]))
})

test('an event marked private in Google shows only as busy', async () => {
  lists['maya@test'][0].visibility = 'private'
  try {
    const { body } = await ask(events, 'GET', JANUARY)
    assert.ok(body.events[0].hidden && body.events[0].summary === 'Busy' && !JSON.stringify(body.events).includes('Dentist'))
  } finally { delete lists['maya@test'][0].visibility }
})

test('nobody signed out, or signed in with a bad session, gets anywhere', async () => {
  for (const user of [null, 'stranger']) for (const [api, method, path, body] of everyRequest) {
    const { status } = await ask(api, method, path, { user, body })
    assert.equal(status, 401, `${method} ${path}`)
  }
  assert.equal(googleCalls().length, 0)
})

test('another family cannot read, change, share or disconnect these', async () => {
  const other = { user: 'other' }
  tables.shared_calendars = tables.shared_calendars.filter((c) => c.hub_id === HOME)
  assert.deepEqual((await ask(events, 'GET', JANUARY, other)).body.events, [])
  assert.equal((await ask(events, 'GET', `events?calendar=${uuid(11)}&event=e1`, other)).status, 404)
  for (const [method, body] of [['POST', { body: { summary: 'x' } }], ['PATCH', { event: 'e1', body: { summary: 'x' } }], ['DELETE', { event: 'e1' }]]) {
    assert.equal((await ask(events, method, 'events', { ...other, body: { calendar: uuid(11), ...body } })).status, 404)
  }
  assert.equal((await ask(calendars, 'PUT', 'calendars', { ...other, body: { account: uuid(1), calendar: 'maya@test', detail: 'full' } })).status, 404)
  await ask(calendars, 'DELETE', 'calendars', { ...other, body: { account: uuid(1) } })
  assert.ok(tables.google_accounts[0].secret)
  assert.deepEqual([revoked, tables.changes, googleCalls().length], [[], [], 0])
})

test('saved access only opens for its own family and account, with the right key, unchanged', () => {
  const sealed = seal('refresh', secretOwner(HOME, 'maya'))
  assert.equal(unseal(sealed, secretOwner(HOME, 'maya')), 'refresh')
  assert.notEqual(seal('refresh', secretOwner(HOME, 'maya')), sealed)
  for (const owner of [secretOwner(THEIRS, 'maya'), secretOwner(HOME, 'leo')]) assert.equal(unseal(sealed, owner), null)
  for (const bad of ['', 'x', sealed.slice(0, 20), sealed.slice(0, -2), `A${sealed.slice(1) === sealed ? '' : sealed.slice(2)}`, null, undefined]) assert.equal(unseal(bad, secretOwner(HOME, 'maya')), null)
  process.env.CALENDAR_KEY = randomBytes(32).toString('base64')
  assert.equal(unseal(sealed, secretOwner(HOME, 'maya')), null)
})

test('busy and view-only calendars cannot be opened or changed, even by asking directly', async () => {
  tables.shared_calendars[0].writable = false
  assert.equal((await ask(events, 'GET', `events?calendar=${uuid(12)}&event=w1`)).status, 403)
  for (const id of [uuid(11), uuid(12)]) for (const [method, body] of [['POST', { body: { summary: 'x' } }], ['PATCH', { event: 'e1', body: { summary: 'x' } }], ['DELETE', { event: 'e1' }]]) {
    assert.equal((await ask(events, method, 'events', { body: { calendar: id, ...body } })).status, 403)
  }
  assert.equal(googleCalls().length, 0)
})

test('changes reach the right calendar, and guests are only emailed when asked', async () => {
  assert.equal((await ask(events, 'POST', 'events', { body: { calendar: uuid(11), body: { id: 'abc123', summary: 'Swim' } } })).body.event.calendar, uuid(11))
  await ask(events, 'PATCH', 'events', { body: { calendar: uuid(11), event: 'e1', body: { summary: 'Swim', start: { date: '2027-01-04', dateTime: null } }, notify: true } })
  await ask(events, 'DELETE', 'events', { body: { calendar: uuid(11), event: 'e1', notify: 'yes' } })
  const sent = googleCalls().filter(({ url }) => url.pathname.includes('/events'))
  assert.deepEqual(sent.map(({ url, options }) => [options.method, url.pathname.split('calendars/')[1] + url.search]), [
    ['POST', 'maya%40test/events'], ['PATCH', 'maya%40test/events/e1?sendUpdates=all'], ['DELETE', 'maya%40test/events/e1'],
  ])
})

test('odd or hostile requests are refused before Google hears of them', async () => {
  const change = (body, more) => ({ calendar: uuid(11), event: 'e1', body, ...more })
  const bad = ['', '{', 'null', '[]', '7', {}, change(), change(null), change([]), change({}), change({ attendees: [{ email: 'x@y' }] }), change({ visibility: 'public' }), change({ summary: 5 }), change({ summary: 'x'.repeat(2000) }),
    change({ start: 'today' }), change({ start: {} }), change({ start: { date: {} } }), change({ recurrence: 'RRULE' }), change({ recurrence: [5] }), change({ extendedProperties: { shared: {} } }), change({ extendedProperties: { private: { a: {} } } }),
    change({ __proto__: null, constructor: 'x' }), change({ summary: 'x' }, { event: '..' }), change({ summary: 'x' }, { event: 'a/b' }), change({ summary: 'x' }, { event: '' }), change({ summary: 'x' }, { event: 5 }), change({ summary: 'x' }, { calendar: 'maya@test' }), change({ summary: 'x' }, { calendar: null })]
  for (const body of bad) assert.equal((await ask(events, 'PATCH', 'events', { body })).status, 400, JSON.stringify(body))
  assert.equal((await ask(events, 'POST', 'events', { body: change({ summary: 'x' }) })).status, 400) // a new event with an id already
  for (const query of ['', '?from=', '?from=x', '?from=2027-01-01&to=x', '?from=2027-02-01&to=2027-01-01', '?from=2020-01-01&to=2027-01-01', '?event=e1', `?calendar=${uuid(11)}&event=..`]) assert.equal((await ask(events, 'GET', `events${query}`)).status, 400, query)
  for (const body of ['{', {}, { account: 'x' }, { account: uuid(1), calendar: 'a', detail: 'all' }, { account: uuid(1), calendar: 5, detail: 'off' }, { account: uuid(1), calendar: 'a', detail: 'off', person: 'x&hub_id=1' }, { account: uuid(1), calendar: 'a', detail: 'off', isDefault: 1 }]) assert.equal((await ask(calendars, 'PUT', 'calendars', { body })).status, 400, JSON.stringify(body))
  assert.equal(googleCalls().length, 0)
})

test('one calendar failing leaves the others showing, and says which and why', async () => {
  tables.google_accounts.push({ ...tables.google_accounts[0], id: uuid(3), google_id: 'leo', email: 'leo@test', secret: seal(`refresh-leo-${round}`, secretOwner(HOME, 'leo')) })
  tables.shared_calendars.push(calendar(14, uuid(3), 'work@test'))
  refused.add(`refresh-leo-${round}`)
  lists['work@test'][0].summary = 'Work'
  lists['work@test'][0].location = ''
  const kept = lists['work@test'][0].extendedProperties
  delete lists['work@test'][0].extendedProperties
  const { status, body } = await ask(events, 'GET', JANUARY)
  Object.assign(lists['work@test'][0], { summary: 'SECRET layoffs', location: 'SECRET room', extendedProperties: kept })
  assert.equal(status, 200)
  assert.equal(body.events.length, 2)
  assert.deepEqual(body.problems, [{ calendar: uuid(14), account: uuid(3), email: 'leo@test', name: 'work@test', why: 'reconnect' }])
  for (const [answered, why] of [[404, 'gone'], [403, 'try_again'], [500, 'try_again'], [429, 'try_again']]) {
    googleSays.status = answered
    assert.equal((await ask(events, 'GET', JANUARY)).body.problems[0].why, why)
  }
})

test('access that ended early is renewed once, without bothering anyone', async () => {
  await ask(events, 'GET', JANUARY)
  googleSays.ended = new Set([`Bearer access refresh-maya-${round}`])
  assert.deepEqual((await ask(events, 'GET', JANUARY)).body.problems, [])
})

test('Google’s refusals are passed on as reasons', async () => {
  for (const [answered, status, error] of [[403, 403, 'not_allowed'], [404, 404, 'gone'], [410, 410, 'gone'], [409, 409, 'exists'], [500, 502, 'try_again']]) {
    googleSays.status = answered
    const got = await ask(events, 'PATCH', 'events', { body: { calendar: uuid(11), event: 'e1', body: { summary: 'x' } } })
    assert.deepEqual([got.status, got.body.error], [status, error])
  }
})

test('the calendar list shows every choice, and keeps one that Google no longer lists', async () => {
  const [{ calendars: list, problem }] = (await ask(calendars, 'GET', 'calendars')).body.accounts
  assert.equal(problem, null)
  assert.deepEqual(list.map((c) => [c.name, c.detail, c.writable, c.missing]), [['Maya', 'full', true, false], ['Soccer', 'off', false, false], ['work@test', 'busy', true, true]])
  googleSays.ended = new Set([`Bearer access refresh-maya-${round}`])
  process.env.CALENDAR_KEY = randomBytes(32).toString('base64') // the key was lost or replaced
  const [account] = (await ask(calendars, 'GET', 'calendars')).body.accounts
  assert.deepEqual([account.problem, account.calendars.length], ['reconnect', 2])
})

test('sharing takes the name and permission from Google, not from the request', async () => {
  await ask(calendars, 'PUT', 'calendars', { body: { account: uuid(1), calendar: 'team@test', detail: 'full', person: uuid(5), isDefault: true, writable: true, name: 'x', hub_id: THEIRS } })
  const [{ sent }] = tables.changes
  assert.deepEqual([sent.hub_id, sent.name, sent.writable, sent.person_id, Boolean(sent.default_since)], [HOME, 'Soccer', false, uuid(5), true])
  assert.equal((await ask(calendars, 'PUT', 'calendars', { body: { account: uuid(1), calendar: 'boss@test', detail: 'full' } })).status, 404)
  assert.equal(tables.changes.length, 1)
})

test('disconnecting forgets the access here and cancels it at Google', async () => {
  assert.equal((await ask(calendars, 'DELETE', 'calendars', { body: { account: uuid(1) } })).status, 200)
  assert.equal(tables.google_accounts[0].secret, null)
  assert.deepEqual(revoked, [`refresh-maya-${round}`])
  assert.deepEqual((await ask(events, 'GET', JANUARY)).body, { events: [], calendars: [], problems: [] })
})

// --- Connecting ---
const begin = async (user) => new URL((await ask(connect, 'POST', 'google-connect', { user, body: {} })).body.url).searchParams
const finish = (state, more) => ask(connect, 'POST', 'google-connect', { body: { code: 'code', state, ...more?.body }, ...more })

test('connecting asks for as little as possible and saves it locked', async () => {
  const asked = await begin('maya')
  assert.equal(asked.get('redirect_uri'), `${SITE}/api/google-connect`)
  assert.deepEqual([asked.get('access_type'), asked.get('prompt')], ['offline', 'consent select_account'])
  assert.equal(asked.get('scope').split(' ').length, 4)
  assert.equal((await finish(asked.get('state'))).body.account, uuid(9))
  const [added] = tables.added
  assert.equal(unseal(added.p_secret, secretOwner(HOME, 'maya')), 'refresh-new')
  assert.equal(added.p_only_new, false)
})

test('a link started by someone else, changed or too old connects nothing', async () => {
  const state = (await begin('maya')).get('state')
  for (const user of ['other', 'leo']) assert.equal((await finish(state, { user })).body.error, 'expired')
  for (const bad of ['', 'x', `${state}x`, seal(String(Date.now() + 1e6), 'connect:other:theirs'), seal(String(Date.now() - 1), `connect:maya:${HOME}`), seal('soon', `connect:maya:${HOME}`)]) assert.equal((await finish(bad)).status, 400)
  for (const body of [{ code: 5 }, { code: '', state: 5 }, { code: null }]) assert.equal((await finish(state, { body })).status, 400)
  assert.deepEqual([tables.added, googleCalls().length], [[], 0])
})

test('unticking a permission, a used code and having no family are each explained', async () => {
  const state = (await begin('maya')).get('state')
  googleSays.scope = 'openid email https://www.googleapis.com/auth/calendar.events'
  assert.equal((await finish(state)).body.error, 'permission')
  refused.add('code')
  assert.equal((await finish(state)).body.error, 'reconnect')
  assert.equal((await ask(connect, 'POST', 'google-connect', { user: 'fresh', body: {} })).body.error, 'no_family')
  assert.deepEqual(tables.added, [])
})

test('the return address is https, however the proxy makes the request look', async () => {
  const address = async (url, headers) => {
    const response = await connect.POST(new Request(url, { method: 'POST', headers: { authorization: 'Bearer maya', ...headers }, body: '{}' }))
    return new URL((await response.json()).url).searchParams.get('redirect_uri')
  }
  assert.equal(await address('http://app.test/api/google-connect'), 'https://app.test/api/google-connect')
  assert.equal(await address('http://inside:3000/api/google-connect', { 'x-forwarded-host': 'app.test' }), 'https://app.test/api/google-connect')
  assert.equal(await address('http://localhost:3000/api/google-connect'), 'http://localhost:3000/api/google-connect')
})

test('Google sends people back to this site only, with the code out of reach of servers', () => {
  const back = (query) => connect.GET(new Request(`${SITE}/api/google-connect${query}`)).headers.get('location')
  assert.equal(back('?code=a%26b&state=s'), '/#connect=done&google_code=a%26b&google_state=s')
  for (const query of ['', '?error=access_denied', '?code=x', '?state=x', '?redirect=https://evil.test']) assert.equal(back(query), '/#connect=canceled')
})

// --- Signing in ---
test('signing in shares that calendar once there is a family, and waits until then', async () => {
  const waiting = await ask(signIn, 'PUT', 'google-token', { user: 'fresh', body: { refresh_token: 'mine' } })
  assert.equal(waiting.body.waiting, true)
  assert.match(waiting.cookie, /HttpOnly; Secure; SameSite=Strict/)
  const cookie = waiting.cookie.split(';')[0]
  assert.deepEqual((await ask(signIn, 'PUT', 'google-token', { user: 'leo', body: {}, cookie })).body, {}) // someone else's cookie
  assert.equal(tables.added.length, 0)
  family.fresh = HOME
  const { cookie: cleared } = await ask(signIn, 'PUT', 'google-token', { user: 'fresh', body: {}, cookie })
  assert.match(cleared, /Max-Age=0/)
  assert.deepEqual([tables.added.length, tables.added[0].p_only_new], [1, true])
})

test('signing in without allowing calendars shares nothing, and does not keep trying', async () => {
  googleSays.scope = 'openid email profile'
  const { status, cookie } = await ask(signIn, 'PUT', 'google-token', { body: { refresh_token: 'mine' } })
  assert.equal(status, 200)
  assert.match(cookie, /Max-Age=0/)
  assert.equal(tables.added.length, 0)
})

test('a failed handover is tried again later, and ended access is let go', async () => {
  const cookie = 'hearthos_google=maya%3Amine'
  googleSays.ended = new Set(['Bearer access mine'])
  const failed = await ask(signIn, 'PUT', 'google-token', { body: {}, cookie })
  assert.deepEqual([failed.status, failed.cookie], [502, null])
  googleSays.ended = new Set(['Bearer access fresh'])
  assert.match((await ask(signIn, 'PUT', 'google-token', { body: { refresh_token: 'fresh' } })).cookie, /maya%3Afresh; .*HttpOnly/)
  refused.add('mine')
  const ended = await ask(signIn, 'PUT', 'google-token', { body: {}, cookie })
  assert.equal(ended.status, 200)
  assert.match(ended.cookie, /Max-Age=0/)
})

test('a missing or damaged key stops everything with a clear reason', async () => {
  for (const key of [undefined, '', 'short', randomBytes(16).toString('base64')]) {
    if (key === undefined) delete process.env.CALENDAR_KEY
    else process.env.CALENDAR_KEY = key
    for (const [api, method, path, body] of everyRequest) assert.equal((await ask(api, method, path, { body })).body.error, 'not_configured')
  }
})
