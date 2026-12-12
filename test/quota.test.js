import test from 'node:test'
import assert from 'node:assert/strict'
import { getScene } from '../lib/scenes.js'
import {
  modelKey, normalizeQuotaTable, normalizeQuotaState,
  blankQuotaState, chooseModel, advanceQuotaState, quotaOverrideRow,
} from '../lib/quota.js'

const P = (provider, model, limit, reasoningEffort = null) => ({ provider, model, reasoningEffort, limit })

test('modelKey 稳定标识 provider/model', () => {
  assert.equal(modelKey({ provider: 'qwen', model: 'q3' }), 'qwen/q3')
})

test('normalizeQuotaTable 只保留合法场景与正 limit，越界模型剔除', () => {
  const t = normalizeQuotaTable({ code: [P('qwen', 'a', 2), P('trae', 'b', 0), { provider: 'x' }, P('m', 'c', -1)] })
  assert.deepEqual(t.code.map(m => m.model), ['a'], 'limit<=0 或缺 model 的项被剔除')
  assert.deepEqual(normalizeQuotaTable({ 'no-such': [P('p', 'm', 1)] }), {}, '未知场景整条剔除')
})

test('chooseModel: 未配轮换返回 null，不动状态语义', () => {
  const state = blankQuotaState()
  assert.equal(chooseModel({ entry: null, sceneState: state.code }), null)
})

test('chooseModel: used < limit 选当前模型，index/used 不变', () => {
  const entry = [P('qwen', 'a', 2), P('trae', 'b', 3)]
  const ss = { index: 0, used: { 'qwen/a': 1 } }
  const chosen = chooseModel({ entry, sceneState: ss })
  assert.equal(chosen.model, 'a')
  assert.equal(chosen.index, 0)
  assert.equal(chosen.used['qwen/a'], 1, 'chooseModel 只读，不推进')
})

test('chooseModel: used >= limit 前进到下一个并循环回第一个', () => {
  const entry = [P('qwen', 'a', 2), P('trae', 'b', 3)]
  const atA = { index: 0, used: { 'qwen/a': 2 } }
  let c = chooseModel({ entry, sceneState: atA })
  assert.equal(c.index, 1, 'A 用满 → 前进到 B')
  assert.equal(c.model, 'b')
  assert.equal(c.used['qwen/a'], 0, '前进时把上一个 used 归零')
  const atB = { index: 1, used: { 'trae/b': 3 } }
  c = chooseModel({ entry, sceneState: atB })
  assert.equal(c.index, 0, 'B 用满 → 循环回第一个')
  assert.equal(c.model, 'a')
})

test('chooseModel: 配置变短/模型被换 → index 取模回合法范围，used 丢失按 0', () => {
  const entry = [P('qwen', 'a', 1), P('trae', 'b', 1), P('m', 'c', 1)]
  const c = chooseModel({ entry, sceneState: { index: 5, used: {} } })
  assert.equal(c.index, 2, '5 % 3 = 2')
  assert.equal(c.model, 'c')
  assert.equal(c.used['m/c'], 0)
})

test('chooseModel: 每模型各自 N（B 的 limit 与 A 独立）', () => {
  const entry = [P('qwen', 'a', 2), P('trae', 'b', 5)]
  const c = chooseModel({ entry, sceneState: { index: 1, used: { 'trae/b': 4 } } })
  assert.equal(c.index, 1, 'B 用 4 次 < 5，不前进')
  assert.equal(c.model, 'b')
})

test('chooseModel: 空列表（全被剔除）返回 null', () => {
  assert.equal(chooseModel({ entry: [], sceneState: blankQuotaState().code }), null)
})

test('advanceQuotaState: 成功后 used+1，index 用 choose 后的值', () => {
  const entry = [P('qwen', 'a', 2), P('trae', 'b', 3)]
  const before = { index: 0, used: { 'qwen/a': 1 } }
  const chosen = chooseModel({ entry, sceneState: before })
  const after = advanceQuotaState({ sceneState: before, chosen })
  assert.equal(after.index, 0)
  assert.equal(after.used['qwen/a'], 2, '1 → 2')
  assert.notEqual(after, before, '返回新对象，不改原状态')
})

test('normalizeQuotaState 丢弃未知场景与非法字段，index 非负整数', () => {
  const s = normalizeQuotaState({ code: { index: -1, used: { 'qwen/a': 2 } }, 'no-such': { index: 0 } })
  assert.equal(s.code.index, 0)
  assert.equal(s.code.used['qwen/a'], 2)
  assert.equal(s['no-such'], undefined)
})

test('quotaOverrideRow 保留原表行 fallback 与 requires，只换主模型', () => {
  const row = { provider: 'old', model: 'old-m', reasoningEffort: 'high', fallbacks: [{ provider: 'f', model: 'fm' }], requires: ['image-input'] }
  const chosen = { provider: 'qwen', model: 'a', reasoningEffort: null }
  const overridden = quotaOverrideRow({ row, chosen })
  assert.equal(overridden.provider, 'qwen')
  assert.equal(overridden.model, 'a')
  assert.equal(overridden.reasoningEffort, null, '轮换项 effort 不填＝用该模型默认')
  assert.deepEqual(overridden.fallbacks, row.fallbacks, 'fallback 原样保留')
  assert.deepEqual(overridden.requires, row.requires)
  assert.equal(row.model, 'old-m', '不改原表行对象')
})
