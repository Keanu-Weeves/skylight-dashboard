// Signing in with Google also gives access to that person's calendar. PUT hands it to the family's shared calendars.
// Until there is a family, it waits in a cookie that scripts on the page can't read.
// POST is only for screens still running the version before shared calendars, which asked for access themselves.
import { addAccount, allowsCalendars, answer as answerSafely, familyOf, renew } from './_google.js'
import { signedInUser } from './_user.js'

const COOKIE = 'hearthos_google'
const YEAR = 60 * 60 * 24 * 365

const setCookie = (value, maxAge) =>
  `${COOKIE}=${encodeURIComponent(value)}; Path=/api/google-token; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`

const reply = (status, body, cookie) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...(cookie && { 'Set-Cookie': cookie }) } })

/** The refresh token saved for this user. The cookie names its owner, so another account can't use it. */
function savedToken(request, userId) {
  const pair = (request.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))
  if (!pair) return ''
  try {
    const value = decodeURIComponent(pair.slice(COOKIE.length + 1))
    return value.startsWith(`${userId}:`) ? value.slice(userId.length + 1) : ''
  } catch {
    return ''
  }
}

async function sentToken(request) {
  const body = await request.json().catch(() => null)
  return typeof body?.refresh_token === 'string' ? body.refresh_token : ''
}

/** Shares the calendar of whoever is signed in, if this browser has access to it that wasn't handed over yet. */
export async function PUT(request) {
  return answerSafely('google-token', request, async (id) => {
    const sent = await sentToken(request)
    const refreshToken = sent || savedToken(request, id)
    if (!refreshToken) return reply(200, {})
    const hubId = await familyOf(request, id)
    if (!hubId) return reply(200, { waiting: true }, sent && setCookie(`${id}:${sent}`, YEAR))
    try {
      const { access_token, scope } = await renew(refreshToken)
      // Without permission for calendars there is nothing to share. Settings can ask for it again.
      if (allowsCalendars(scope)) await addAccount(request, hubId, { access_token, refresh_token: refreshToken }, true)
    } catch (error) {
      // Unless Google ended it, keep it for the next try, as Supabase soon forgets it
      if (error.code !== 'reconnect') {
        console.error('google-token: not handed over:', error.message)
        return reply(502, { error: 'try_again' }, sent && setCookie(`${id}:${sent}`, YEAR))
      }
    }
    return reply(200, {}, setCookie('', 0))
  })
}

/** Sends back a new Google access token. The first call after signing in also brings the refresh token to save. */
export async function POST(request) {
  const { VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env
  if (!VITE_SUPABASE_URL || !VITE_SUPABASE_ANON_KEY || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    console.error('google-token: a Supabase or Google setting is missing')
    return reply(500, { error: 'not_configured' })
  }

  try {
    const id = await signedInUser(request)
    if (!id) return reply(401, { error: 'sign_in' })

    const refreshToken = (await sentToken(request)) || savedToken(request, id)
    if (!refreshToken) return reply(401, { error: 'reconnect' })

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    })
    const token = await res.json()
    // The person removed access, or the refresh token expired. Only signing in again helps.
    if (token.error === 'invalid_grant') return reply(401, { error: 'reconnect' }, setCookie('', 0))
    if (!res.ok || !token.access_token) throw new Error(`Google answered ${res.status} ${token.error ?? ''}`)

    return reply(
      200,
      { access_token: token.access_token, expires_in: token.expires_in },
      setCookie(`${id}:${refreshToken}`, YEAR),
    )
  } catch (error) {
    console.error('google-token:', error.message)
    return reply(502, { error: 'try_again' })
  }
}

/** Forgets the refresh token when someone signs out. */
export async function DELETE() {
  return new Response(null, { status: 204, headers: { 'Set-Cookie': setCookie('', 0) } })
}
