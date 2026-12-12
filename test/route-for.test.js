import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeRouteTable, emptyRouteTable } from '../lib/routes.js'
import { routeFor, MAIN_MODEL } from '../lib/route-for.js'

const mainModel = { provider: 'minimax3', model: 'MiniMax-M4', reasoningEffort: null }

test('routeFor: main-only scenes always go to main model', () => {
  const t = normalizeRouteTable({
    routes: { architecture: { provider: 'trae', model: 'whatever' } },
  })
  for (const scene of ['architecture', 'general']) {
    const r = routeFor({ scene, table: t, main: mainModel })
    assert.equal(r.route.provider, mainModel.provider)
    assert.equal(r.route.model, mainModel.model)
    assert.match(r.reason, /main-only/i)
  }
})

test('routeFor: user explicit scene overrides the table', () => {
  const t = normalizeRouteTable({ routes: { code: { provider: 'trae', model: 'deepseek-v4.1-flash' } } })
  const r = routeFor({ scene: 'code', table: t, main: mainModel, explicit: { provider: 'qwen', model: 'qwen3.8-flash-next' } })
  assert.equal(r.route.provider, 'qwen')
  assert.equal(r.route.model, 'qwen3.8-flash-next')
  assert.match(r.reason, /explicit/i)
})

test('routeFor: blank route falls back to main model with hint', () => {
  const r = routeFor({ scene: 'office', table: emptyRouteTable(), main: mainModel })
  assert.equal(r.route.provider, mainModel.provider)
  assert.match(r.reason, /unfilled|blank/i)
  assert.equal(r.hintToFill, true)
})

test('routeFor: filled route is returned verbatim', () => {
  const t = normalizeRouteTable({ routes: { code: { provider: 'trae', model: 'deepseek-v4.1-flash', reasoningEffort: 'high' } } })
  const r = routeFor({ scene: 'code', table: t, main: mainModel })
  assert.equal(r.route.provider, 'trae')
  assert.equal(r.route.model, 'deepseek-v4.1-flash')
  assert.equal(r.route.reasoningEffort, 'high')
  assert.match(r.reason, /table/i)
})

test('routeFor: unknown scene returns unknown, never a model', () => {
  const r = routeFor({ scene: 'nonsense', table: emptyRouteTable(), main: mainModel })
  assert.equal(r.route, null)
  assert.equal(r.unknown, true)
})

test('routeFor: explicit null scene is unknown', () => {
  const r = routeFor({ scene: undefined, table: emptyRouteTable(), main: mainModel })
  assert.equal(r.unknown, true)
})

test('routeFor: fallbacks are carried in order', () => {
  const t = normalizeRouteTable({ routes: { code: {
    provider: 'trae', model: 'deepseek-v4.1-flash',
    fallbacks: [{ provider: 'trae', model: 'glm-5.3-flash' }, { provider: 'qwen', model: 'qwen3.8-flash-next' }],
  } } })
  const r = routeFor({ scene: 'code', table: t, main: mainModel })
  assert.deepEqual(r.route.fallbacks.map(f => f.model), ['glm-5.3-flash', 'qwen3.8-flash-next'])
})

test('MAIN_MODEL constant shape', () => {
  assert.equal(typeof MAIN_MODEL, 'object')
})
