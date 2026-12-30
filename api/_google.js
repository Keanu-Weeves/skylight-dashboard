// Google access for the server functions. It never leaves the server: screens only get events.
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'
import { signedInUser } from './_user.js'

export const SCOPES = ['https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.calendarlist.readonly']
const WIDE_SCOPE = 'https://www.googleapis.com/auth/calendar'
const CALENDAR_API = 'https://www.googleapis.com/calendar/v3'
const TIMEOUT = 15 * 1000

/** A problem to answer with, instead of a crash. */
export class Refusal extends Error {
  constructor(status, code) { super(code); Object.assign(this, { status, code }) }
}

export const reply = (status, body, headers) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } })

const key = () => Buffer.from(process.env.CALENDAR_KEY ?? '', 'base64')

/** Runs a server function for whoever is signed in, and turns every failure into an answer that gives nothing away. */
export async function answer(name, request, work) {
  try {
    const { VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env
    if (!VITE_SUPABASE_URL || !VITE_SUPABASE_ANON_KEY || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || key().length !== 32) {
      console.error(`${name}: a Supabase, Google or CALENDAR_KEY setting is missing or not valid`)
      return reply(500, { error: 'not_configured' })
    }
    const userId = await signedInUser(request)
    if (!userId) return reply(401, { error: 'sign_in' })
    return await work(userId)
  } catch (error) {
    if (error instanceof Refusal) return reply(error.status, { error: error.code })
    console.error(`${name}:`, error.message)
    return reply(502, { error: 'try_again' })
  }
}

export async function readBody(request) {
  const body = await request.json().catch(() => null)
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Refusal(400, 'bad_request')
  return body
}

export const isUuid = (value) => typeof value === 'string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)

// --- Locking ---
/** Locks text so that only this server can read it, and only for the same `owner`. */
export function seal(text, owner) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv).setAAD(Buffer.from(owner))
  return Buffer.concat([iv, cipher.update(text, 'utf8'), cipher.final(), cipher.getAuthTag()]).toString('base64url')
}

/** The text again, or null if it was changed, moved to another owner or locked with another key. */
export function unseal(sealed, owner) {
  try {
    const bytes = Buffer.from(sealed, 'base64url')
    const decipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(owner))
    decipher.setAuthTag(bytes.subarray(-16))
    return Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}

export const secretOwner = (hubId, googleId) => `google:${hubId}:${googleId}`
export const disguise = (id) => createHmac('sha256', key()).update(`event:${id}`).digest('hex').slice(0, 32)

// --- Supabase, always as the person who asked, so the database's own privacy rules decide what they reach ---
export async function database(request, path, { method = 'GET', body, prefer } = {}) {
  const { VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY } = process.env
  const res = await fetch(`${VITE_SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: VITE_SUPABASE_ANON_KEY,
      Authorization: request.headers.get('authorization'),
      ...(body && { 'Content-Type': 'application/json' }),
      ...(prefer && { Prefer: prefer }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT),
  })
  if (res.status === 401) throw new Refusal(401, 'sign_in')
  if (!res.ok) throw new Error(`the database answered ${res.status}`)
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

/** The family of whoever asked, or null before they have one. */
export async function familyOf(request, userId) {
  const [account] = await database(request, `hub_accounts?select=hub_id&user_id=eq.${encodeURIComponent(userId)}`)
  return account?.hub_id ?? null
}

/** The accounts that are connected, without the ones that were disconnected. */
export const connectedAccounts = (request) => database(request, 'google_accounts?select=id,hub_id,google_id,email,secret&secret=not.is.null&order=created_at,id')

// --- Google ---
async function google(url, options) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT) })
}

async function tokenRequest(fields) {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env
  const res = await google('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: GOOGLE_CLIENT_ID, client_secret: GOOGLE_CLIENT_SECRET, ...fields }),
  })
  const token = await res.json()
  if (token.error === 'invalid_grant') throw new Refusal(409, 'reconnect')
  if (!res.ok || !token.access_token) throw new Error(`Google answered ${res.status} ${token.error ?? ''}`)
  return token
}

export const exchangeCode = (code, redirectUri) => tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri })
export const renew = (refreshToken) => tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken })

export const allowsCalendars = (scope) => {
  const granted = String(scope ?? '').split(' ')
  return granted.includes(WIDE_SCOPE) || SCOPES.every((needed) => granted.includes(needed))
}

const fresh = new Map() // access that still works, by locked secret, for as long as this copy of the function lives

/** Access to a connected account for the next minutes. Refuses with "reconnect" once Google has ended it. */
export async function accessTo(account) {
  const known = fresh.get(account.secret)
  if (known && known.until > Date.now()) return known.token
  const refreshToken = unseal(account.secret, secretOwner(account.hub_id, account.google_id))
  if (!refreshToken) throw new Refusal(409, 'reconnect')
  const { access_token: token, expires_in: seconds } = await renew(refreshToken)
  if (fresh.size > 500) fresh.clear()
  fresh.set(account.secret, { token, until: Date.now() + ((Number(seconds) || 0) - 300) * 1000 })
  return token
}
export const forgetAccess = (secret) => fresh.delete(secret)

/** One request to Google Calendar. Answers null when there's nothing to read. */
export async function calendarApi(token, path, { method = 'GET', params = {}, body } = {}) {
  const query = new URLSearchParams(params).toString()
  const res = await google(`${CALENDAR_API}/${path}${query && `?${query}`}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  })
  if (!res.ok) throw Object.assign(new Error(`Google Calendar answered ${res.status}`), { google: res.status })
  return res.status === 204 ? null : res.json()
}

/** The same, for a connected account. Access that ended early is renewed once before giving up. */
export async function accountApi(account, path, options) {
  try {
    return await calendarApi(await accessTo(account), path, options)
  } catch (error) {
    if (error.google !== 401) throw error
    forgetAccess(account.secret)
    return calendarApi(await accessTo(account), path, options)
  }
}

/** Saves an account to the family with its main calendar. Answers with its id, or null if `onlyNew` and it had been disconnected. */
export async function addAccount(request, hubId, { access_token: token, refresh_token: refreshToken }, onlyNew) {
  const res = await google('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) throw new Error(`Google answered ${res.status} about the account`)
  const { sub, email } = await res.json()
  if (!sub) throw new Error('Google did not say which account this is')
  const main = await calendarApi(token, 'users/me/calendarList/primary')
  return database(request, 'rpc/add_google_account', {
    method: 'POST',
    body: {
      p_google_id: sub,
      p_email: email ?? '',
      p_secret: seal(refreshToken, secretOwner(hubId, sub)),
      p_calendar_id: main.id,
      p_calendar_name: main.summaryOverride ?? main.summary ?? 'Calendar',
      p_only_new: onlyNew,
    },
  })
}
