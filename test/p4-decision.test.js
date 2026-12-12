import test from 'node:test'
import assert from 'node:assert/strict'
import { dispatchDecision, classifyFailure, failureDecision } from '../lib/decision.js'

const table = { routes: {
  code: { provider: 'trae', model: 'deepseek-v4.1-flash', reasoningEffort: null, fallbacks: [], requires: ['code'] },
  'local-docs': { provider: 'qwen', model: 'qwen3.8-flash-next', reasoningEffort: null, fallbacks: [{ provider: 'trae', model: 'glm-5.3-flash' }], requires: ['long-context'] },
  office: { provider: null, model: null, reasoningEffort: null, fallbacks: [], requires: ['tools'] },
}}
const catalog = { providers: [{ id: 'trae' }, { id: 'qwen' }], models: {
  trae: [{ id: 'deepseek-v4.1-flash', inputModalities: ['text'] }, { id: 'glm-5.3-flash', inputModalities: ['text'] }],
  qwen: [{ id: 'qwen3.8-flash-next', inputModalities: ['text'] }]
}}
const allowedModels = [{ provider: 'trae', model: 'deepseek-v4.1-flash' }, { provider: 'trae', model: 'glm-5.3-flash' }, { provider: 'qwen', model: 'qwen3.8-flash-next' }]
const main = { provider: 'minimax3', model: 'MiniMax-M4', reasoningEffort: null }

test('P4 已填场景派 subagent，触发原因=主模型判定', () => {
  const d = dispatchDecision({ scene: 'code', table, main, catalog, allowedModels, trigger: '主模型判定' })
  assert.equal(d.subagent, true)
  assert.equal(d.route.provider, 'trae')
  assert.equal(d.route.model, 'deepseek-v4.1-flash')
  assert.equal(d.trigger, '主模型判定')
})

test('P4 用户明说覆盖表', () => {
  const d = dispatchDecision({ scene: 'code', table, main, catalog, allowedModels, trigger: '用户明说', explicit: { provider: 'trae', model: 'glm-5.3-flash' } })
  assert.equal(d.trigger, '用户明说')
  assert.equal(d.route.model, 'glm-5.3-flash')
})

test('P4 architecture/general/空表不派 subagent，走主模型', () => {
  for (const s of ['architecture', 'general', 'office']) {
    const d = dispatchDecision({ scene: s, table, main, catalog, allowedModels, trigger: '主模型判定' })
    assert.equal(d.subagent, false, s)
    assert.equal(d.route.model, 'MiniMax-M4', s)
  }
})

test('P4 失败码分类：限流/5xx/超时可重试，参数/鉴权不可', () => {
  assert.equal(classifyFailure({ status: 429 }).retryable, true)
  assert.equal(classifyFailure({ status: 503 }).retryable, true)
  assert.equal(classifyFailure({ code: 'ETIMEDOUT' }).retryable, true)
  assert.equal(classifyFailure({ status: 400 }).retryable, false)
  assert.equal(classifyFailure({ status: 401 }).retryable, false)
  assert.equal(classifyFailure({ status: 403 }).retryable, false)
  assert.equal(classifyFailure({ code: 'INVALID_REQUEST' }).retryable, false)
})

test('P4 回退选A：失败只记账+说明，交主模型重派，不自动换模型', () => {
  const d = failureDecision({ scene: 'code', error: { status: 429 }, table, main })
  assert.equal(d.action, 'report-to-main')
  assert.equal(d.autoReroute, false)
  assert.match(d.reason, /429/)
})

test('P4 判不了场景返回 unknown、不派 subagent', () => {
  const d = dispatchDecision({ scene: 'nonexistent', table, main, catalog, allowedModels, trigger: '主模型判定' })
  assert.equal(d.subagent, false)
  assert.equal(d.unknown, true)
})
