import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newId } from '../src/lib/newId.js'

test('makes valid, different ids where crypto.randomUUID is missing', () => {
  const original = crypto.randomUUID
  crypto.randomUUID = undefined
  try {
    const ids = Array.from({ length: 500 }, newId)
    assert.equal(new Set(ids).size, 500)
    for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  } finally {
    crypto.randomUUID = original
  }
})
