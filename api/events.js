// Reads and changes the events of the calendars a family shares.
import { isEventChange, isEventId, isShown, shareEvent } from '../src/lib/sharedEvents.js'
import { Refusal, accountApi, answer, connectedAccounts, database, disguise, isUuid, readBody, reply } from './_google.js'

const DAY = 24 * 60 * 60 * 1000
const LONGEST = 400 * DAY
const pathOf = (calendar, id) => `calendars/${encodeURIComponent(calendar.google_calendar_id)}/events${id ? `/${encodeURIComponent(id)}` : ''}`
const share = (item, calendar) => shareEvent(item, calendar, disguise)

const readTime = (text) => {
  const time = new Date(text ?? NaN)
  if (Number.isNaN(+time)) throw new Refusal(400, 'bad_request')
  return time
}

async function loadShared(request) {
  const [accounts, calendars] = await Promise.all([connectedAccounts(request), database(request, 'shared_calendars?select=*&order=created_at,id')])
  return { accounts, calendars: calendars.filter((calendar) => accounts.some(({ id }) => id === calendar.account_id)) }
}

/** With `calendar` and `event`, that one event. Otherwise everything between `from` and `to`, or the next hundred events without `to`. */
export function GET(request) {
  return answer('events', request, async () => {
    const params = new URL(request.url).searchParams
    if (params.has('event')) return changeOne(request, { calendar: params.get('calendar'), event: params.get('event') }, 'GET')

    const from = readTime(params.get('from'))
    const to = params.has('to') ? readTime(params.get('to')) : null
    if (to && (to <= from || to - from > LONGEST)) throw new Refusal(400, 'bad_request')
    const { accounts, calendars } = await loadShared(request)
    const problems = []
    const lists = await Promise.all(calendars.map(async (calendar) => {
      const account = accounts.find(({ id }) => id === calendar.account_id)
      try {
        const { items = [] } = await accountApi(account, pathOf(calendar), {
          // Google sends only 250 events unless asked for more, and 2500 is its limit
          params: { singleEvents: 'true', orderBy: 'startTime', timeMin: from.toISOString(), ...(to ? { timeMax: to.toISOString(), maxResults: 2500 } : { maxResults: 100 }) },
        })
        return items.filter((item) => isShown(item, calendar)).map((item) => share(item, calendar))
      } catch (error) {
        // Google also answers 403 when it's asked too often, so that one is worth trying again
        const why = error.code === 'reconnect' || error.google === 401 ? 'reconnect' : [404, 410].includes(error.google) ? 'gone' : 'try_again'
        problems.push({ calendar: calendar.id, account: account.id, email: account.email, name: calendar.name, why })
        console.error('events:', error.message)
        return []
      }
    }))
    return reply(200, {
      events: lists.flat(),
      calendars: calendars.map(({ id, name, person_id, detail, writable, routine, default_since }) => ({ id, name, person_id, detail, writable, routine, default_since })),
      problems,
    })
  })
}

// Google's reasons, for the app to put into words
const REASONS = { 401: [409, 'reconnect'], 403: [403, 'not_allowed'], 404: [404, 'gone'], 409: [409, 'exists'], 410: [410, 'gone'], 400: [400, 'bad_request'] }

async function changeOne(request, { calendar: calendarId, event, body, notify }, method) {
  if (!isUuid(calendarId) || (method === 'POST' ? event !== undefined : !isEventId(event))) throw new Refusal(400, 'bad_request')
  if (['POST', 'PATCH'].includes(method) && !isEventChange(body)) throw new Refusal(400, 'bad_request')
  const { accounts, calendars } = await loadShared(request)
  const calendar = calendars.find(({ id }) => id === calendarId)
  if (!calendar) throw new Refusal(404, 'gone')
  if (calendar.detail !== 'full' || (method !== 'GET' && !calendar.writable)) throw new Refusal(403, 'not_allowed')
  const account = accounts.find(({ id }) => id === calendar.account_id)
  try {
    const item = await accountApi(account, pathOf(calendar, event), { method, body, params: notify === true ? { sendUpdates: 'all' } : {} })
    return reply(200, { event: item && share(item, calendar) })
  } catch (error) {
    if (REASONS[error.google]) throw new Refusal(...REASONS[error.google])
    throw error
  }
}

const change = (method) => (request) => answer('events', request, async () => changeOne(request, await readBody(request), method))

/** Each takes { calendar, event, body, notify }, without `event` for a new one and without `body` to delete. */
export const POST = change('POST')
export const PATCH = change('PATCH')
export const DELETE = change('DELETE')
