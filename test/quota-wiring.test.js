/**
 * Task 3 接线测试：配额轮换派活 + 幂等计数。
 * 用与 p-set.test.js 相同的 byNs FakeSettings（含 describe/update/revision + SETTINGS_CONFLICT），
 * settings 只注入主命名空间 dsh-scene-router（routeTable + quotaTable + quotaState，按字段分开写）。
 * 真机回归：宿主 settings.update(ns) 只认 include 树下真实存在的插件条目，未声明的 `dsh-scene-router:quota`
 * 会抛 `No configurable plugin entry "dsh-scene-router:quota"`（面板保存 500），故配额不再用独立命名空间。
 * 计数走新暴露的 router.routeAndCount({scene})，/scene-router route 命令与 route_for 工具不计数。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRouter } from '../lib/runtime.js'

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
    this.byNs = stored?.byNs ?? seed.byNs ?? {}
    this.revision = 0
    this.save()
  }
  save() { writeFileSync(this.file, JSON.stringify({ byNs: this.byNs })) }
  describe() {
    return Object.entries(this.byNs).map(([ns, v]) => ({
      ns, value: merge(v.base ?? {}, v.user ?? {}),
      base: v.base ?? {}, user: v.user ?? {}, revision: this.revision, applies: 'live',
    }))
  }
  async update(ns, patch, expectedRevision) {
    if (expectedRevision !== undefined && expectedRevision !== this.revision) {
      const e = new Error('conflict'); e.code = 'SETTINGS_CONFLICT'; throw e
    }
    const entry = this.byNs[ns] ?? { base: {}, user: {} }
    entry.user = merge(entry.user, patch)
    this.byNs[ns] = entry
    this.revision += 1
    this.save()
  }
}
function makeCtx(settings, overrides = {}) {
  const svc = {
    settings,
    commands: { register() {} },
    systemPrompt: { section() {}, getSectionOrder: () => 100 },
    tools: { register() {}, guard() {} },
    agentDefaultModel: { currentSelection: () => ({ provider: 'workbuddy', model: 'hy4flash-free', reasoningEffort: null }) },
    llm: { listProviders: () => [{ id: 'qwen' }, { id: 'trae' }],
           listModels: async () => [{ id: 'a', inputModalities: ['text'] }, { id: 'b', inputModalities: ['text'] }] },
    ...overrides,
  }
  return {
    get(name) { return svc[name] },
    fiber: { entry: { options: { id: 'dsh-scene-router' } } },
    effect(fn) { if (typeof fn === 'function') fn(); return () => {} },
  }
}
function tmp() { return mkdtempSync(join(tmpdir(), 'quota-wiring-')) }
function seed(table = { code: [{ provider: 'qwen', model: 'a', reasoningEffort: null, limit: 2 },
                               { provider: 'trae', model: 'b', reasoningEffort: null, limit: 3 }] }) {
  return { byNs: {
    'dsh-scene-router': { base: { routeTable: { version: 1, routes: {
      code: { provider: 'old', model: 'old-m', reasoningEffort: null,
              fallbacks: [{ provider: 'workbuddy', model: 'hy4flash-free' }], requires: [] },
    } }, quotaTable: table }, user: {} },
    'subagent-model-selection-settings': { base: { allowedModels: [
      { provider: 'qwen', model: 'a' }, { provider: 'trae', model: 'b' },
      { provider: 'workbuddy', model: 'hy4flash-free' },
    ] }, user: {} },
  } }
}

test('轮换派活：按表选中当前模型，表 fallback 仍在决策里', async () => {
  const dir = tmp()
  const s = new FakeSettings(join(dir, 'p.json'), seed())
  const router = createRouter(makeCtx(s))
  const d = await router.routeAndCount({ scene: 'code' })
  assert.equal(d.subagent, true)
  assert.equal(d.route.provider, 'qwen')
  assert.equal(d.route.model, 'a')
  assert.equal(s.byNs['dsh-scene-router'].user.quotaState.code.used['qwen/a'], 1)
  // 覆盖只用于本次决策，不改写持久化 routeTable；账本记录的是最终决策路由。
  const rows = router.ledger.list()
  assert.equal(rows.at(-1).route.model, 'a', '账本记录本次选中模型')
  const dCmd = await router.handle({ rawInput: 'route code' })
  assert.match(dCmd.text, /old\/old-m/, '持久化路由表未被覆盖')
  const verify = await router.handle({ rawInput: 'verify code' })
  assert.match(verify.text, /fallback/, '表 fallback 原样保留')
  rmSync(dir, { recursive: true, force: true })
})

test('计数到 N 后下次前进到下一个模型', async () => {
  const dir = tmp()
  const s = new FakeSettings(join(dir, 'p.json'), seed())
  const router = createRouter(makeCtx(s))
  await router.routeAndCount({ scene: 'code' })  // qwen/a used=1
  const d2 = await router.routeAndCount({ scene: 'code' }) // used=2 达 N → 下次前进
  assert.equal(d2.route.model, 'a', '本次仍是 a（用满后才前进）')
  const d3 = await router.routeAndCount({ scene: 'code' })
  assert.equal(d3.route.model, 'b', '第三次前进到 b')
  assert.equal(s.byNs['dsh-scene-router'].user.quotaState.code.index, 1)
  rmSync(dir, { recursive: true, force: true })
})

test('循环回第一个：两个模型都到顶后回到 a', async () => {
  const dir = tmp()
  const s = new FakeSettings(join(dir, 'p.json'), seed({ code: [
    { provider: 'qwen', model: 'a', limit: 1 }, { provider: 'trae', model: 'b', limit: 1 },
  ] }))
  const router = createRouter(makeCtx(s))
  const seq = []
  for (let i = 0; i < 4; i++) seq.push((await router.routeAndCount({ scene: 'code' })).route.model)
  assert.deepEqual(seq, ['a', 'b', 'a', 'b'])
  rmSync(dir, { recursive: true, force: true })
})

test('循环回第一个后，该模型重新获得完整 N 次（不带着旧计数被跳过）', async () => {
  const dir = tmp()
  const s = new FakeSettings(join(dir, 'p.json'), seed({ code: [
    { provider: 'qwen', model: 'a', limit: 2 }, { provider: 'trae', model: 'b', limit: 2 },
  ] }))
  const router = createRouter(makeCtx(s))
  const seq = []
  for (let i = 0; i < 6; i++) seq.push((await router.routeAndCount({ scene: 'code' })).route.model)
  assert.deepEqual(seq, ['a', 'a', 'b', 'b', 'a', 'a'], '第二轮 a 仍有完整 2 次')
  rmSync(dir, { recursive: true, force: true })
})

test('每模型各自 N：B 用满前不因 A 的次数前进', async () => {
  const dir = tmp()
  const s = new FakeSettings(join(dir, 'p.json'), seed({ code: [
    { provider: 'qwen', model: 'a', limit: 1 }, { provider: 'trae', model: 'b', limit: 3 },
  ] }))
  const router = createRouter(makeCtx(s))
  await router.routeAndCount({ scene: 'code' }) // a
  const b1 = await router.routeAndCount({ scene: 'code' })
  const b2 = await router.routeAndCount({ scene: 'code' })
  assert.equal(b1.route.model, 'b')
  assert.equal(b2.route.model, 'b', 'B 限 3 次，第 2 次仍 b')
  rmSync(dir, { recursive: true, force: true })
})

test('失败不重复计：decision.subagent=false（主模型路线）不写 used', async () => {
  const dir = tmp()
  const s = new FakeSettings(join(dir, 'p.json'), seed())
  const router = createRouter(makeCtx(s))
  // 让 verify 判 fallback-to-main：allowedModels 清空 → tool 走 fallback → subagent=false
  s.byNs['subagent-model-selection-settings'].base.allowedModels = []
  const d = await router.routeAndCount({ scene: 'code' })
  assert.equal(d.subagent, false)
  assert.equal(s.byNs['dsh-scene-router'].user.quotaState?.code?.used?.['qwen/a'], undefined, '失败不计')
  rmSync(dir, { recursive: true, force: true })
})

test('没配轮换的场景走老路：路由与不装 quota 时逐字段一致', async () => {
  const dir = tmp()
  const base = seed()
  delete base.byNs['dsh-scene-router'].base.quotaTable   // 两路都不配轮换，才是公平对照
  const s = new FakeSettings(join(dir, 'p.json'), { byNs: JSON.parse(JSON.stringify(base.byNs)) })
  const s2 = new FakeSettings(join(dir, 'p2.json'), { byNs: JSON.parse(JSON.stringify(base.byNs)) })
  const withQuota = createRouter(makeCtx(s))
  const noQuota = createRouter(makeCtx(s2))
  const a = await withQuota.routeAndCount({ scene: 'code' })
  const b = await noQuota.routeAndCount({ scene: 'code' })
  // old-m 不在 allowedModels，按现有决策链退回主模型；关键是两路完全一致。
  assert.equal(a.route.model, b.route.model, '与无 quota 的路由模型完全一致')
  assert.deepEqual(a.route, b.route, '未配轮换逐字段走老路')
  assert.equal(s.byNs['dsh-scene-router'].user.quotaState, undefined, '未配轮换不写配额运行态')
  rmSync(dir, { recursive: true, force: true })
})

test('冲突重试：状态写入遇一次 SETTINGS_CONFLICT 仍成功', async () => {
  const dir = tmp()
  const s = new FakeSettings(join(dir, 'p.json'), seed())
  const orig = s.update.bind(s)
  let calls = 0
  s.update = async (...args) => {
    calls++
    if (calls === 1) { s.revision++; const e = new Error('stale'); e.code = 'SETTINGS_CONFLICT'; throw e }
    return orig(...args)
  }
  const router = createRouter(makeCtx(s))
  const d = await router.routeAndCount({ scene: 'code' })
  assert.equal(d.subagent, true)
  assert.ok(calls >= 2, '至少重试一次')
  rmSync(dir, { recursive: true, force: true })
})

test('账本多记一行：本次用了哪个模型 / 第几次', async () => {
  const dir = tmp()
  const s = new FakeSettings(join(dir, 'p.json'), seed())
  const router = createRouter(makeCtx(s))
  await router.routeAndCount({ scene: 'code' })
  const r = await router.handle({ rawInput: 'ledger' })
  assert.equal(r.kind, 'success')
  assert.match(r.text, /配额/)
  assert.match(r.text, /qwen\/a/)
  rmSync(dir, { recursive: true, force: true })
})

test('真机回归：宿主只认 include 树下的插件条目，不得向未声明的命名空间写入', async () => {
  const dir = tmp()
  const s = new FakeSettings(join(dir, 'p.json'), seed())
  const seen = []
  const orig = s.update.bind(s)
  s.update = async (ns, ...rest) => { seen.push(ns); return orig(ns, ...rest) }
  const router = createRouter(makeCtx(s))
  const d = await router.routeAndCount({ scene: 'code' })
  assert.equal(d.subagent, true)
  assert.ok(seen.length > 0, '确有写入')
  for (const ns of seen) assert.ok(!ns.includes(':quota'), '不写未声明的 :quota 命名空间，实际写了 ' + ns)
  assert.equal(s.byNs['dsh-scene-router'].user.quotaState.code.used['qwen/a'], 1, '配额运行态落主命名空间')
  assert.equal(s.byNs['dsh-scene-router'].base.routeTable.routes.code.model, 'old-m', '路由表未被配额写入覆盖')
  rmSync(dir, { recursive: true, force: true })
})
