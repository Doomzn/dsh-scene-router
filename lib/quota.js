/**
 * 配额轮换纯函数模块（spec §2/§3/§4）。宿主无关、零 IO、可独立测试。
 * 配置 quotaTable 与运行态 quotaState 的形状/规整/推进都在这里；settings 读写在 runtime.js。
 * 「一次」= 一次成功的派活决策；计数提交由调用方在成功后做（见 advanceQuotaState）。
 */
import { getScene } from './scenes.js'

export function modelKey(sel) {
  return String(sel?.provider ?? '') + '/' + String(sel?.model ?? '')
}

/** 规整配置：未知场景整条剔除；每项须有 provider+model 且 limit 为正整数；effort 不填＝null。 */
export function normalizeQuotaTable(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [scene, list] of Object.entries(raw)) {
    if (!getScene(scene) || !Array.isArray(list) || list.length === 0) continue
    const entries = []
    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const limit = Number(item.limit)
      if (!item.provider || !item.model || !Number.isInteger(limit) || limit <= 0) continue
      entries.push({ provider: item.provider, model: item.model,
        reasoningEffort: item.reasoningEffort ?? null, limit })
    }
    if (entries.length) out[scene] = entries
  }
  return out
}

function normalizeSceneState(raw) {
  const idx = Number(raw?.index)
  const index = Number.isInteger(idx) && idx >= 0 ? idx : 0
  const used = {}
  if (raw?.used && typeof raw.used === 'object' && !Array.isArray(raw.used)) {
    for (const [k, v] of Object.entries(raw.used)) {
      const n = Number(v)
      if (k && Number.isInteger(n) && n >= 0) used[k] = n
    }
  }
  return { index, used }
}

export function normalizeQuotaState(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [scene, v] of Object.entries(raw)) {
    if (getScene(scene)) out[scene] = normalizeSceneState(v)
  }
  return out
}

export function blankQuotaState() {
  return { index: 0, used: {} }
}

/**
 * 按当前状态挑出该场景要用的模型；若当前模型已用满 limit，前进到下一个并循环。
 * 只读传入的 sceneState，返回 { provider, model, reasoningEffort, index, used }；不写 settings。
 * 返回 null 表示该场景没有可用轮换（调用方走老路）。
 */
export function chooseModel({ entry, sceneState }) {
  if (!Array.isArray(entry) || entry.length === 0) return null
  const list = entry
  const listLength = list.length
  let index = Math.max(0, Number(sceneState?.index) || 0) % listLength
  const used = { ...(sceneState && typeof sceneState.used === 'object' ? sceneState.used : {}) }
  const current = list[index]
  const key = modelKey(current)
  if ((Number(used[key]) || 0) >= current.limit) {
    const prevKey = key
    used[prevKey] = 0                   // 前进时把上一个模型的 used 归零
    index = (index + 1) % listLength    // 到末尾循环回第一个
  }
  const chosen = list[index]
  if (!(Number(used[modelKey(chosen)]) || 0)) used[modelKey(chosen)] = 0
  return { provider: chosen.provider, model: chosen.model,
    reasoningEffort: chosen.reasoningEffort ?? null, index, used }
}

/**
 * 派活成功后提交计数：used[选中模型] +1，index 用 choose 后的值。返回新对象。
 * 关键：必须以 chosen.used（chooseModel 已把「刚离开的模型」归零的副本）为基础，
 * 不能用原始 sceneState.used——否则循环回来的模型带着旧计数，会被提前判为用满而跳过。
 */
export function advanceQuotaState({ sceneState, chosen }) {
  const used = { ...(chosen?.used ?? {}) }
  const key = modelKey(chosen)
  used[key] = (Number(used[key]) || 0) + 1
  return { index: chosen.index, used }
}

/** 用轮换选中的模型覆盖表行主模型，但原样保留 fallbacks / requires（不破坏失败接手）。 */
export function quotaOverrideRow({ row, chosen }) {
  return {
    provider: chosen.provider,
    model: chosen.model,
    reasoningEffort: chosen.reasoningEffort ?? null,
    fallbacks: [...(row?.fallbacks ?? [])],
    requires: [...(row?.requires ?? [])],
  }
}

/** 从 settings.describe() 描述子里取出并规整配额表（兼容 value 包裹与平铺）。 */
export function quotaTableFromDescriptor(descriptor) {
  try {
    return normalizeQuotaTable(descriptor?.value?.quotaTable ?? descriptor?.quotaTable ?? {})
  } catch { return {} }
}

/** 从 settings.describe() 描述子里取出并规整配额状态（兼容 value 包裹与平铺）。 */
export function quotaStateFromDescriptor(descriptor) {
  try {
    return normalizeQuotaState(descriptor?.value?.quotaState ?? descriptor?.quotaState ?? {})
  } catch { return {} }
}

/** 生成一次 settings.patch 的配额片段：配置与状态分开写，互不覆盖。 */
export function quotaPatch({ table, state } = {}) {
  const patch = {}
  if (table !== undefined) patch.quotaTable = normalizeQuotaTable(table)
  if (state !== undefined) patch.quotaState = normalizeQuotaState(state)
  return patch
}
