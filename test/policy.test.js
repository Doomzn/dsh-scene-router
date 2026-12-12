import test from 'node:test'
import assert from 'node:assert/strict'
import { collectTableModels, unionAllowedModels } from '../lib/policy.js'

test('collects provider/model from filled rows and fallbacks, skips blank and main-only', () => {
  const t = { routes: {
    code: { provider: 'trae', model: 'deepseek-v4.1-flash', fallbacks: [{ provider: 'qwen', model: 'qwen3.8-flash' }] },
    general: { provider: 'main', model: 'main-m' },
    architecture: { provider: 'main', model: 'main-m' },
    vision: { provider: null, model: null },
  } }
  assert.deepEqual(collectTableModels(t), [
    { provider: 'trae', model: 'deepseek-v4.1-flash' },
    { provider: 'qwen', model: 'qwen3.8-flash' },
  ])
})

test('union adds missing models to whitelist without duplicates', () => {
  const existing = [{ provider: 'trae', model: 'deepseek-v4.1-flash' }]
  const r = unionAllowedModels(existing, { routes: {
    code: { provider: 'trae', model: 'deepseek-v4.1-flash', fallbacks: [{ provider: 'qwen', model: 'qwen3.8-flash' }] },
  } })
  assert.equal(r.changed, true)
  assert.deepEqual(r.allowedModels, [...existing, { provider: 'qwen', model: 'qwen3.8-flash' }])
})

test('union is idempotent and treats absent policy as empty', () => {
  const t = { routes: { code: { provider: 'p', model: 'm' } } }
  const first = unionAllowedModels(null, t)
  assert.equal(first.changed, true)
  const second = unionAllowedModels(first.allowedModels, t)
  assert.equal(second.changed, false)
  assert.deepEqual(second.allowedModels, first.allowedModels)
})
