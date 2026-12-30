// Checks that the live app loads and that its server, Supabase and settings all answer. Run hourly by GitHub.
const SITE = process.argv[2] ?? 'https://hearthos.vercel.app'
const pause = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000))

async function get(path, options) {
  const res = await fetch(new URL(path, SITE), { ...options, signal: AbortSignal.timeout(20 * 1000) })
  return { status: res.status, text: await res.text() }
}

const checks = {
  'the page and its code load': async () => {
    const page = await get('/')
    const code = page.text.match(/src="(\/assets\/[^"]+\.js)"/)?.[1]
    if (page.status !== 200 || !code) return `the page answered ${page.status}${code ? '' : ' without its code'}`
    const script = await get(code)
    return script.status === 200 && script.text.length > 1000 ? null : `the code answered ${script.status}`
  },
  // A made-up sign-in should be turned away, which takes a working server, its settings and Supabase
  'calendar access can be renewed': () => refusesStranger('/api/google-token'),
  'calendars can be loaded': () => refusesStranger('/api/events'),
  'crash reports are accepted': () => refusesStranger('/api/report-error'),
}

async function refusesStranger(path) {
  const { status, text } = await get(path, { method: 'POST', headers: { Authorization: 'Bearer live-check' } })
  if (text.includes('not_configured')) return 'a Google, Supabase or CALENDAR_KEY setting is missing or wrong in Vercel'
  return status === 401 ? null : `expected 401 and got ${status}`
}

const results = await Promise.all(Object.entries(checks).map(async ([name, check]) => {
  let problem
  for (let attempt = 1; attempt <= 3; attempt += 1) { // one hiccup isn't an outage
    problem = await check().catch((error) => error.message)
    if (!problem) break
    if (attempt < 3) await pause(15)
  }
  console.log(problem ? `✗ ${name}: ${problem}` : `✓ ${name}`)
  return problem
}))
if (results.some(Boolean)) process.exitCode = 1
