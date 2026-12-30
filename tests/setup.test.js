import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanFamilyName, newMember, readDraft, welcomeLine } from '../src/lib/setup.js'
import { exportFile } from '../src/lib/exportFile.js'
import { saveFailure } from '../src/lib/saveFailure.js'

test('Home adds "family" to the name, so typing it is fine too', () => {
  const names = { Rivera: 'Rivera', ' The Rivera  Family ': 'Rivera', 'The Riveras': 'Riveras', Family: 'Family', The: 'The', 'the family': 'family', "O'Brien-Smith": "O'Brien-Smith", '': '', Theodore: 'Theodore' }
  for (const [typed, clean] of Object.entries(names)) assert.equal(cleanFamilyName(typed), clean, typed)
})

test('each new person gets a free color, and everyone is welcomed by name', () => {
  const members = []
  for (const name of [' Maya ', 'Leo', 'x'.repeat(80)]) members.push(newMember(members, name))
  assert.deepEqual(members.map((m) => m.tone), [0, 7, 2])
  const crowd = []
  for (let i = 0; i < 13; i += 1) crowd.push(newMember(crowd, `P${i}`))
  assert.equal(new Set(crowd.slice(0, 12).map((m) => m.tone)).size, 12)
  assert.ok(crowd[12].tone >= 0)
  assert.deepEqual([members[0].name, members[2].name.length, new Set(members.map((m) => m.id)).size], ['Maya', 30, 3])
  assert.ok(welcomeLine([]) && welcomeLine(members.slice(0, 1)).includes('Maya') && welcomeLine(members.slice(0, 2)).includes('Leo'))
})

test('an interrupted setup carries on where it was', () => {
  const members = [newMember([], 'Maya')]
  assert.deepEqual(readDraft(JSON.stringify({ familyName: 'Rivera', members, town: 'Atlanta, GA', step: 2 })), { familyName: 'Rivera', members, town: 'Atlanta, GA', step: 2 })
})

test('a damaged setup never skips something needed or breaks', () => {
  const empty = { familyName: '', members: [], town: '', step: 0 }
  for (const odd of [null, '', '{', 'null', '[]', '5', '{"members":5,"familyName":[],"town":{},"step":"2"}', '{"step":-1}', '{"step":3}']) assert.deepEqual(readDraft(odd), empty, String(odd))
  const good = newMember([], 'Maya')
  const members = [good, good, null, 5, { ...good, id: 'x' }, { ...newMember([], 'Leo'), tone: 99 }, { ...newMember([], 'Leo'), tone: 'constructor' }, newMember([], '  ')]
  assert.deepEqual(readDraft(JSON.stringify({ familyName: 'Rivera', members, step: 9 })), { familyName: 'Rivera', members: [good], town: '', step: 3 })
  assert.equal(readDraft(JSON.stringify({ familyName: 'Rivera', step: 3 })).step, 1)
})

test('the export has names instead of ids, and nothing about the account', () => {
  const { name, text } = exportFile({
    hub: { id: 'hub-id', owner_id: 'owner-id', family_name: 'Muñoz / Ñ', weather_location: '' }, members: [{ id: 'm1', name: 'Maya', color: '#fff' }],
    tasks: [{ id: 't1', title: 'Bins', assigned_to: 'm1', frequency: 'weekly', repeat_days: [2] }, { title: 'Old', assigned_to: 'gone' }],
    task_history: [{ title: 'Bins', assigned_to: 'm1', completed_at: 'x' }], meals: [{ title: 'Tacos', cook_id: null }], saved_meals: [], groceries: [{ item_name: 'Milk', is_checked: null }],
  }, new Date('2026-12-30T12:00:00Z'))
  assert.equal(name, 'hearthos-munoz-n-2026-12-30.json')
  const data = JSON.parse(text)
  assert.deepEqual([data.family.week_starts_on, data.tasks[0].person, data.tasks[1].person, data.meals[0].ingredients, data.groceries[0].in_cart], ['Sunday', 'Maya', null, [], false])
  assert.ok(!/owner-id|hub-id|"m1"|"t1"/.test(text))
})

test('a refused change is not blamed on the connection', () => {
  assert.match(saveFailure({ error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 }), /Check your connection/)
  assert.match(saveFailure({ error: new TypeError('x') }), /Check your connection/)
  assert.match(saveFailure({ error: { code: '42501' }, status: 403 }), /isn't your connection/)
  assert.match(saveFailure({ error: { message: '' }, status: 500 }), /isn't your connection/)
  assert.match(saveFailure({ error: null, status: 200 }), /another screen/)
})
