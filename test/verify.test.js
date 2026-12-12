/**
 * P2 纯逻辑测试：兜底判定（白名单 / 目录 / 能力）不编造、不假装通过。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { verifyRoute } from '../lib/verify.js'

const catalog = {
  providers: [{ id: 'qwen', name: 'Qwen' }],
  models: { qwen: [{ id: 'qwen3.8-flash-next', provider: 'qwen', inputModalities: ['text'] }] },
}
const allowed = [{ provider: 'qwen', model: 'qwen3.8-flash-next' }]

test('unknown scene is reported unknown, not guessed', () => {
  const v = verifyRoute({ route: null, catalog, allowedModels: allowed })
  assert.equal(v.unknown, true)
  assert.equal(v.verdict, 'unknown')
})

test('main-model route needs no subagent whitelist check', () => {
  const v = verifyRoute({ route: { provider: null, model: null }, catalog, allowedModels: allowed })
  assert.equal(v.verdict, 'main-model')
  assert.equal(v.unknown, false)
})

test('listed provider/model in catalog passes', () => {
  const v = verifyRoute({ route: { provider: 'qwen', model: 'qwen3.8-flash-next' }, catalog, allowedModels: allowed })
  assert.equal(v.verdict, 'ok')
  assert.ok(v.checks.some(c => c.name === 'whitelist' && c.status === 'ok'))
})

test('model outside allowedModels fails and asks for fallback', () => {
  const v = verifyRoute({ route: { provider: 'qwen', model: 'not-allowed' }, catalog, allowedModels: allowed })
  assert.equal(v.verdict, 'fallback')
  assert.ok(v.checks.some(c => c.name === 'whitelist' && c.status === 'fail'))
})

test('missing catalog provider fails', () => {
  const v = verifyRoute({ route: { provider: 'ghost', model: 'x' }, catalog, allowedModels: [...allowed, { provider: 'ghost', model: 'x' }] })
  assert.equal(v.verdict, 'fallback')
  assert.ok(v.checks.some(c => c.name === 'provider' && c.status === 'fail'))
})

test('image-input requirement fails when catalog lacks image modality', () => {
  const v = verifyRoute({ route: { provider: 'qwen', model: 'qwen3.8-flash-next' }, catalog, allowedModels: allowed, requires: ['image-input'] })
  assert.equal(v.verdict, 'fallback')
  const c = v.checks.find(c => c.name === 'requires:image-input')
  assert.equal(c.status, 'fail')
})

test('unverifiable capability tags are reported as such, not passed', () => {
  const v = verifyRoute({ route: { provider: 'qwen', model: 'qwen3.8-flash-next' }, catalog, allowedModels: allowed, requires: ['tools'] })
  assert.equal(v.verdict, 'ok')
  const c = v.checks.find(c => c.name === 'requires:tools')
  assert.equal(c.status, 'unverifiable')
})

test('absent allowedModels policy is honest unknown, not a silent pass', () => {
  const v = verifyRoute({ route: { provider: 'qwen', model: 'qwen3.8-flash-next' }, catalog, allowedModels: null })
  assert.equal(v.verdict, 'unknown')
  assert.equal(v.unknown, true)
})
