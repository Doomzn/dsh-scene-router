/**
 * P2 接线集成测试：工具注册 / skill 实时表 / 白名单并入 / 核验命令。
 * 仍用 rc.5 settings 契约 fake；不是真机运行时。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRouter } from '../lib/runtime.js'
import { TOOL_NAME } from '../lib/tool-host.js'
import { SCENE_IDS } from '../lib/scenes.js'

function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) }
function merge(under, over) {
  if (!isObj(under) || !isObj(over)) return over
  const out = { ...under }
  for (const [k, v] of Object.entries(over)) out[k] = merge(out[k], v)
  return out
}
class FakeSettings {
  constructor(file, seed = {}) {
    this.file = file
    let stored = null
    try { stored = JSON.parse(readFileSync(file, 'utf8')) } catch {}
    this.base = stored?.base ?? seed.base ?? {}
    this.user = stored?.user ?? seed.user ?? {}
    this.revision = 0
    this.updates = []
    this.save()
  }
  save() { writeFileSync(this.file, JSON.stringify({ base: this.base, user: this.user })) }
  describe() {
    return [
      { ns: 'dsh-scene-router', value: merge(this.base.routeTable ? {routeTable:this.base.routeTable} : {}, this.user.routeTable ? {routeTable:this.user.routeTable} : {}), base: this.base.routeTable ? {routeTable:this.base.routeTable} : {}, user: this.user.routeTable ? {routeTable:this.user.routeTable} : {}, revision: this.revision, applies: 'live' },
      { ns: 'subagent-model-selection-settings', value: merge(this.base.policy ?? {}, this.user.policy ?? {}), base: this.base.policy ?? {}, user: this.user.policy ?? {}, revision: this.revision, applies: 'live' },
    ]
  }
  async update(ns, patch, expectedRevision) {
    if (expectedRevision !== undefined && expectedRevision !== this.revision) {
      const err = new Error('conflict'); err.code = 'SETTINGS_CONFLICT'; throw err
    }
    this.updates.push({ ns, patch })
    if (ns === 'subagent-model-selection-settings') this.user.policy = merge(this.user.policy ?? {}, patch)
    else this.user.routeTable = merge(this.user.routeTable ?? {}, patch)
    this.revision += 1
    this.save()
  }
}
function makeCtx(settings, overrides = {}) {
  const tools = []
  const sections = []
  const services = {
    settings,
    commands: { register() { return () => {} } },
    tools: { register(def) { tools.push(def); return () => {} } },
    systemPrompt: { section(def) { sections.push(def); return () => {} }, getSectionOrder() { return 100 } },
    llm: { listProviders() { return [{ id: 'trae', name: 'Trae' }] }, async listModels() { return [{ id: 'deepseek-v4.1-flash', provider: 'trae', inputModalities: ['text'] }] } },
    agentDefaultModel: { currentSelection() { return { provider: 'main-p', model: 'main-m', reasoningEffort: null } } },
    ...overrides,
  }
  const ctx = {
    get(name) { return services[name] },
    fiber: { entry: { options: { id: 'dsh-scene-router' } } },
    effect(fn) { fn(); return () => {} },
  }
  ctx.__tools = tools; ctx.__sections = sections
  return ctx
}
function tmp() { return mkdtempSync(join(tmpdir(), 'dsh-scene-router-')) }

test('P2: mount registers route_for tool and a live-generated skill section', async () => {
  const dir = tmp()
  const settings = new FakeSettings(join(dir, 'p.json'))
  const ctx = makeCtx(settings)
  const router = createRouter(ctx)
  router.mount({})
  assert.ok(ctx.__tools.some(d => d.name === TOOL_NAME), 'route_for tool registered')
  assert.ok(ctx.__sections.length >= 1, 'skill section registered')
  const text = ctx.__sections[0].text({})
  for (const id of SCENE_IDS) assert.ok(text.includes(id), 'skill lists ' + id)
  rmSync(dir, { recursive: true, force: true })
})

test('P2: skill text regenerates from live table after model filled', async () => {
  const dir = tmp()
  const settings = new FakeSettings(join(dir, 'p.json'))
  const ctx = makeCtx(settings)
  const router = createRouter(ctx)
  router.mount({})
  const before = ctx.__sections[0].text({})
  assert.ok(!before.includes('deepseek-v4.1-flash'))
  await router.handle({ rawInput: 'route code' }) // no write; skill reads live table
  settings.user.routeTable = { version: 1, routes: { code: { provider: 'trae', model: 'deepseek-v4.1-flash' } } }
  settings.save()
  const after = ctx.__sections[0].text({})
  assert.ok(after.includes('deepseek-v4.1-flash'), 'skill reflects updated table')
  rmSync(dir, { recursive: true, force: true })
})

test('P2: route_for execute resolves against live table + catalog + policy', async () => {
  const dir = tmp()
  const settings = new FakeSettings(join(dir, 'p.json'))
  settings.user.routeTable = { version: 1, routes: { code: { provider: 'trae', model: 'deepseek-v4.1-flash' } } }
  settings.user.policy = { allowedModels: [{ provider: 'trae', model: 'deepseek-v4.1-flash' }] }
  settings.save()
  const ctx = makeCtx(settings)
  const router = createRouter(ctx)
  router.mount({})
  const def = ctx.__tools.find(d => d.name === TOOL_NAME)
  const value = await def.execute({ scene: 'code' }, {})
  assert.equal(value.provider, 'trae')
  assert.equal(value.model, 'deepseek-v4.1-flash')
  assert.equal(value.unknown, false)
  rmSync(dir, { recursive: true, force: true })
})

test('P2: unknown scene via tool returns unknown, never a fabricated model', async () => {
  const dir = tmp()
  const ctx = makeCtx(new FakeSettings(join(dir, 'p.json')))
  const router = createRouter(ctx); router.mount({})
  const def = ctx.__tools.find(d => d.name === TOOL_NAME)
  const value = await def.execute({ scene: 'no-such-scene' }, {})
  assert.equal(value.unknown, true)
  assert.equal(value.model, null)
  rmSync(dir, { recursive: true, force: true })
})

test('P2: filled table model is auto-unioned into allowedModels policy', async () => {
  const dir = tmp()
  const settings = new FakeSettings(join(dir, 'p.json'))
  settings.user.routeTable = { version: 1, routes: { code: { provider: 'trae', model: 'deepseek-v4.1-flash' } } }
  settings.save()
  const ctx = makeCtx(settings)
  const router = createRouter(ctx)
  await router.handle({ rawInput: 'status' })
  const policyWrite = settings.updates.find(u => u.ns === 'subagent-model-selection-settings')
  assert.ok(policyWrite, 'policy namespace written')
  assert.ok(policyWrite.patch.allowedModels.some(r => r.provider === 'trae' && r.model === 'deepseek-v4.1-flash'))
  rmSync(dir, { recursive: true, force: true })
})

test('P2: verify subcommand prints catalog verification per filled scene', async () => {
  const dir = tmp()
  const settings = new FakeSettings(join(dir, 'p.json'))
  settings.user.routeTable = { version: 1, routes: { code: { provider: 'trae', model: 'deepseek-v4.1-flash' } } }
  settings.save()
  const r = await createRouter(makeCtx(settings)).handle({ rawInput: 'verify code' })
  assert.equal(r.kind, 'success')
  assert.ok(r.text.includes('catalog') || r.text.includes('ok'), 'verification printed')
  assert.ok(r.text.includes('code'))
  rmSync(dir, { recursive: true, force: true })
})
test('P2 §10: all 11 scenes return a value from route_for; unknown stays honest', async () => {
  const dir = tmp()
  const ctx = makeCtx(new FakeSettings(join(dir, 'p.json')))
  const router = createRouter(ctx); router.mount({})
  const def = ctx.__tools.find(d => d.name === TOOL_NAME)
  for (const id of SCENE_IDS) {
    const value = await def.execute({ scene: id }, {})
    assert.ok(value && typeof value === 'object', 'returns a value for ' + id)
    assert.ok('unknown' in value, 'declares unknown flag for ' + id)
  }
  rmSync(dir, { recursive: true, force: true })
})

test('P2 §9: route_for tool exposes the verified fallback (regression: Task 3 hardcoded null)', async () => {
  const dir = tmp()
  const settings = new FakeSettings(join(dir, 'p.json'))
  settings.user.routeTable = { version: 1, routes: { code: {
    provider: 'trae', model: 'deepseek-v4.1-flash', reasoningEffort: null,
    // 第一个 fallback 不在目录→跳过；第二个合格→应作为工具 fallback 返回。
    fallbacks: [
      { provider: 'trae', model: 'not-in-catalog' },
      { provider: 'trae', model: 'glm-5.3-flash', reasoningEffort: 'low' },
    ],
    requires: ['code'],
  } } }
  settings.user.policy = { allowedModels: [
    { provider: 'trae', model: 'deepseek-v4.1-flash' },
    { provider: 'trae', model: 'glm-5.3-flash' },
  ] }
  settings.save()
  // 目录里两个模型都在，verify 通过 → 主路线 subagent，fallback 由 pickFallback 选出第二个。
  const ctx = makeCtx(settings, {
    llm: {
      listProviders() { return [{ id: 'trae', name: 'Trae' }] },
      async listModels() { return [
        { id: 'deepseek-v4.1-flash', provider: 'trae', inputModalities: ['text'] },
        { id: 'glm-5.3-flash', provider: 'trae', inputModalities: ['text'] },
      ] },
    },
  })
  const router = createRouter(ctx); router.mount({})
  const def = ctx.__tools.find(d => d.name === TOOL_NAME)
  const value = await def.execute({ scene: 'code' }, {})
  assert.equal(value.model, 'deepseek-v4.1-flash')
  assert.ok(value.fallback, '工具输出必须带 fallback，不能写死 null')
  assert.equal(value.fallback.model, 'glm-5.3-flash')
  assert.equal(value.fallback.reasoningEffort, 'low')
  rmSync(dir, { recursive: true, force: true })
})
