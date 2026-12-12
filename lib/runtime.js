/** 宿主无关的接线逻辑（P1–P6）；settings 描述符由宿主注入。 */
import { renderStatus } from './render.js'
import { routeFor } from './route-for.js'
import { tableFromDescriptor, tablePatch, retryOnConflict } from './table-store.js'
import { verifyRoute } from './verify.js'
import { routeToolValue } from './tool.js'
import { toolDefinition, TOOL_NAME } from './tool-host.js'
import { skillText } from './skill.js'
import { unionAllowedModels } from './policy.js'
import { getScene } from './scenes.js'
import { decideFromValue, failureDecision, classifyFailure } from './decision.js'
import { createHighImpactGuard } from './guard.js'
import { createLedger, formatLedger } from './ledger.js'
import { normalizeRouteTable } from './routes.js'
import { modelKey, chooseModel, advanceQuotaState, quotaOverrideRow,
  quotaTableFromDescriptor, quotaStateFromDescriptor, quotaPatch } from './quota.js'

const FALLBACK_NS = 'dsh-scene-router'
// 真机回归：宿主 settings.update(ns) 只认 include 树下真实存在的插件条目（configEditor.entries()），
// 未声明的 `dsh-scene-router:quota` 会抛 `No configurable plugin entry "dsh-scene-router:quota"`（面板保存 500）。
// 配额配置 quotaTable 与运行态 quotaState 因此与 routeTable 同住主命名空间，靠「按键分开写」互不覆盖。
const POLICY_NS = 'subagent-model-selection-settings'

function namespaceOf(ctx) { return ctx?.fiber?.entry?.options?.id || FALLBACK_NS }

function descriptorIn(settings, ns) {
  try {
    const list = typeof settings?.describe === 'function' ? settings.describe() : []
    return Array.isArray(list) ? (list.find(d => d && d.ns === ns) || null) : null
  } catch { return null }
}
const descriptorFor = (settings, ns) => descriptorIn(settings, ns)

function readAllowedModels(settings) {
  const d = descriptorIn(settings, POLICY_NS)
  const v = d?.value ?? d
  const list = v?.allowedModels
  return Array.isArray(list) ? list : null
}

const PI_AI_NS = 'llm-pi-ai'

/**
 * 从 settings 的 llm-pi-ai providers 读模型目录。
 * 真机回归：provider 用 apiKeyEnv 而环境变量没设时，宿主 adapter 在 MISSING_CREDENTIAL 直接 return []，
 * 于是 llm.listModels() 全空、面板模型下拉空白；settings 里的配置目录是可靠兜底。
 */
function modelsFromSettings(settings) {
  const out = []
  try {
    const d = descriptorIn(settings, PI_AI_NS)
    const provs = d?.value?.providers ?? d?.providers
    if (!provs || typeof provs !== 'object') return out
    for (const [pid, p] of Object.entries(provs)) {
      if (!pid) continue
      for (const m of (p?.models ?? [])) {
        const mid = m && (m.id ?? m.name)
        if (mid) out.push(pid + '/' + mid)
      }
    }
  } catch {}
  return out
}

function currentMain(ctx) {
  try {
    const svc = ctx.get('agentDefaultModel')
    const sel = typeof svc?.currentSelection === 'function' ? svc.currentSelection() : null
    if (sel && (sel.provider || sel.model)) {
      return { provider: sel.provider ?? null, model: sel.model ?? null, reasoningEffort: sel.reasoningEffort ?? null }
    }
  } catch {}
  return { provider: null, model: null, reasoningEffort: null }
}

async function readCatalog(ctx) {
  let llm
  try { llm = ctx.get('llm') } catch { llm = null }
  const providers = (llm && typeof llm.listProviders === 'function') ? (llm.listProviders() || []) : []
  const models = {}
  for (const p of providers) {
    try { models[p.id] = llm && typeof llm.listModels === 'function' ? (await llm.listModels(p.id)) : [] }
    catch { models[p.id] = [] }
  }
  return { providers, models }
}

/** 守卫拿不到场景标签；只从 agent 上 best-effort 解析，解析不出就不拦。 */
export function sceneFromExecution(exec) {
  const opts = exec?.agent?.options ?? {}
  for (const k of ['scene', 'sceneId', 'routeScene']) {
    if (typeof opts[k] === 'string' && opts[k]) return opts[k]
  }
  const labels = exec?.agent?.labels ?? exec?.agent?.metadata?.labels
  if (Array.isArray(labels)) {
    const hit = labels.find(l => typeof l === 'string' && /^scene[:=]/.test(l))
    if (hit) return hit.replace(/^scene[:=]/, '')
  }
  if (typeof exec?.agent?.scene === 'string') return exec.agent.scene
  return undefined
}

