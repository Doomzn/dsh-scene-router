import test from 'node:test'
import assert from 'node:assert/strict'
import { quotaTableFromDescriptor, quotaStateFromDescriptor, quotaPatch } from '../lib/quota.js'

test('quotaTableFromDescriptor 从 value.quotaTable 规整', () => {
  const t = quotaTableFromDescriptor({ value: { quotaTable: { code: [{ provider: 'qwen', model: 'a', limit: 2 }] } } })
  assert.equal(t.code[0].model, 'a')
  assert.equal(t.code[0].limit, 2)
})

test('quotaStateFromDescriptor 从 value.quotaState 规整，缺值给空', () => {
  assert.deepEqual(quotaStateFromDescriptor({ value: {} }), {})
  const s = quotaStateFromDescriptor({ value: { quotaState: { code: { index: 1, used: { 'qwen/a': 2 } } } } })
  assert.equal(s.code.index, 1)
  assert.equal(s.code.used['qwen/a'], 2)
})

test('quotaPatch 分开写：可单独写 table、单独写 state，互不覆盖', () => {
  assert.deepEqual(Object.keys(quotaPatch({ table: {} })), ['quotaTable'])
  assert.deepEqual(Object.keys(quotaPatch({ state: {} })), ['quotaState'])
  assert.deepEqual(Object.keys(quotaPatch({ table: {}, state: {} })).sort(), ['quotaState', 'quotaTable'])
})
