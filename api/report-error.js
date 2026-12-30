// Sends a short alert when HearthOS crashes on someone's screen. ALERT_URL is a private ntfy topic.
import { signedInUser } from './_user.js'

const HOUR = 60 * 60 * 1000
const MOST = 5 // alerts an hour for each person, as far as this copy of the function remembers
const recent = new Map()

const SCREENS = ['home', 'calendar', 'tasks', 'kitchen']
const NAME = /^[A-Za-z]{1,40}$/
const PLACE = /^[\w.-]{1,80}:\d{1,9}:\d{1,9}$/

// Browsers quote whatever they choked on, which can be an event's title or someone's name.
// Quotes can hold more quotes, so everything from the first one on is left out.
function clean(message) {
  const quote = message.search(/["`“‘]|(?<!\w)'/)
  return (quote < 0 ? message : `${message.slice(0, quote)}…`).replace(/\S+:\/\/\S+|\S*@\S*|\S{25,}/g, '…').slice(0, 200)
}

function tooMany(userId) {
  const now = Date.now()
  const times = (recent.get(userId) ?? []).filter((time) => now - time < HOUR)
  if (times.length < MOST) times.push(now)
  else return true
  recent.set(userId, times)
  return false
}

export async function POST(request) {
  try {
    const userId = await signedInUser(request)
    if (!userId) return new Response(null, { status: 401 })
    if (tooMany(userId)) return new Response(null, { status: 204 })

    const body = (await request.json().catch(() => null)) ?? {}
    const matching = (value, pattern) => (typeof value === 'string' && pattern.test(value) ? value : '')
    const name = matching(body.name, NAME) || 'Error'
    const screen = SCREENS.includes(body.screen) ? ` on ${body.screen}` : ''
    const message = typeof body.message === 'string' ? clean(body.message) : ''
    const place = matching(body.at, PLACE) || 'Unknown place'
    const version = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'unknown'
    const text = `${name}${screen}: ${message || 'no message'}\n${place}, version ${version}`
    console.error('Crash report:', text)

    if (process.env.ALERT_URL) {
      const res = await fetch(process.env.ALERT_URL, {
        method: 'POST',
        headers: { Title: 'HearthOS crashed', Tags: 'warning' },
        body: text,
        signal: AbortSignal.timeout(5000),
      }).catch((error) => ({ ok: false, status: error.name })) // its message could give away the private address
      if (!res.ok) console.error('report-error: the alert was not sent:', res.status)
    }
    return new Response(null, { status: 204 })
  } catch (error) {
    console.error('report-error:', error.message)
    return new Response(null, { status: 502 })
  }
}
