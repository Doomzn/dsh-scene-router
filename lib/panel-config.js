// lib/panel-config.js —— 面板配置纯函数：校验、模型汇总、载荷规整。零 IO。
import { isSceneId } from './scenes.js'

function validModel(sel) {
  const p = String(sel?.provider ?? '').trim()
  const m = String(sel?.model ?? '').trim()
  // provider 是命名空间，不许带斜杠；model 是厂商自己的 id，允许带斜杠（真实例子：magpie 的 qwenwork/frontier-1）
  return p.length > 0 && m.length > 0 && !p.includes('/')
}
function checkModel(sel, field, errors) {
  if (!validModel(sel)) errors.push({ field, message: '模型须填 provider 与 model（provider 不含斜杠），且均非空' })
}
export function validateConfig(cfg) {
  const errors = []
  const routes = cfg?.routeTable?.routes ?? {}
  if (!cfg?.routeTable || typeof cfg.routeTable !== 'object') errors.push({ field: 'routeTable', message: '路由表缺失' })
  else for (const [scene, row] of Object.entries(routes)) {
    if (!isSceneId(scene)) { errors.push({ field: 'routeTable.' + scene, message: '未知场景' }); continue }
    checkModel(row, 'routeTable.' + scene, errors)
    const fbs = Array.isArray(row?.fallbacks) ? row.fallbacks : []
    fbs.forEach((fb, i) => checkModel(fb, 'routeTable.' + scene + '.fallbacks[' + i + ']', errors))
  }
  const quota = cfg?.quotaTable ?? {}
  for (const [scene, list] of Object.entries(quota)) {
    if (!isSceneId(scene)) { errors.push({ field: 'quotaTable.' + scene, message: '未知场景' }); continue }
    if (!Array.isArray(list)) { errors.push({ field: 'quotaTable.' + scene, message: '配额列表须为数组' }); continue }
    list.forEach((item, i) => {
      const field = 'quotaTable.' + scene + '[' + i + ']'
      checkModel(item, field, errors)
      const n = Number(item?.limit)
      if (!Number.isInteger(n) || n <= 0) errors.push({ field: field + '.limit', message: 'N 须为正整数' })
    })
  }
  if (cfg?.guardEnabled !== undefined && typeof cfg.guardEnabled !== 'boolean')
    errors.push({ field: 'guardEnabled', message: '守卫开关须为布尔值' })
  return { ok: errors.length === 0, errors }
}
export function collectModels(cfg) {
  const set = new Set()
  const add = (sel) => { const p = String(sel?.provider ?? '').trim(); const m = String(sel?.model ?? '').trim(); if (p && m) set.add(p + '/' + m) }
  for (const row of Object.values(cfg?.routeTable?.routes ?? {})) { add(row); for (const fb of (Array.isArray(row?.fallbacks) ? row.fallbacks : [])) add(fb) }
  for (const list of Object.values(cfg?.quotaTable ?? {})) for (const item of (Array.isArray(list) ? list : [])) add(item)
  return [...set].sort()
}
export function normalizePayload(cfg) {
  return { routeTable: cfg?.routeTable, quotaTable: cfg?.quotaTable ?? {}, guardEnabled: Boolean(cfg?.guardEnabled) }
}
