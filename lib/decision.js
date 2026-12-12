/**
 * P4 派活决策与失败分类（交接书 §5/§7，方案 A 回退口径）。
 * 只产出决策与说明，不自动换模型重起 subagent；真机派活属主模型行为。
 */
import { routeToolValue } from './tool.js'

export function decideFromValue({ value, scene, trigger = '主模型判定' }) {
  const v = value ?? {}
  const isMain = /^(blank|main-only|fallback-to-main):/.test(v.reason || '') || (!v.provider && !v.model)
  return {
    subagent: !v.unknown && !isMain,
    route: { provider: v.provider ?? null, model: v.model ?? null, reasoningEffort: v.reasoningEffort ?? null },
    trigger,
    unknown: !!v.unknown,
    reason: v.reason ?? '',
    scene: scene ?? null,
  }
}

/**
 * @param {object} args scene/table/main/catalog/allowedModels/explicit/trigger
 */
export function dispatchDecision(args) {
  const value = routeToolValue({
    scene: args?.scene, table: args?.table, main: args?.main, explicit: args?.explicit,
    catalog: args?.catalog, allowedModels: args?.allowedModels,
  })
  return decideFromValue({ value, scene: args?.scene, trigger: args?.trigger ?? '主模型判定' })
}

/** 只有限流 / 5xx / 超时算可重试；参数、鉴权错误一律不重试。 */
export function classifyFailure(error) {
  const status = Number(error?.status ?? error?.statusCode)
  const code = String(error?.code ?? error?.name ?? '').toUpperCase()
  if (status === 429) return { retryable: true, category: 'rate-limit' }
  if (status >= 500 && status <= 599) return { retryable: true, category: 'server-error' }
  if (/TIMEOUT|ETIMEDOUT|ESOCKETTIMEDOUT|ABORT/.test(code)) return { retryable: true, category: 'timeout' }
  if (status === 401 || status === 403 || /AUTH|UNAUTHORIZED|FORBIDDEN/.test(code)) return { retryable: false, category: 'auth' }
  if (/INVALID_REQUEST|INVALID_PARAM|BAD_REQUEST|VALIDATION/.test(code)) return { retryable: false, category: 'parameter' }
  if (status >= 400 && status <= 499) return { retryable: false, category: 'client-error' }
  return { retryable: false, category: 'unknown' }
}

/** 回退选 A：记账 + 给说明，交主模型按 skill 重派，不自动换模型重起。 */
export function failureDecision({ scene, error, table, main } = {}) {
  const cls = classifyFailure(error)
  const code = error?.status ?? error?.code ?? cls.category
  return {
    action: 'report-to-main',
    autoReroute: false,
    retryable: cls.retryable,
    category: cls.category,
    scene: scene ?? null,
    reason: 'subagent failed (' + code + ', ' + cls.category + (cls.retryable ? ', retryable' : '') +
      '); reporting to main model for re-dispatch, no automatic model switch',
  }
}
