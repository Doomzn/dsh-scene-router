/**
 * mount 级接线契约测试：guard 默认关闭、显式开启才注册 + ledger 记账 + skill 实时表。
 * 用 rc.5 settings 契约 fake；不是真机运行时（真机判据标受阻）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRouter } from '../lib/runtime.js'
import { TOOL_NAME } from '../lib/tool-host.js'

function tmpSettings() {
  const dir = mkdtempSync(join(tmpdir(), 'router-p3p6-'))
  const file = join(dir, 'settings.json')
  writeFileSync(file, JSON.stringify({ user: {}, base: {} }))
  return { file, dir }
}

function makeCtx(file, guards) {
  return {
    fiber: { entry: { options: { id: 'dsh-scene-router' } } },
    effect: (fn) => { if (typeof fn === 'function') fn() },
    get(name) {
      if (name === 'tools') return {
        register: () => {},
        guard: (g) => { guards.push(g); return () => {} },
      }
      if (name === 'commands') return { register: () => {} }
      if (name === 'systemPrompt') return { section: () => {} }
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'minimax3', model: 'MiniMax-M4' }) }
      if (name === 'llm') return { listProviders: () => [], listModels: async () => [] }
      if (name === 'settings') return {
        describe: () => [
          { ns: 'dsh-scene-router', value: { routeTable: { version: 1, routes: {} } } },
          { ns: 'subagent-model-selection-settings', value: { allowedModels: [] } },
        ],
        update: async () => {},
      }
      throw new Error('unknown service ' + name)
    },
  }
}

test('guard 默认关闭：mount() 不注册任何 tools.guard', async () => {
  const s = tmpSettings(); const guards = []
  const router = createRouter(makeCtx(s.file, guards)); router.mount()
  assert.equal(guards.length, 0, '默认不注册守卫')
  rmSync(s.dir, { recursive: true, force: true })
})

test('guard 显式开启：mount({guardEnabled:true}) 注册且拦高影响删文件', async () => {
  const s = tmpSettings(); const guards = []
  const router = createRouter(makeCtx(s.file, guards)); router.mount({ guardEnabled: true })
  assert.ok(guards.length >= 1, 'guard 已注册')
  const exec = { callId: 'c1', name: 'remove', arguments: { path: 'D:/repo/a.txt' }, agent: { options: { scene: 'local-docs' } } }
  const denial = guards[0](exec)
  assert.ok(denial && typeof denial.reason === 'string', '高影响删文件被拦')
  rmSync(s.dir, { recursive: true, force: true })
})

test('route_for 工具与 ledger 子命令照常注册（不受 guard 开关影响）', async () => {
  const s = tmpSettings(); const guards = []
  const router = createRouter(makeCtx(s.file, guards)); router.mount()
  router.ledger.record({ task: '整理资料', scene: 'local-docs', route: { provider: 'qwen', model: 'qwen3.8-flash-next' }, trigger: '主模型判定' })
  const r = await router.handle({ rawInput: 'ledger' })
  assert.equal(r.kind, 'success')
  assert.ok(r.text.includes('整理资料') && r.text.includes('local-docs'))
  assert.equal(guards.length, 0)
  rmSync(s.dir, { recursive: true, force: true })
})
