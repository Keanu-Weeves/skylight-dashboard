import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { DELETE, POST } from '../api/google-token.js'

let calls, user, google

beforeEach(() => {
  Object.assign(process.env, {
    VITE_SUPABASE_URL: 'https://db.test',
    VITE_SUPABASE_ANON_KEY: 'anon',
    GOOGLE_CLIENT_ID: 'id',
    GOOGLE_CLIENT_SECRET: 'secret',
  })
  calls = []
  user = () => Response.json({ id: 'user-1' })
  google = () => Response.json({ access_token: 'fresh', expires_in: 3599 })
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options })
    return String(url).startsWith('https://db.test') ? user() : google()
  }
  console.error = () => {}
})

const post = ({ body, cookie, auth = 'Bearer session' } = {}) =>
  POST(
    new Request('https://app.test/api/google-token', {
      method: 'POST',
      headers: { ...(auth && { authorization: auth }), ...(cookie && { cookie }) },
      body,
    }),
  )
const cookieFrom = (res) => res.headers.get('set-cookie')?.split(';')[0]
const googleCalls = () => calls.filter((c) => c.url.includes('oauth2.googleapis.com'))
const signIn = () => post({ body: JSON.stringify({ refresh_token: '1//a+b=c' }) })

test('signing in returns a token and keeps the refresh token out of reach of scripts', async () => {
  const res = await signIn()
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { access_token: 'fresh', expires_in: 3599 })
  assert.equal(res.headers.get('cache-control'), 'no-store')
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/api/google-token'])
    assert.ok(res.headers.get('set-cookie').includes(flag), flag)
})

test('renews later from the cookie alone, with the token intact', async () => {
  const cookie = cookieFrom(await signIn())
  const res = await post({ cookie: `other=1; ${cookie}` })
  assert.equal(res.status, 200)
  assert.equal(googleCalls()[1].options.body.get('refresh_token'), '1//a+b=c')
  assert.equal(googleCalls()[1].options.body.get('grant_type'), 'refresh_token')
})

test('refuses callers who are not signed in, without contacting Google', async () => {
  assert.equal((await post({ auth: '' })).status, 401)
  user = () => new Response('{}', { status: 403 })
  const res = await signIn()
  assert.equal(res.status, 401)
  assert.equal((await res.json()).error, 'sign_in')
  assert.equal(googleCalls().length, 0)
})

test("never uses a cookie left by someone else's account", async () => {
  const cookie = cookieFrom(await signIn())
  user = () => Response.json({ id: 'user-2' })
  const res = await post({ cookie })
  assert.equal((await res.json()).error, 'reconnect')
  assert.equal(googleCalls().length, 1)
})

test('treats a malformed body or cookie as nothing sent', async () => {
  for (const body of ['', '{', 'null', '[]', '"x"', '7', '{"refresh_token":5}', '{"refresh_token":{}}', '{"refresh_token":""}']) {
    const res = await post({ body })
    assert.equal(res.status, 401, body)
    assert.equal((await res.json()).error, 'reconnect', body)
  }
  for (const cookie of ['hearthos_google=%', 'hearthos_google=', 'hearthos_google=user-1', 'hearthos_google=user-1%3A'])
    assert.equal((await (await post({ cookie })).json()).error, 'reconnect', cookie)
  assert.equal(googleCalls().length, 0)
})

test('asks to reconnect and drops the cookie once Google revokes access', async () => {
  const cookie = cookieFrom(await signIn())
  google = () => Response.json({ error: 'invalid_grant' }, { status: 400 })
  const res = await post({ cookie })
  assert.equal(res.status, 401)
  assert.equal((await res.json()).error, 'reconnect')
  assert.match(res.headers.get('set-cookie'), /Max-Age=0/)
})

test('keeps the cookie when the failure is temporary or a setup mistake', async () => {
  const cookie = cookieFrom(await signIn())
  for (const bad of [
    () => new Response('oops', { status: 503 }),
    () => Response.json({ error: 'invalid_client' }, { status: 401 }),
    () => Response.json({}),
    () => { throw new TypeError('network') },
  ]) {
    google = bad
    const res = await post({ cookie })
    assert.equal(res.status, 502)
    assert.equal(res.headers.get('set-cookie'), null)
  }
  user = () => { throw new TypeError('network') }
  assert.equal((await post({ cookie })).status, 502)
  user = () => new Response('', { status: 500 })
  assert.equal((await post({ cookie })).status, 502)
})

test('says when the Google settings are missing', async () => {
  delete process.env.GOOGLE_CLIENT_SECRET
  const res = await signIn()
  assert.equal(res.status, 500)
  assert.equal((await res.json()).error, 'not_configured')
})

test('signing out clears the cookie', async () => {
  const res = await DELETE()
  assert.equal(res.status, 204)
  assert.match(res.headers.get('set-cookie'), /^hearthos_google=;.*Max-Age=0/)
})
