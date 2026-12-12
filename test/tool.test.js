/**
 * P2 纯逻辑测试：route_for 工具输出形状与优先级，模型栏空不补模型。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { routeToolValue } from '../lib/tool.js'
import { emptyRouteTable } from '../lib/routes.js'

const catalog = {
  providers: [{ id: 'qwen', name: 'Qwen' }],
  models: { qwen: [{ id: 'qwen3.8-flash-next', provider: 'qwen', inputModalities: ['text'] }, { id: 'qwen3.8-flash', provider: 'qwen', inputModalities: ['text'] }] },
}
const allowed = [{ provider: 'qwen', model: 'qwen3.8-flash-next' }, { provider: 'qwen', model: 'qwen3.8-flash' }]

test('tool returns declared shape for a filled scene', () => {
  const table = emptyRouteTable()
  table.routes.code = { provider: 'qwen', model: 'qwen3.8-flash-next', reasoningEffort: 'high', fallbacks: [], requires: ['code'] }
  const v = routeToolValue({ scene: 'code', table, main: { provider: null, model: null }, catalog, allowedModels: allowed })
  assert.equal(v.provider, 'qwen')
  assert.equal(v.model, 'qwen3.8-flash-next')
  assert.equal(v.reasoningEffort, 'high')
  assert.equal(v.fallback, null)
  assert.equal(v.unknown, false)
})

test('tool reports unknown scene without inventing a model', () => {
  const v = routeToolValue({ scene: 'no-such-scene', table: emptyRouteTable(), catalog, allowedModels: allowed })
  assert.equal(v.unknown, true)
  assert.equal(v.provider, null)
  assert.equal(v.model, null)
})

test('blank row falls back to main model with hint, never a fabricated model', () => {
  const v = routeToolValue({ scene: 'code', table: emptyRouteTable(), main: { provider: 'main-p', model: 'main-m' }, catalog, allowedModels: allowed })
  assert.equal(v.provider, 'main-p')
  assert.equal(v.model, 'main-m')
  assert.ok(v.reason.includes('blank'))
})

test('first verified fallback is returned in order; unverified ones are skipped', () => {
  const table = emptyRouteTable()
  table.routes.code = {
    provider: 'qwen', model: 'qwen3.8-flash-next', reasoningEffort: null,
    fallbacks: [
      { provider: 'qwen', model: 'not-allowed' },
      { provider: 'qwen', model: 'qwen3.8-flash', reasoningEffort: 'low' },
    ],
    requires: ['code'],
  }
  const v = routeToolValue({ scene: 'code', table, catalog, allowedModels: allowed })
  assert.equal(v.fallback.model, 'qwen3.8-flash')
  assert.equal(v.fallback.reasoningEffort, 'low')
})

test('explicit user override outranks the table', () => {
  const table = emptyRouteTable()
  table.routes.code = { provider: 'qwen', model: 'qwen3.8-flash-next' }
  const v = routeToolValue({ scene: 'code', table, explicit: { provider: 'qwen', model: 'qwen3.8-flash' }, catalog, allowedModels: allowed })
  assert.equal(v.model, 'qwen3.8-flash')
  assert.ok(v.reason.includes('explicit'))
})
