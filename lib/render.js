/**
 * Slash-command status rendering: table state + catalog verification.
 * Catalog is { providers:[{id,name}], models:{ <provider>: [LlmModelInfo] } }.
 */

import { SCENE_IDS, getScene } from './scenes.js'

function hasModel(catalog, provider, model) {
  const list = catalog?.models?.[provider]
  if (!Array.isArray(list)) return false
  return list.some(m => m && m.id === model)
}

function hasProvider(catalog, provider) {
  if (!Array.isArray(catalog?.providers)) return false
  return catalog.providers.some(p => p && p.id === provider)
}

export function renderStatus({ table, catalog }) {
  const lines = []
  lines.push('Scene route status (provider / model · reasoningEffort)')
  lines.push('────────────────────────────────────────────────────')
  for (const id of SCENE_IDS) {
    const row = table?.routes?.[id] ?? {}
    const meta = getScene(id)
    const filled = row.provider && row.model
    const head = filled
      ? row.provider + ' / ' + row.model + (row.reasoningEffort ? ' · ' + row.reasoningEffort : '')
      : 'unfilled (uses main model)'
    const requires = meta.requires.length ? 'requires: ' + meta.requires.join(', ') : 'requires: —'
    lines.push(id.padEnd(14) + head)
    lines.push('  '.padEnd(16) + requires + (meta.main ? ' · main-only' : ''))
    if (filled) {
      const providerOk = hasProvider(catalog, row.provider)
      const modelOk = hasModel(catalog, row.provider, row.model)
      if (Array.isArray(catalog?.providers) || catalog?.models) {
        const mark = providerOk && modelOk ? 'catalog ok' : 'not found in catalog'
        lines.push('  '.padEnd(16) + 'catalog: ' + mark)
      }
    }
    if (Array.isArray(row.fallbacks) && row.fallbacks.length) {
      lines.push('  '.padEnd(16) + 'fallbacks: ' + row.fallbacks
        .map(f => (f.provider ?? '?') + '/' + (f.model ?? '?')).join(' → '))
    }
  }
  lines.push('────────────────────────────────────────────────────')
  lines.push('Catalog verification: providers=' + (catalog?.providers?.length ?? 0))
  return lines.join('\n')
}