function formatRoute(result, scene) {
  if (result.unknown) return 'scene "' + scene + '": unknown — stays on the main model; please clarify the scene.'
  const r = result.route || {}
  const loc = (r.provider || r.model) ? ((r.provider || '?') + '/' + (r.model || '?')) : 'main model (unfilled)'
  const effort = r.reasoningEffort ? (' · ' + r.reasoningEffort) : ''
  const lines = ['scene "' + scene + '": ' + loc + effort, 'reason: ' + result.reason]
  if (result.hintToFill) lines.push('hint: fill this scene in the route table (模型栏由主人填写).')
  return lines.join('\n')
}

function formatVerify(scene, resolved, check) {
  const r = resolved.route || {}
  const loc = (r.provider || r.model) ? ((r.provider || '?') + '/' + (r.model || '?')) : 'main model (unfilled)'
  const lines = ['verify "' + scene + '": verdict=' + check.verdict + ' · route=' + loc]
  for (const c of check.checks) lines.push('  - ' + c.name + ': ' + c.status + ' — ' + c.detail)
  return lines.join('\n')
}

export function createRouter(ctx) {
  // 真机回归：mount 时宿主 settings 服务可能尚未 ACTIVE（SettingsForms static inject = ['configEditor','profileContext']，
  // cordis 严格 get 返回 undefined）。曾被闭包永久缓存，导致所有描述子读取永远为空表、面板显示空路由表。
  // 因此每次现取，绝不缓存。
  const settingsNow = () => { try { return ctx.get('settings') ?? null } catch { return null } }
  const ns = namespaceOf(ctx)
  const ledger = createLedger()

  const readTable = () => tableFromDescriptor(descriptorFor(settingsNow(), ns))
  const saveTable = (table) => retryOnConflict(async () => {
    const d = descriptorFor(settingsNow(), ns)
    return settingsNow().update(ns, tablePatch(table), d?.revision ?? 0)
  }, 3)

  // 配额配置与运行态同住主命名空间但按键分开写（quotaPatch 只带本次要改的键），互不覆盖；读失败一律当没配。
  const readQuotaTable = () => quotaTableFromDescriptor(descriptorFor(settingsNow(), ns))
  const readQuotaState = () => quotaStateFromDescriptor(descriptorFor(settingsNow(), ns))
  const saveQuotaPatch = (patch) => retryOnConflict(async () => {
    const d = descriptorFor(settingsNow(), ns)
    return settingsNow().update(ns, quotaPatch(patch), d?.revision ?? 0)
  }, 3)

  // 面板接线：守卫开关每次从 settings 实时读（面板改完下次生效）；
  // 描述子缺失时退回 mount 显式开启（兼容宿主 mount 入参契约），但描述子一旦有该字段就以它为准。
  let mountGuardOverride = false
  const isGuardEnabled = () => {
    try {
      const d = descriptorFor(settingsNow(), ns)
      const v = d?.value ?? d
      if (v && typeof v === 'object' && Object.prototype.hasOwnProperty.call(v, 'guardEnabled')) {
        return v.guardEnabled === true
      }
    } catch {}
    return mountGuardOverride === true
  }

  const getConfig = async () => ({
    routeTable: readTable(),
    quotaTable: readQuotaTable(),
    guardEnabled: isGuardEnabled(),
  })

  const getModels = async () => {
    const out = new Set()
    try {
      const { providers, models } = await readCatalog(ctx)
      for (const p of providers || []) {
        const pid = p && (p.id ?? p.name)
        if (!pid) continue
        for (const m of (models?.[pid] || [])) {
          const mid = m && (m.id ?? m.name)
          if (mid) out.add(pid + '/' + mid)
        }
      }
    } catch {}
    // 兜底：llm 列表为空（缺凭据）时用 settings 里配置的真实目录补齐。
    try { for (const key of modelsFromSettings(settingsNow())) out.add(key) } catch {}
    return [...out]
  }

  const saveConfig = async ({ routeTable, quotaTable, guardEnabled } = {}) => {
    // 三块合成一次 update：真机回归——分三次写时，若后一块被宿主拒写（如某字段非 volatile），
    // 前几块已经落盘，面板会留下半截配置。只有一块要改时也照样只写这一块（其余键交给宿主 mergeLayers，不覆盖）。
    // 只写配置，绝不写 quotaState。
    const patch = {}
    if (routeTable !== undefined) Object.assign(patch, tablePatch(routeTable))
    if (quotaTable !== undefined) Object.assign(patch, quotaPatch({ table: quotaTable }))
    if (guardEnabled !== undefined) patch.guardEnabled = guardEnabled === true
    if (Object.keys(patch).length === 0) return { ok: true }
    await retryOnConflict(async () => {
      const d = descriptorFor(settingsNow(), ns)
      return settingsNow().update(ns, patch, d?.revision ?? 0)
    }, 3)
    return { ok: true }
  }

  const panelAccessors = () => ({ getConfig, getModels, saveConfig })

  const syncPolicy = async () => {
    const d = descriptorIn(settingsNow(), POLICY_NS)
    const { allowedModels, changed } = unionAllowedModels(readAllowedModels(settingsNow()), readTable())
    if (!changed) return { ok: true, changed: false }
    try {
      await retryOnConflict(() => settingsNow().update(POLICY_NS, { allowedModels }, d?.revision ?? 0), 3)
      return { ok: true, changed: true }
    } catch (e) {
      return { ok: false, changed: false, error: e?.message ?? String(e) }
    }
  }

  /**
   * 派活算路由：有配额轮换先按状态挑当前模型，覆盖表行主模型（fallback/requires 原样保留），
   * 再走原决策链；仅 subagent 路线成功后提交计数。没配轮换的场景完全走老路。
   */
  const routeAndCount = async ({ scene } = {}) => {
    await syncPolicy()
    const table = readTable()
    const main = currentMain(ctx)
    const catalog = await readCatalog(ctx)
    const allowedModels = readAllowedModels(settingsNow())
    const qTable = readQuotaTable()
    const qState = readQuotaState()
    const chosen = scene && qTable[scene] ? chooseModel({ entry: qTable[scene], sceneState: qState[scene] }) : null

    if (!chosen) {
      const value = routeToolValue({ scene, table, main, catalog, allowedModels })
      const decision = decideFromValue({ value, scene, trigger: '主模型判定' })
      decision.value = value // 工具出口需要原始 value 里的 fallback/checks
      ledger.record({ task: '派活', scene, route: decision.route, trigger: decision.trigger, reason: decision.reason })
      return decision
    }

    // 用轮换选中的模型覆盖表行（不走 explicit：explicit 命中会清空 fallbacks，破坏失败接手）。
    const rotated = normalizeRouteTable({
      version: table.version,
      routes: { ...table.routes, [scene]: quotaOverrideRow({ row: table.routes[scene], chosen }) },
    })
    const value = routeToolValue({ scene, table: rotated, main, catalog, allowedModels })
    const decision = decideFromValue({ value, scene, trigger: '配额轮换' })

    if (decision.subagent) {
      // 关键：以 chosen.used 为基础，不能用原始 qState[scene].used——循环回第一个时它带旧计数。
      const used = advanceQuotaState({ sceneState: qState[scene], chosen })
      const next = { ...qState, [scene]: used }
      try {
        await saveQuotaPatch({ state: next })
      } catch (e) {
        // 写失败降级：决策仍生效，如实提示；不乱换模型、不重复计数。
        decision.quotaWarning = '配额状态写入失败：' + (e?.message ?? String(e))
      }
    }

    decision.value = value // 工具出口需要原始 value 里的 fallback/checks
    ledger.record({ task: '派活', scene, route: decision.route, trigger: '配额轮换', reason: decision.reason,
      quotaInfo: { model: modelKey(chosen),
        count: (readQuotaState()[scene]?.used?.[modelKey(chosen)]) ?? null } })
    return decision
  }

  const toolExecute = async (args) => {
    try {
      const decision = await routeAndCount({ scene: args?.scene })
      // route_for 工具形状保持兼容（provider/model/reasoningEffort/fallback/reason/unknown）
      return { provider: decision.route?.provider ?? null, model: decision.route?.model ?? null,
        reasoningEffort: decision.route?.reasoningEffort ?? null,
        fallback: decision.value?.fallback ?? null,
        reason: decision.reason, unknown: decision.unknown }
    } catch (e) {
      return { provider: null, model: null, reasoningEffort: null, fallback: null,
        unknown: true, reason: 'error: ' + (e?.message ?? String(e)) }
    }
  }

  const handler = async (invocation) => {
    try {
      const sync = await syncPolicy()
      const note = sync.ok ? '' : '\npolicy-sync warning: ' + (sync.error ?? 'unknown') + '; please add these models to subagent allowedModels manually.'
      const raw = String(invocation?.rawInput ?? '').trim()
      const [sub, arg] = raw.split(/\s+/)
      if (!sub || sub === 'status' || sub === 'help') {
        return { kind: 'success', text: renderStatus({ table: readTable(), catalog: await readCatalog(ctx) }) + note }
      }
      if (sub === 'init') {
        await saveTable(readTable())
        return { kind: 'success', text: 'route table initialized/saved (模型栏仍留空).' + note }
      }
      if (sub === 'route') {
        if (!arg) return { kind: 'error', text: 'usage: /scene-router route <scene>' }
        const result = routeFor({ scene: arg, table: readTable(), main: currentMain(ctx) })
        return { kind: 'success', text: formatRoute(result, arg) + note }
      }
      if (sub === 'verify') {
        if (!arg) return { kind: 'error', text: 'usage: /scene-router verify <scene>' }
        const table = readTable()
        const resolved = routeFor({ scene: arg, table, main: currentMain(ctx) })
        const check = verifyRoute({ route: resolved.route, catalog: await readCatalog(ctx),
          allowedModels: readAllowedModels(settingsNow()),
          requires: table?.routes?.[arg]?.requires ?? getScene(arg)?.requires ?? [] })
        return { kind: 'success', text: formatVerify(arg, resolved, check) + note }
      }
      if (sub === 'ledger') {
        return { kind: 'success', text: formatLedger(ledger.list()) + note }
      }
      if (sub === 'set') {
        const parts = raw.split(/\s+/)
        const [, target, provider, model, effort] = parts
        if (!target || !provider || !model) return { kind: 'error', text: 'usage: /scene-router set <scene> <provider> <model> [effort]' }
        if (!getScene(target)) return { kind: 'error', text: 'unknown scene: ' + target }
        const t = readTable()
        t.routes[target] = { provider, model, reasoningEffort: effort || null,
          fallbacks: [...(t.routes[target]?.fallbacks ?? [])], requires: [...getScene(target).requires] }
        await saveTable(t)
        await syncPolicy()
        return { kind: 'success', text: 'set ' + target + ' → ' + provider + '/' + model + (effort ? ' · ' + effort : '') + note }
      }
      if (sub === 'unset') {
        if (!arg || !getScene(arg)) return { kind: 'error', text: 'usage: /scene-router unset <scene>' }
        const t = readTable()
        t.routes[arg] = { provider: null, model: null, reasoningEffort: null, fallbacks: [], requires: [...getScene(arg).requires] }
        await saveTable(t)
        return { kind: 'success', text: 'unset ' + arg + ' → main model' + note }
      }
      return { kind: 'error', text: 'usage: /scene-router status | init | route <scene> | verify <scene> | ledger | set <scene> <provider> <model> [effort] | unset <scene>' }
    } catch (err) {
      return { kind: 'error', text: 'scene-router error: ' + (err?.message ?? String(err)) }
    }
  }

  const mount = (config) => {
    mountGuardOverride = config?.guardEnabled === true
    // 真机回归：某些 profile 里 commands 服务可能缺失；与 tools/systemPrompt 一样静默降级，
    // 绝不让单个出口缺失拖垮整个插件启动（曾导致隔离档 AggregateError）。
    try {
      const commands = ctx.get('commands')
      if (commands && typeof commands.register === 'function') {
        ctx.effect(() => commands.register({
          name: 'scene-router',
          description: '查看场景模型路由表状态、目录核验、生效路由与分派账本（模型栏留空由主人填写）',
          handler,
        }), 'dsh-scene-router: command')
      }
    } catch {}

    try {
      const tools = ctx.get('tools')
      ctx.effect(() => tools.register(toolDefinition({ execute: toolExecute })), 'dsh-scene-router: route_for tool')
      // P5 高影响闸：以 settings 实时值为准（面板改完下次 mount 即生效）；
      // 描述子缺失时退回 mount 显式开启。宿主 tools.guard() 是全局的，避免误伤。
      if (isGuardEnabled() === true && typeof tools.guard === 'function') {
        ctx.effect(() => tools.guard(createHighImpactGuard({ sceneOf: sceneFromExecution })),
          'dsh-scene-router: high-impact guard')
      }
    } catch {}

    try {
      const sp = ctx.get('systemPrompt')
      ctx.effect(() => sp.section({
        name: 'dsh-scene-router:skill',
        order: typeof sp.getSectionOrder === 'function' ? sp.getSectionOrder('SCENE_ROUTER_SKILL') : 100,
        text: () => skillText({ table: readTable() }),
      }), 'dsh-scene-router: skill')
    } catch {}
  }

  return { readTable, saveTable, syncPolicy, handle: handler, mount,
    ledger, routeAndCount, dispatchDecision: decideFromValue, failureDecision, classifyFailure, sceneFromExecution,
    panelAccessors, isGuardEnabled }
}
