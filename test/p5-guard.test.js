import test from 'node:test'
import assert from 'node:assert/strict'
import { HIGH_IMPACT_SCENES, isHighImpactTool, createHighImpactGuard } from '../lib/guard.js'

test('P5 高影响场景固定为 local-docs 与 office', () => {
  assert.deepEqual([...HIGH_IMPACT_SCENES], ['local-docs', 'office'])
})

test('P5 识别删除/改配置/对外发送工具', () => {
  assert.equal(isHighImpactTool({ name: 'remove', arguments: {} }), true)
  assert.equal(isHighImpactTool({ name: 'fs_delete', arguments: {} }), true)
  assert.equal(isHighImpactTool({ name: 'bili_post', arguments: {} }), true)
  assert.equal(isHighImpactTool({ name: 'bili_dm_reply', arguments: {} }), true)
  assert.equal(isHighImpactTool({ name: 'edit', arguments: { file_path: 'D:/DSHData/profiles/desktop/cordis.patch.yml' } }), true)
  assert.equal(isHighImpactTool({ name: 'read', arguments: {} }), false)
  assert.equal(isHighImpactTool({ name: 'route_for', arguments: {} }), false)
})

test('P5 local-docs subagent 删文件被守卫拦下并返回 reason', () => {
  const guard = createHighImpactGuard({ sceneOf: () => 'local-docs' })
  const denial = guard({ name: 'remove', arguments: {}, agent: {} })
  assert.ok(denial)
  assert.match(typeof denial === 'string' ? denial : denial.reason, /高影响/)
})

test('P5 非高影响场景不拦', () => {
  const guard = createHighImpactGuard({ sceneOf: () => 'code' })
  assert.equal(guard({ name: 'remove', arguments: {}, agent: {} }), undefined)
})

test('P5 无场景解析（默认）不误拦任何工具', () => {
  const guard = createHighImpactGuard({})
  assert.equal(guard({ name: 'remove', arguments: {}, agent: {} }), undefined)
})
