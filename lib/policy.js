/**
 * P2 白名单自动并入（主人已拍板：路由表可实时添加 desktop 已配置的任意模型）。
 * 表引用模型须并入 subagent-model-selection-settings 的 allowedModels 用户层；
 * 表空 / 主模型路线不并入。写失败由调用方降级为提示，不静默吞。
 */
import { SCENE_IDS, MAIN_ONLY_SCENES } from './scenes.js'

function keyOf(r) { return (r?.provider ?? '') + '/' + (r?.model ?? '') }

/** 收集表里所有 subagent 路线引用的 provider/model（含 fallbacks），去重、跳过主模型-only 与空行。 */
export function collectTableModels(table) {
  const seen = new Set()
  const out = []
  const add = (r) => {
    if (!r || !r.provider || !r.model) return
    const k = keyOf(r)
    if (seen.has(k)) return
    seen.add(k)
    out.push({ provider: r.provider, model: r.model })
  }
  for (const id of SCENE_IDS) {
    if (MAIN_ONLY_SCENES.includes(id)) continue
    const row = table?.routes?.[id]
    if (!row) continue
    add(row)
    if (Array.isArray(row.fallbacks)) row.fallbacks.forEach(add)
  }
  return out
}

/**
 * @returns {{allowedModels: Array<{provider,model}>, changed: boolean}}
 */
export function unionAllowedModels(existing, table) {
  const base = Array.isArray(existing) ? existing.map(r => ({ provider: r.provider, model: r.model })) : []
  const seen = new Set(base.map(keyOf))
  const merged = base.slice()
  let changed = false
  for (const r of collectTableModels(table)) {
    const k = keyOf(r)
    if (seen.has(k)) continue
    seen.add(k)
    merged.push(r)
    changed = true
  }
  return { allowedModels: merged, changed }
}
