/**
 * Task 3 接线测试：面板 accessor / 守卫实时读 settings / apply 启动服务容错。
 * 用内存 FakeSettings（命名空间 byNs[ns]={base,user}，update 合并进 user），
 * 覆盖 panelAccessors().getConfig/getModels/saveConfig、isGuardEnabled 实时性，
 * 以及 apply 在 createPanelServer reject（端口占用）时不拖垮 profile。
 *
 * 本仓库未安装 @deepseek-ai/schemastery，且要精确制造 createPanelServer 的
 * Promise rejection，因此用 node:module 的 registerHooks 做两处最小 stub：
 *  - '@deepseek-ai/schemastery'：仅让 lib/index.js 的 Config 声明能加载；
 *  - './server.js'（仅当父模块是 lib/index.js）：返回 reject 的 createPanelServer，
 *    并把它收到的参数记到 globalThis.__panelServerCalls 供断言。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { createRouter } from '../lib/runtime.js'

const enc = (s) => 'data:text/javascript,' + encodeURIComponent(s)
const SCHEM_URL = enc("const mk=(tag)=>{const o={tag,volatile(){o.tag=tag+':volatile';return o},default(){return this},optional(){return this}};return o}; export default {object:(fields)=>({...fields,__fields:fields}),any:()=>mk('any'),boolean:()=>mk('boolean'),string:()=>mk('string'),number:()=>mk('number')}")
const SERVER_URL = enc("export async function createPanelServer(opts){globalThis.__panelServerCalls=(globalThis.__panelServerCalls||[]).concat([opts]); throw new Error('stub: port 17866 in use')}")
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@deepseek-ai/schemastery') return { url: SCHEM_URL, shortCircuit: true }
    if (specifier === './server.js' && String(context.parentURL).includes('/lib/index.js')) {
      return { url: SERVER_URL, shortCircuit: true }
    }
    return nextResolve(specifier, context)
  },
})
const { apply, Config } = await import('../lib/index.js')

const NS = 'dsh-scene-router'

function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) }
function merge(under, over) {
  if (!isObj(under) || !isObj(over)) return over
  const out = { ...under }
  for (const [k, v] of Object.entries(over)) out[k] = merge(out[k], v)
  return out
}
class FakeSettings {
  constructor(seed = {}) { this.byNs = JSON.parse(JSON.stringify(seed.byNs ?? {})); this.revision = 0 }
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
  }
}
function seed() {
  return { byNs: {
    [NS]: { base: {}, user: {
      routeTable: { version: 1, routes: { code: { provider: 'qwen', model: 'm1', reasoningEffort: null, fallbacks: [], requires: [] } } },
      guardEnabled: true,
      quotaTable: { code: [{ provider: 'qwen', model: 'm1', limit: 2 }] },
      quotaState: { code: { index: 1, used: { 'qwen/m1': 1 } } },
    } },
  } }
}
function makeCtx(settings, overrides = {}) {
  const warns = []
  const svc = {
    settings,
    commands: { register() {} },
    systemPrompt: { section() {}, getSectionOrder: () => 100 },
    tools: { register() {}, guard() {} },
    agentDefaultModel: { currentSelection: () => ({ provider: 'workbuddy', model: 'hy4flash-free', reasoningEffort: null }) },
    llm: {
      listProviders: () => [{ id: 'qwen' }, { id: 'trae' }],
      listModels: async () => [{ id: 'm1' }, { id: 'm2' }],
    },
    ...overrides,
  }
  const ctx = {
    get(name) {
      if (name === 'logger') return { warn: (...a) => warns.push(a) }
      return svc[name]
    },
    fiber: { entry: { options: { id: NS } } },
    effect(fn) { if (typeof fn === 'function') fn(); return () => {} },
  }
  ctx.__warns = warns
  return ctx
}

test('panelAccessors().getConfig 读到 routeTable/quotaTable/guardEnabled 三块', async () => {
  const router = createRouter(makeCtx(new FakeSettings(seed())))
  const cfg = await router.panelAccessors().getConfig()
  assert.equal(cfg.routeTable.routes.code.model, 'm1')
  assert.equal(cfg.quotaTable.code[0].limit, 2)
  assert.equal(cfg.guardEnabled, true)
  assert.equal('quotaState' in cfg, false, '配置快照不带运行态')
})

test('panelAccessors().saveConfig 写回三块且不碰 quotaState', async () => {
  const settings = new FakeSettings(seed())
  const router = createRouter(makeCtx(settings))
  const beforeState = JSON.parse(JSON.stringify(settings.byNs[NS].user.quotaState))
  await router.panelAccessors().saveConfig({
    routeTable: { version: 1, routes: { code: { provider: 'trae', model: 'm2' } } },
    quotaTable: { code: [{ provider: 'trae', model: 'm2', limit: 3 }] },
    guardEnabled: false,
  })
  const nsUser = settings.byNs[NS].user
  const qUser = settings.byNs[NS].user
  assert.equal(nsUser.routeTable.routes.code.model, 'm2')
  assert.equal(nsUser.guardEnabled, false)
  assert.equal(qUser.quotaTable.code[0].limit, 3)
  assert.deepEqual(qUser.quotaState, beforeState, 'quotaState 绝不能被配置写入覆盖')
})

test('panelAccessors().getModels 从 llm 汇总 provider/model；读不到回 [] 且不 throw', async () => {
  const router = createRouter(makeCtx(new FakeSettings(seed())))
  const models = await router.panelAccessors().getModels()
  assert.deepEqual(models.sort(), ['qwen/m1', 'qwen/m2', 'trae/m1', 'trae/m2'])
  const badCtx = makeCtx(new FakeSettings(seed()))
  badCtx.get = (name) => { if (name === 'settings') return new FakeSettings(seed()); throw new Error('boom ' + name) }
  const badModels = await createRouter(badCtx).panelAccessors().getModels()
  assert.deepEqual(badModels, [], 'llm 缺失/异常一律回空数组')
})

test('isGuardEnabled 每次从 settings 实时读，改完立刻变化', () => {
  const settings = new FakeSettings(seed())
  const router = createRouter(makeCtx(settings))
  assert.equal(router.isGuardEnabled(), true)
  settings.byNs[NS].user.guardEnabled = false
  assert.equal(router.isGuardEnabled(), false, '面板关掉后下次读到 false')
  settings.byNs[NS].user.guardEnabled = true
  assert.equal(router.isGuardEnabled(), true, '面板再打开后读到 true')
})

test('apply 在 createPanelServer reject（端口占用）时不抛、best-effort warn，且传好 accessor', async () => {
  globalThis.__panelServerCalls = []
  const ctx = makeCtx(new FakeSettings(seed()))
  assert.doesNotThrow(() => apply(ctx, { guardEnabled: true }), 'apply 不因端口占用抛同步异常')
  assert.equal(globalThis.__panelServerCalls.length, 1, 'apply 调用了 createPanelServer 一次')
  const opts = globalThis.__panelServerCalls[0]
  assert.equal(opts.port, 17866)
  assert.equal(opts.host, '127.0.0.1')
  for (const k of ['getConfig', 'getModels', 'saveConfig']) assert.equal(typeof opts[k], 'function', k + ' 是函数')
  // 让 Promise rejection 的 .catch 微任务跑完，确认被吞掉且 warn，不产生 unhandled rejection
  await new Promise(r => setTimeout(r, 0))
  assert.ok(ctx.__warns.length > 0, '端口占用应 warn 而非拖垮 profile')
})

test('真机回归：mount 时 settings 服务未就绪（undefined）不得被永久缓存，之后仍读到真实表', async () => {
  const settings = new FakeSettings(seed())
  const ctx = makeCtx(settings)
  const inner = ctx.get.bind(ctx)
  let ready = false
  ctx.get = (name) => { if (name === 'settings') return ready ? settings : undefined; return inner(name) }
  const router = createRouter(ctx) // 创建时宿主 settings 服务尚未 ACTIVE
  ready = true                    // 之后才就绪
  assert.equal(router.readTable().routes.code.model, 'm1', '不能把 mount 时拿到的 undefined 永久缓存')
  const cfg = await router.panelAccessors().getConfig()
  assert.equal(cfg.routeTable.routes.code.model, 'm1')
  assert.equal(cfg.quotaTable.code[0].limit, 2)
  assert.equal(cfg.guardEnabled, true)
})

test('getModels 在 llm.listModels 因缺凭据返回空时，从 settings 的 llm-pi-ai providers 兜底', async () => {
  const s = new FakeSettings({ byNs: {
    [NS]: { base: {}, user: {} },
    'llm-pi-ai': { base: {}, user: { providers: {
      qwen: { models: [{ id: 'm1' }, { id: 'm2' }] },
      magpie: { models: [{ id: 'qwenwork/frontier-1' }] },
    } } },
  } })
  const ctx = makeCtx(s, { llm: { listProviders: () => [{ id: 'qwen' }, { id: 'magpie' }], listModels: async () => [] } })
  const models = await createRouter(ctx).panelAccessors().getModels()
  assert.deepEqual(models.sort(), ['magpie/qwenwork/frontier-1', 'qwen/m1', 'qwen/m2'])
})

test('真机回归：guardEnabled 必须在入口 Config 声明为 volatile（否则宿主 settings.update 抛 "Config field ... is not volatile"，面板保存 500）', () => {
  const declared = Config?.__fields?.guardEnabled?.tag
  assert.equal(declared, 'boolean:volatile', 'guardEnabled 声明为 ' + declared + '，宿主会拒写')
})

test('真机回归：saveConfig 三块必须合成一次 update，宿主拒写时不得留下半截配置', async () => {
  const settings = new FakeSettings(seed())
  const calls = []
  const orig = settings.update.bind(settings)
  settings.update = (ns, patch, rev) => { calls.push({ ns, keys: Object.keys(patch ?? {}).sort() }); return orig(ns, patch, rev) }
  const router = createRouter(makeCtx(settings))
  await router.panelAccessors().saveConfig({
    routeTable: { version: 1, routes: { code: { provider: 'trae', model: 'm2' } } },
    quotaTable: { code: [{ provider: 'trae', model: 'm2', limit: 3 }] },
    guardEnabled: false,
  })
  assert.equal(calls.length, 1, '三块必须一次写入；分三次写会在第三块被宿主拒写时留下半截配置，实际写了 ' + calls.length + ' 次')
  assert.deepEqual(calls[0].keys, ['guardEnabled', 'quotaTable', 'routeTable'])

  const failing = new FakeSettings(seed())
  const before = JSON.stringify(failing.byNs[NS])
  failing.update = async () => { throw new Error('Config field "guardEnabled" is not volatile') }
  const r2 = createRouter(makeCtx(failing))
  await assert.rejects(() => r2.panelAccessors().saveConfig({
    routeTable: { version: 1, routes: { code: { provider: 'trae', model: 'm2' } } },
    quotaTable: { code: [{ provider: 'trae', model: 'm2', limit: 3 }] },
    guardEnabled: true,
  }))
  assert.equal(JSON.stringify(failing.byNs[NS]), before, '保存失败时配置必须原样，不能半截写入')
})
