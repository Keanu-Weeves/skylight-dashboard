import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDemoCalendar } from '../src/demo/calendar.js'
import { createDemoClient } from '../src/demo/client.js'
import { agenda, toEvent } from '../src/lib/calendarDays.js'
import { weekMenu } from '../src/lib/kitchen.js'
import { withTones } from '../src/lib/look.js'
import { boardTasks, tasksLeft } from '../src/lib/routines.js'

const EVENTS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'
const days = (now, n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n)

for (const date of ['2026-12-30T12:00', '2027-02-28T00:05', '2027-03-14T23:50', '2028-02-29T09:00']) {
  test(`the demo looks lived in on ${date}`, async () => {
    const now = new Date(date)
    const demo = createDemoClient(now)
    const get = async (table) => (await demo.from(table).select('*')).data
    const members = withTones(await get('hub_members'))
    assert.equal(new Set(members.map((m) => m.tone)).size, 4)
    const tasks = await get('tasks')
    assert.equal(boardTasks(tasks, now).length, tasks.length)
    assert.ok(tasksLeft(tasks, now) >= 4)
    const menu = weekMenu(await get('meals'), now)
    assert.ok(menu[0].meals.length === 1 && menu.filter((day) => day.meals.length).length === 5)
    const { items } = await (await createDemoCalendar(now)(`${EVENTS}?${new URLSearchParams({ timeMin: days(now, 0).toISOString(), maxResults: 100 })}`)).json()
    const events = items.map((item) => toEvent(item, members))
    assert.ok(events.every((event) => event && event.canEdit))
    const { today, tomorrow } = agenda(events, days(now, 0))
    assert.ok(today.length >= 4 && tomorrow.length >= 2)
    assert.ok(today.some((event) => event.personId === null) && today.some((event) => event.title === 'Swim class' && event.tone !== null))
  })
}

test('demo lists answer like the real ones', async () => {
  const demo = createDemoClient()
  const tasks = () => demo.from('tasks')
  const [{ id, hub_id }] = (await tasks().select('*').eq('is_completed', false).order('created_at').order('id')).data
  assert.equal((await tasks().insert([{ id, hub_id }])).error.code, '23505')
  assert.equal((await tasks().update({ title: 'x' }).in('id', ['none']).select('id')).data.length, 0)
  const history = async () => (await demo.from('task_history').select('*').eq('task_id', id).gte('completed_at', '2000').order('completed_at', { ascending: false }).limit(5)).data
  await tasks().update({ is_completed: true, completed_at: 'x' }).in('id', [id]).select('id')
  assert.equal((await history()).length, 1)
  await tasks().update({ is_completed: false }).in('id', [id])
  assert.equal((await history()).length, 0)
  assert.equal((await tasks().select('*').eq('id', id).maybeSingle()).data.completed_at, null)
  await tasks().delete().in('id', [id])
  assert.equal((await tasks().select('*').eq('id', id).maybeSingle()).data, null)
  const page = async (from, to) => (await demo.from('groceries').select('*').order('id').range(from, to)).data.length
  assert.deepEqual([await page(0, 3), await page(4, 999), await page(7, 999)], [4, 3, 0])
  const { data } = await demo.from('meals').select('*').or('planned_on.is.null,planned_on.gte.2999-01-01')
  assert.equal(data.length, 0)
  const answer = (await tasks().select('*')).data
  answer[0].title = 'changed on screen only'
  assert.notEqual((await tasks().select('*')).data[0].title, answer[0].title)
})

test('demo settings add, rename and remove people', async () => {
  const demo = createDemoClient()
  const get = async () => (await demo.from('hub_members').select('*')).data
  const [maya, leo, ...rest] = await get()
  const p_members = [{ ...maya, name: 'May' }, ...rest, { id: 'new', name: 'Sam', color: '#ac5346', avatar: 'x', is_new: true }]
  await demo.rpc('save_hub', { p_family_name: ' Diaz ', p_weather_location: '', p_week_starts_on: 1, p_members, p_removed_ids: [leo.id] })
  assert.deepEqual((await get()).map((m) => m.name), ['May', 'Ava', 'Theo', 'Sam'])
  const { data: hub } = await demo.from('hubs').select('*').eq('owner_id', 'demo').maybeSingle()
  assert.deepEqual([hub.family_name, hub.week_starts_on], ['Diaz', 1])
  assert.ok((await demo.from('tasks').select('*').eq('assigned_to', leo.id)).data.length === 0)
})

test('the demo calendar adds, moves, repeats and deletes', async () => {
  const now = new Date('2026-12-30T12:00')
  const send = createDemoCalendar(now)
  const call = async (method, id, body, query = '') => {
    const response = await send(`${EVENTS}${id ? `/${id}` : ''}${query}`, { method, body: body && JSON.stringify(body) })
    return { status: response.status, body: response.status === 204 ? null : await response.json() }
  }
  const list = async () => (await call('GET', '', undefined, `?${new URLSearchParams({ timeMin: days(now, 0).toISOString(), timeMax: days(now, 28).toISOString(), maxResults: 2500 })}`)).body.items
  const mine = async () => (await list()).filter((e) => e.id.startsWith('new'))
  const event = { id: 'new', summary: 'Yoga', start: { date: '2026-12-31' }, end: { date: '2027-01-01' }, recurrence: ['RRULE:FREQ=WEEKLY'] }
  assert.equal((await call('POST', '', event)).status, 200)
  assert.equal((await call('POST', '', event)).status, 409)
  assert.deepEqual((await mine()).map((e) => e.start.date), ['2026-12-31', '2027-01-07', '2027-01-14', '2027-01-21'])
  const [first, second] = await mine()
  await call('PATCH', first.id, { summary: 'Yoga outside', location: null })
  assert.equal((await call('DELETE', second.id)).status, 204)
  assert.deepEqual((await mine()).map((e) => e.summary), ['Yoga outside', 'Yoga', 'Yoga'])
  assert.equal((await call('GET', 'new')).body.recurrence.length, 1)
  await call('PATCH', 'new', { recurrence: ['RRULE:FREQ=WEEKLY;UNTIL=20270114'] })
  assert.equal((await mine()).length, 2)
  await call('DELETE', 'new')
  assert.equal((await mine()).length, 0)
  assert.equal((await call('GET', 'new')).status, 404)
})
