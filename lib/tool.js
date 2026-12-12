/**
 * P2 route_for(scene) 工具值构造：交接书 §9 四出口之一。
 * 输出固定形状 {provider,model,reasoningEffort,fallback,reason,unknown}，
 * 判不了返回 unknown，不补模型、不假装通过。
 */
import { routeFor } from './route-for.js'
import { verifyRoute } from './verify.js'
import { getScene } from './scenes.js'

function pickFallback(fallbacks, catalog, allowedModels) {
  if (!Array.isArray(fallbacks)) return null
  for (const f of fallbacks) {
    if (!f || !f.provider || !f.model) continue
    const v = verifyRoute({ route: f, catalog, allowedModels })
    if (v.verdict === 'ok') {
      return { provider: f.provider, model: f.model, reasoningEffort: f.reasoningEffort ?? null }
    }
  }
  return null
}

/**
 * @param {object} args
 * @param {string} args.scene scene id
 * @param {object} args.table normalized route table
 * @param {object} [args.main] main model selection
 * @param {object} [args.explicit] user-explicit selection
 * @param {object} args.catalog provider/model catalog
 * @param {Array|null} args.allowedModels subagent whitelist policy
 */
export function routeToolValue({ scene, table, main, explicit, catalog, allowedModels }) {
  const resolved = routeFor({ scene, table, main, explicit })
  if (resolved.unknown || !resolved.route) {
    return { provider: null, model: null, reasoningEffort: null, fallback: null,
      reason: resolved.reason || 'unknown: scene id not recognized', unknown: true }
  }
  // blank / main-only 是主模型路线，不经 subagent 白名单校验；保留原始 reason。
  if (/^(blank|main-only):/.test(resolved.reason) || (!resolved.route.provider && !resolved.route.model)) {
    return {
      provider: resolved.route.provider ?? null,
      model: resolved.route.model ?? null,
      reasoningEffort: resolved.route.reasoningEffort ?? null,
      fallback: null,
      unknown: false,
      reason: resolved.reason,
    }
  }

  const requires = table?.routes?.[scene]?.requires ?? getScene(scene)?.requires ?? []
  const check = verifyRoute({ route: resolved.route, catalog, allowedModels, requires })
  const fallback = pickFallback(resolved.route.fallbacks, catalog, allowedModels)

  if (check.verdict === 'fallback' || check.verdict === 'unknown') {
    // 主模型兜底：交接书 §7 —— fallbacks 用完退回主模型并说明。
    const loc = (main?.provider || main?.model)
      ? ((main?.provider || '?') + '/' + (main?.model || '?')) : 'main model'
    const reasons = check.checks.filter(c => c.status === 'fail').map(c => c.name).join(', ')
    return {
      provider: main?.provider ?? null, model: main?.model ?? null, reasoningEffort: main?.reasoningEffort ?? null,
      fallback: null, unknown: check.verdict === 'unknown',
      reason: 'fallback-to-main: ' + (reasons || 'route unverifiable') + '; using ' + loc,
      checks: check.checks,
    }
  }

  return {
    provider: resolved.route.provider ?? null,
    model: resolved.route.model ?? null,
    reasoningEffort: resolved.route.reasoningEffort ?? null,
    fallback,
    reason: resolved.reason,
    unknown: false,
  }
}
