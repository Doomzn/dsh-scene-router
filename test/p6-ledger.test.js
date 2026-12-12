import test from 'node:test'
import assert from 'node:assert/strict'
import { createLedger, badgeText, formatLedger } from '../lib/ledger.js'

test('P6 账本记录任务/场景/路由/触发原因', () => {
  const l = createLedger()
  l.record({ task: '整理PDF', scene: 'local-docs', route: { provider: 'qwen', model: 'qwen3.8-flash-next', reasoningEffort: null }, trigger: '主模型判定' })
  const rows = l.list()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].scene, 'local-docs')
  assert.equal(rows[0].trigger, '主模型判定')
  assert.ok(rows[0].ts)
})

test('P6 账本文本可打印且含四列', () => {
  const l = createLedger()
  l.record({ task: '写接口', scene: 'code', route: { provider: 'trae', model: 'deepseek-v4.1-flash', reasoningEffort: null }, trigger: '用户明说' })
  const out = formatLedger(l.list())
  assert.match(out, /任务/)
  assert.match(out, /场景/)
  assert.match(out, /路由/)
  assert.match(out, /触发/)
  assert.match(out, /deepseek-v4\.1-flash/)
})

test('P6 路由徽章文本 provider/model · effort；未发请求不显示', () => {
  assert.equal(badgeText(null), '')
  assert.equal(badgeText({ provider: 'trae', model: 'deepseek-v4.1-flash', reasoningEffort: null }), 'trae/deepseek-v4.1-flash')
  assert.equal(badgeText({ provider: 'trae', model: 'deepseek-v4.1-flash', reasoningEffort: 'high' }), 'trae/deepseek-v4.1-flash · high')
  assert.equal(badgeText({ provider: null, model: null, reasoningEffort: null }), '')
})

test('P6 账本可记录配额行并在文本末尾展示', () => {
  const l = createLedger()
  l.record({ task: '写接口', scene: 'code', route: { provider: 'qwen', model: 'a', reasoningEffort: null },
    trigger: '配额轮换', reason: 'table', quotaInfo: { model: 'qwen/a', count: 2 } })
  const out = formatLedger(l.list())
  const [head, row] = out.split('\n')
  // 表头末尾新增「配额」列，原四列仍在（向后兼容）
  assert.equal(head, '时间\t任务\t场景\t路由\t触发原因\t配额')
  assert.match(head, /配额/)
  assert.match(head, /任务/)
  assert.match(head, /场景/)
  // 配额单元格显示本次模型 ×第几次（触发文本也含「配额」，须看列本身）
  assert.match(row.split('\t').pop(), /qwen\/a ×2/)
  assert.match(out, /qwen\/a/)
  assert.match(out, /2/)
})
