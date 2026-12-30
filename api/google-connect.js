// Connects a Google account to the family. Google sends people back here with a code, which goes on to the app
// in the part of the address that browsers keep to themselves. The app then sends it back with the person's sign-in.
import { SCOPES, Refusal, addAccount, allowsCalendars, answer, exchangeCode, familyOf, readBody, reply, seal, unseal } from './_google.js'

const TEN_MINUTES = 10 * 60 * 1000
// Behind Vercel's proxy the request can look like plain http, which Google wouldn't recognize
function returnAddress(request) {
  const host = request.headers.get('x-forwarded-host') ?? new URL(request.url).host
  return `${/^localhost(:\d+)?$/.test(host) ? 'http' : 'https'}://${host}/api/google-connect`
}

/** With a code, finishes connecting. Without one, answers with the address of Google's permission screen. */
export function POST(request) {
  return answer('google-connect', request, async (userId) => {
    const { code, state, email } = await readBody(request)
    const hubId = await familyOf(request, userId)
    if (!hubId) throw new Refusal(409, 'no_family')

    if (code === undefined) {
      const query = new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        redirect_uri: returnAddress(request),
        response_type: 'code',
        scope: ['openid', 'email', ...SCOPES].join(' '),
        access_type: 'offline',
        prompt: 'consent select_account',
        ...(typeof email === 'string' && email.length < 255 && { login_hint: email }), // when reconnecting
        // Locked to this person and family, so a link made by someone else can't add their calendar here
        state: seal(String(Date.now() + TEN_MINUTES), `connect:${userId}:${hubId}`),
      })
      return reply(200, { url: `https://accounts.google.com/o/oauth2/v2/auth?${query}` })
    }

    if (typeof code !== 'string' || typeof state !== 'string') throw new Refusal(400, 'bad_request')
    if (!(Number(unseal(state, `connect:${userId}:${hubId}`)) > Date.now())) throw new Refusal(400, 'expired')
    const token = await exchangeCode(code, returnAddress(request))
    // People can untick parts of what they're asked for
    if (!allowsCalendars(token.scope)) throw new Refusal(400, 'permission')
    if (!token.refresh_token) throw new Error('Google sent no lasting access')
    return reply(200, { account: await addAccount(request, hubId, token, false) })
  })
}

/** Where Google sends people back to. */
export function GET(request) {
  const { searchParams } = new URL(request.url)
  const [code, state] = [searchParams.get('code'), searchParams.get('state')]
  const result = code && state ? new URLSearchParams({ connect: 'done', google_code: code, google_state: state }) : new URLSearchParams({ connect: 'canceled' })
  return new Response(null, { status: 302, headers: { Location: `/#${result}`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })
}
