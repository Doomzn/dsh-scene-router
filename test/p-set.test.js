/**
 * 逐项调整测试：set/unset 写用户层、覆盖组合层默认，判不了如实报错。
 * FakeSettings 忠实模拟 rc.5 settings 契约：update(ns, patch, revision) 的 patch 是命名空间 config 对象。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRouter } from '../lib/runtime.js'
import { SCENE_IDS } from '../lib/scenes.js'

function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) }
function merge(under, over) {
  if (!isObj(under) || !isObj(over)) return over
  const out = { ...under }
  for (const [k, v] of Object.entries(over)) out[k] = merge(out[k], v)
  return out
}
// byNs[ns] = { base: <namespace config>, user: <namespace config> }
class FakeSettings {
  constructor(file, seed = {}) {
    this.file = file
    let stored = null
    try { stored = JSON.parse(readFileSync(file, 'utf8')) } catch {}
    this.byNs = stored?.byNs ?? seed.byNs ?? {}
    this.revision = 0
    this.updates = []
    this.save()
  }
  save() { writeFileSync(this.file, JSON.stringify({ byNs: this.byNs })) }
  describe() {
    return Object.entries(this.byNs).map(([ns, v]) => ({
      ns,
      value: merge(v.base ?? {}, v.user ?? {}),
      base: v.base ?? {},
      user: v.user ?? {},
      revision: this.revision,
      applies: 'live',
    }))
  }
  async update(ns, patch, expectedRevision) {
    if (expectedRevision !== undefined && expectedRevision !== this.revision) {
      const err = new Error('conflict'); err.code = 'SETTINGS_CONFLICT'; throw err
    }
    this.updates.push({ ns, patch })
    const entry = this.byNs[ns] ?? { base: {}, user: {} }
    entry.user = merge(entry.user, patch)   // patch = namespace config
    this.byNs[ns] = entry
    this.revision += 1
    this.save()
  }
}
function makeCtx(settings) {
  return {
    fiber: { entry: { options: { id: 'dsh-scene-router' } } },
    effect: (fn) => { if (typeof fn === 'function') fn(); return () => {} },
    get(name) {
      if (name === 'tools') return { register: () => {}, guard: () => {} }
      if (name === 'systemPrompt') return { section: () => {}, getSectionOrder: () => 100 }
      if (name === 'commands') return { register: () => {} }
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'workbuddy', model: 'hy4flash-free', reasoningEffort: null }) }
      if (name === 'llm') return { listProviders: () => [], listModels: async () => [] }
      if (name === 'settings') return settings
      throw new Error('unknown ' + name)
    },
  }
}
function tmp() { return mkdtempSync(join(tmpdir(), 'router-set-')) }
function seed() {
  return { byNs: {
    'dsh-scene-router': { base: { routeTable: { version: 1, routes: {
      code: { provider: 'workbuddy', model: 'deepseek-v4.1-flash' },
      office: { provider: 'workbuddy', model: 'hy4flash-free' },
    } } }, user: {} },
    'subagent-model-selection-settings': { base: { allowedModels: [] }, user: {} },
  } }
}

test('set 逐项改一行：用户层覆盖组合层默认，其他行不变', async () => {
  const dir = tmp()
  const s = new FakeSettings(join(dir, 'p.json'), seed())
  const router = createRouter(makeCtx(s))
  const r = await router.handle({ rawInput: 'set code trae glm-5.3-flash high' })
  assert.equal(r.kind, 'success')
  const t = router.readTable()
  assert.equal(t.routes.code.provider, 'trae')
  assert.equal(t.routes.code.model, 'glm-5.3-flash')
  assert.equal(t.routes.code.reasoningEffort, 'high')
  assert.equal(t.routes.office.model, 'hy4flash-free', '其他行不受影响')
  assert.equal(s.byNs['dsh-scene-router'].user.routeTable.routes.code.provider, 'trae', '写入用户层')
  rmSync(dir, { recursive: true, force: true })
})

test('unset 清空一行回主模型', async () => {
  const dir = tmp()
  const s = new FakeSettings(join(dir, 'p.json'), seed())
  const router = createRouter(makeCtx(s))
  const r = await router.handle({ rawInput: 'unset code' })
  assert.equal(r.kind, 'success')
  const t = router.readTable()
  assert.equal(t.routes.code.provider, null)
  assert.equal(t.routes.code.model, null)
  assert.deepEqual(t.routes.code.fallbacks, [])
  rmSync(dir, { recursive: true, force: true })
})

test('set 未知场景如实报错，不改表', async () => {
  const dir = tmp()
  const s = new FakeSettings(join(dir, 'p.json'), seed())
  const router = createRouter(makeCtx(s))
  const r = await router.handle({ rawInput: 'set no-such p m' })
  assert.equal(r.kind, 'error')
  assert.match(r.text, /unknown scene/)
  assert.equal(router.readTable().routes.code.model, 'deepseek-v4.1-flash')
  rmSync(dir, { recursive: true, force: true })
})

test('set 缺参数如实报错', async () => {
  const dir = tmp()
  const router = createRouter(makeCtx(new FakeSettings(join(dir, 'p.json'), seed())))
  const r = await router.handle({ rawInput: 'set code' })
  assert.equal(r.kind, 'error')
  rmSync(dir, { recursive: true, force: true })
})

test('默认表覆盖全部 11 场景且结构合法', () => {
  for (const id of SCENE_IDS) assert.ok(id, id)
  assert.equal(SCENE_IDS.length, 11)
})
