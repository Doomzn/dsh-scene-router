/**
 * P2 skill：教主模型判场景、查表、派活前报路线。
 * 表内容每次加载从实时配置生成（不在源码里写死模型）。
 */
import { SCENE_IDS, getScene } from './scenes.js'

export function skillText({ table, catalog } = {}) {
  const lines = []
  lines.push('## 场景模型路由（dsh-scene-router）')
  lines.push('派活前必须先确定场景并调用 route_for(scene) 查询生效路由，派活前一句话报出路线（provider/model · effort），再派 subagent。判不了就如实说 unknown、留在主模型，并请主人澄清。用户明说 > 路由表 > general 主模型；architecture 与 general 固定走主模型、不派 subagent。')
  lines.push('')
  lines.push('当前路由表（模型栏未填＝用主模型；每次加载由实时配置生成）：')
  for (const id of SCENE_IDS) {
    const row = table?.routes?.[id] ?? {}
    const meta = getScene(id)
    const filled = row.provider && row.model
    const loc = filled ? row.provider + '/' + row.model + (row.reasoningEffort ? ' · ' + row.reasoningEffort : '') : 'unfilled (主模型)'
    const fb = Array.isArray(row.fallbacks) && row.fallbacks.length
      ? ' | fallbacks: ' + row.fallbacks.map(f => (f.provider??'?')+'/'+(f.model??'?')).join(' → ') : ''
    lines.push('- ' + id + ': ' + loc + (meta.main ? ' [main-only]' : '') + fb)
  }
  lines.push('')
  lines.push('核验可用 /scene-router status（目录核验）、route <scene>（生效路由）、ledger（分派账本）。主人可随时逐项调整：`/scene-router set <scene> <provider> <model> [effort]` 改某场景模型，`unset <scene>` 清空回主模型；改完下一次请求生效。表是默认分配，主人说了算。')
  return lines.join('\n')
}
