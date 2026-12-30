// The connected Google accounts, and which of their calendars the family shows.
import { Refusal, accountApi, answer, connectedAccounts, database, forgetAccess, isUuid, readBody, reply, secretOwner, unseal } from './_google.js'

const canChange = (role) => role === 'owner' || role === 'writer'

async function googleCalendars(account) {
  const { items = [] } = await accountApi(account, 'users/me/calendarList', { params: { minAccessRole: 'reader', maxResults: 250 } })
  return items.map((item) => ({ google_calendar_id: item.id, name: item.summaryOverride ?? item.summary ?? 'Calendar', writable: canChange(item.accessRole), main: item.primary === true }))
}

/** Every account with all of its calendars, and the choices made for each. */
export function GET(request) {
  return answer('calendars', request, async () => {
    const [accounts, shared] = await Promise.all([connectedAccounts(request), database(request, 'shared_calendars?select=*&order=created_at,id')])
    return reply(200, {
      accounts: await Promise.all(accounts.map(async (account) => {
        const mine = shared.filter((calendar) => calendar.account_id === account.id)
        let [found, problem] = [[], null]
        try {
          found = await googleCalendars(account)
        } catch (error) {
          problem = error.code === 'reconnect' || error.google === 401 ? 'reconnect' : 'try_again'
          console.error('calendars:', error.message)
        }
        // One that is shown but isn't in Google's list still has to be seen, or it couldn't be turned off
        const missing = mine.filter((calendar) => !found.some((f) => f.google_calendar_id === calendar.google_calendar_id))
        return {
          id: account.id, email: account.email, problem,
          calendars: [...found, ...missing.map((calendar) => ({ ...calendar, missing: !problem }))]
            .map(({ google_calendar_id, name, writable, main = false, missing: gone = false }) => {
              const chosen = mine.find((calendar) => calendar.google_calendar_id === google_calendar_id)
              return { google_calendar_id, name, writable, main, missing: gone, detail: chosen?.detail ?? 'off', person_id: chosen?.person_id ?? null, routine: chosen?.routine ?? false, default_since: chosen?.default_since ?? null }
            }),
        }
      })),
    })
  })
}

/** Changes how one calendar is shown: { account, calendar, detail: 'full' | 'busy' | 'off', person, routine, isDefault }. */
export function PUT(request) {
  return answer('calendars', request, async () => {
    const { account: accountId, calendar, detail, person = null, routine = false, isDefault = false } = await readBody(request)
    if (!isUuid(accountId) || typeof calendar !== 'string' || !calendar || !['full', 'busy', 'off'].includes(detail) || !(person === null || isUuid(person)) || typeof routine !== 'boolean' || typeof isDefault !== 'boolean') {
      throw new Refusal(400, 'bad_request')
    }
    const row = `account_id=eq.${accountId}&google_calendar_id=eq.${encodeURIComponent(calendar)}`
    if (detail === 'off') {
      await database(request, `shared_calendars?${row}`, { method: 'DELETE' })
      return reply(200, {})
    }
    const account = (await connectedAccounts(request)).find(({ id }) => id === accountId)
    if (!account) throw new Refusal(404, 'not_found')
    const found = (await googleCalendars(account)).find(({ google_calendar_id: id }) => id === calendar)
    if (!found) throw new Refusal(404, 'not_found')
    await database(request, 'shared_calendars?on_conflict=account_id,google_calendar_id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: {
        hub_id: account.hub_id, account_id: account.id, google_calendar_id: calendar, name: found.name, writable: found.writable, person_id: person, routine, detail,
        ...(isDefault && { default_since: new Date().toISOString() }),
      },
    })
    return reply(200, {})
  })
}

/** Disconnects an account: { account }. HearthOS forgets it first, so a problem at Google can't keep it connected. */
export function DELETE(request) {
  return answer('calendars', request, async () => {
    const { account: accountId } = await readBody(request)
    if (!isUuid(accountId)) throw new Refusal(400, 'bad_request')
    const account = (await connectedAccounts(request)).find(({ id }) => id === accountId)
    if (!account) return reply(200, {}) // already gone, or not theirs
    const secret = await database(request, 'rpc/disconnect_google_account', { method: 'POST', body: { p_id: accountId } })
    forgetAccess(secret)
    const refreshToken = secret && unseal(secret, secretOwner(account.hub_id, account.google_id))
    if (refreshToken) {
      const res = await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: refreshToken }), signal: AbortSignal.timeout(5000) }).catch(() => null)
      if (!res?.ok) console.error('calendars: Google did not cancel the access:', res?.status ?? 'no answer')
    }
    return reply(200, {})
  })
}
