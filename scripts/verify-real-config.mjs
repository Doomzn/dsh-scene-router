/**
 * 真机配置数据驱动验证（非 DSH 实例挂载）。
 * 读插件真实路由表 + desktop 真实 provider 目录/allowedModels，
 * 用插件真实 lib 跑 11 场景 + 白名单并入预演。
 */
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { routeToolValue } from '../lib/tool.js'
import { verifyRoute } from '../lib/verify.js'
import { unionAllowedModels, collectTableModels } from '../lib/policy.js'
import { SCENE_IDS } from '../lib/scenes.js'
import { normalizeRouteTable } from '../lib/routes.js'

const __dir = dirname(fileURLToPath(import.meta.url))
const require = createRequire('D:/DSHData/profiles/desktop/package.json')
const YAML = require('js-yaml')

const PLUGIN_PATCH = resolve(__dir, '../cordis.patch.yml')
const DESKTOP_PATCH = 'D:/DSHData/profiles/desktop/cordis.patch.yml'
const plugin = YAML.load(readFileSync(PLUGIN_PATCH, 'utf8'))
const desktop = YAML.load(readFileSync(DESKTOP_PATCH, 'utf8'))

// 组合层默认表
const entry = plugin.find(e => e && e.id === 'dsh-scene-router' && e.config && e.config.routeTable)
const table = normalizeRouteTable(entry.config.routeTable)

// 真实 provider 目录：llm-pi-ai.providers + dsh-connect-workbuddy.lastCatalog
const llmEntry = desktop.find(e => e && e.id === 'llm-pi-ai' && e.config && e.config.providers)
const providers = llmEntry ? llmEntry.config.providers : {}
const catalog = { providers: [], models: {} }
for (const [id, cfg] of Object.entries(providers)) {
  catalog.providers.push({ id, name: cfg.displayName || id })
  catalog.models[id] = (cfg.models || []).map(m => ({
    id: m.id,
    inputModalities: (m.input || []).slice(),
  }))
}
// workbuddy 模型来自连接插件的 lastCatalog
const wbEntry = desktop.find(e => e && e.id === 'dsh-connect-workbuddy' && e.config && e.config.regions)
if (wbEntry) {
  for (const region of Object.values(wbEntry.config.regions)) {
    const list = (region && region.lastCatalog) || []
    if (!list.length) continue
    if (!catalog.providers.some(p => p.id === 'workbuddy')) catalog.providers.push({ id: 'workbuddy', name: 'WorkBuddy' })
    catalog.models.workbuddy = (catalog.models.workbuddy || []).concat(list.map(m => ({
      id: m.id,
      inputModalities: m.supportsImages ? ['text', 'image'] : ['text'],
    })))
  }
}

// 真实 allowedModels（并入前）
const policyEntry = desktop.find(e => e && e.id === 'subagent-model-selection-settings' && e.config)
const allowedModels = (policyEntry && policyEntry.config.allowedModels) || []
// 真实运行时：syncPolicy 先把表引用并入白名单，再用并入后的白名单算路由
const effectiveAllowed = unionAllowedModels(allowedModels, table).allowedModels

const main = { provider: 'workbuddy', model: 'hy4flash-free', reasoningEffort: null }

let ok = 0, fallback = 0, mainOnly = 0
const rows = []
for (const scene of SCENE_IDS) {
  const value = routeToolValue({ scene, table, main, catalog, allowedModels: effectiveAllowed })
  const check = verifyRoute({ route: (value.provider || value.model) ? value : null, catalog, allowedModels,
    requires: getRequires(scene) })
  if (value.reason && /main-only|blank/.test(value.reason)) mainOnly++
  else if (value.reason && /fallback-to-main/.test(value.reason)) fallback++
  else ok++
  rows.push({ scene, provider: value.provider, model: value.model,
    reason: value.reason, verdict: check.verdict })
}
function getRequires(s) { const m = { 'local-docs':['long-context'], office:['tools'], 'data-analysis':['tools','code-exec'], code:['code'], architecture:['strong-reasoning'], vision:['image-input'], cad:['tools','long-context'], research:['search','long-context'], web:['tools'], writing:['long-form'], general:[] }; return m[s] || [] }

// 白名单并入预演：表里 subagent 路线引用但当前不在 allowedModels 的
const union = unionAllowedModels(allowedModels, table)
const toAdd = union.allowedModels.slice(allowedModels.length)

console.log('=== 真实配置驱动的 11 场景路由验证 ===')
console.log('provider 目录: ' + catalog.providers.map(p=>p.id).join(', '))
console.log('allowedModels 现有 ' + allowedModels.length + ' 项')
console.log('场景'.padEnd(16) + 'provider/model'.padEnd(36) + '结果')
for (const r of rows) {
  const loc = (r.provider || r.model) ? (r.provider + '/' + r.model) : 'main'
  console.log(r.scene.padEnd(16) + String(loc).padEnd(36) + r.reason)
}
console.log('\n=== 白名单并入预演 ===')
console.log('表引用需并入: ' + (toAdd.length ? toAdd.map(r=>r.provider+'/'+r.model).join(', ') : '(无，全部已在)'))
console.log('\n=== 汇总 ===')
console.log('ok=' + ok + ' fallback-to-main=' + fallback + ' main-only/blank=' + mainOnly + ' total=' + rows.length)

// 断言：11 场景都有结果；表引用模型全在 provider 目录；需并入项被识别
const assert = (cond, msg) => { if (!cond) { console.error('FAIL: ' + msg); process.exitCode = 1 } else console.log('PASS: ' + msg) }
assert(rows.length === 11, '11 场景全部返回')
assert(toAdd.every(r => (catalog.models[r.provider] || []).some(m => m.id === r.model)), '需并入白名单的模型都在 provider 目录里')
assert(rows.every(r => (r.provider && r.model) || /main-only|blank/.test(r.reason)), '每行要么有模型，要么明确主模型路线')
