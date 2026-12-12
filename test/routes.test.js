import test from 'node:test'
import assert from 'node:assert/strict'
import { SCENE_IDS, getScene } from '../lib/scenes.js'
import { emptyRouteTable, normalizeRouteTable, isBlankRoute } from '../lib/routes.js'

function blank(scene) {
  return { provider: null, model: null, reasoningEffort: null, fallbacks: [], requires: [...getScene(scene).requires] }
}

test('emptyRouteTable: version 1, all 11 scenes blank, requires stamped', () => {
  const t = emptyRouteTable()
  assert.equal(t.version, 1)
  assert.deepEqual(Object.keys(t.routes), SCENE_IDS)
  for (const id of SCENE_IDS) assert.deepEqual(t.routes[id], blank(id))
})

test('isBlankRoute on null, blank and filled routes', () => {
  assert.equal(isBlankRoute(null), true)
  assert.equal(isBlankRoute(blank('code')), true)
  assert.equal(isBlankRoute({ ...blank('code'), provider: 'qwen', model: 'qwen3.8-flash-next' }), false)
})

test('normalizeRouteTable({}) equals emptyRouteTable', () => {
  assert.deepEqual(normalizeRouteTable({}), emptyRouteTable())
})

test('normalizeRouteTable keeps provided fields and fills the rest blank', () => {
  const t = normalizeRouteTable({
    version: 1,
    routes: {
      code: { provider: 'trae', model: 'deepseek-v4.1-flash', reasoningEffort: 'high', fallbacks: [{ provider: 'trae', model: 'glm-5.3-flash' }] },
      vision: { provider: 'minimax3', model: 'MiniMax-M3.1-Flash' },
    },
  })
  assert.equal(t.routes.code.provider, 'trae')
  assert.equal(t.routes.code.model, 'deepseek-v4.1-flash')
  assert.equal(t.routes.code.reasoningEffort, 'high')
  assert.deepEqual(t.routes.code.fallbacks, [{ provider: 'trae', model: 'glm-5.3-flash', reasoningEffort: null }])
  assert.deepEqual(t.routes.code.requires, ['code'])
  assert.equal(t.routes.vision.provider, 'minimax3')
  assert.equal(t.routes.vision.reasoningEffort, null)
  assert.deepEqual(t.routes.vision.fallbacks, [])
  assert.deepEqual(t.routes.vision.requires, ['image-input'])
  assert.deepEqual(t.routes.office, blank('office'))
})

test('normalizeRouteTable rejects unknown scene keys and wrong version', () => {
  assert.throws(() => normalizeRouteTable({ routes: { nonsense: {} } }), /unknown scene/i)
  assert.throws(() => normalizeRouteTable({ version: 2, routes: {} }), /version/i)
})

test('normalizeRouteTable does not mutate input', () => {
  const input = { version: 1, routes: { code: { provider: 'trae', model: 'x' } } }
  const snapshot = JSON.stringify(input)
  normalizeRouteTable(input)
  assert.equal(JSON.stringify(input), snapshot)
})
