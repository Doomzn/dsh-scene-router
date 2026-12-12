import test from 'node:test'
import assert from 'node:assert/strict'
import { tableFromDescriptor, tablePatch, retryOnConflict } from '../lib/table-store.js'
import { SCENE_IDS } from '../lib/scenes.js'

test('tableFromDescriptor: empty value yields canonical empty table', () => {
  const t = tableFromDescriptor({ value: {}, revision: 0 })
  assert.equal(t.version, 1)
  assert.deepEqual(Object.keys(t.routes).sort(), [...SCENE_IDS].sort())
})

test('tableFromDescriptor: keeps a filled route and normalizes blanks', () => {
  const t = tableFromDescriptor({ value: { routeTable: { version: 1, routes: { code: { provider: 'trae', model: 'deepseek-v4.1-flash', fallbacks: [] } } } } })
  assert.equal(t.routes.code.provider, 'trae')
  assert.equal(t.routes.code.model, 'deepseek-v4.1-flash')
  assert.equal(t.routes.general.provider, null)
})

test('tableFromDescriptor: resolved value reflects user override layer', () => {
  const value = { routeTable: { version: 1, routes: { web: { provider: 'workbuddy', model: 'space-bunny' } } } }
  const t = tableFromDescriptor({ value, user: value.routeTable, base: {} })
  assert.equal(t.routes.web.model, 'space-bunny')
})

test('tablePatch wraps canonical table for settings.update', () => {
  const t = tableFromDescriptor({ value: {} })
  const p = tablePatch(t)
  assert.deepEqual(Object.keys(p), ['routeTable'])
  assert.equal(p.routeTable.version, 1)
})

test('retryOnConflict: retries with fresh revision', async () => {
  let n = 0
  const out = await retryOnConflict(async () => {
    n++
    if (n === 1) { const e = new Error('stale'); e.code = 'SETTINGS_CONFLICT'; throw e }
    return 'ok'
  }, 3)
  assert.equal(out, 'ok')
  assert.equal(n, 2)
})

test('retryOnConflict: gives up after max attempts', async () => {
  let n = 0
  await assert.rejects(() => retryOnConflict(async () => { n++; const e = new Error('stale'); e.code = 'SETTINGS_CONFLICT'; throw e }, 2))
  assert.equal(n, 2)
})

test('retryOnConflict: non-conflict error propagates immediately', async () => {
  let n = 0
  await assert.rejects(() => retryOnConflict(async () => { n++; throw new Error('auth') }, 3), /auth/)
  assert.equal(n, 1)
})
