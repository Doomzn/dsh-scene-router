/**
 * P2 兜底判定（交接书 §7）：白名单 / 目录 / 能力校验。
 * 判不了就如实说 unknown，绝不静默通过。目录只校验能校验的，不编造能力。
 */

function inAllowed(allowedModels, provider, model) {
  if (!Array.isArray(allowedModels)) return null // policy 不可用 → 判不了
  return allowedModels.some(r => r && r.provider === provider && r.model === model)
}

function catalogHasModel(catalog, provider, model) {
  const list = catalog?.models?.[provider]
  if (!Array.isArray(list)) return false
  return list.some(m => m && m.id === model)
}

function catalogHasProvider(catalog, provider) {
  if (!Array.isArray(catalog?.providers)) return false
  return catalog.providers.some(p => p && p.id === provider)
}

/** 目录里能实证的能力标记：image-input 走 inputModalities；其余标签目录不承载，标 unverifiable。 */
function checkRequirement(tag, catalog, provider, model) {
  if (tag === 'image-input') {
    const list = catalog?.models?.[provider]
    const m = Array.isArray(list) ? list.find(x => x && x.id === model) : null
    const modalities = Array.isArray(m?.inputModalities) ? m.inputModalities : []
    return { name: 'requires:image-input', status: modalities.includes('image') ? 'ok' : 'fail',
      detail: modalities.length ? 'inputModalities=' + modalities.join(',') : 'no inputModalities in catalog' }
  }
  return { name: 'requires:' + tag, status: 'unverifiable', detail: 'catalog does not expose this capability; not claimed as verified' }
}

/**
 * @param {object} args
 * @param {object|null} args.route {provider,model,reasoningEffort?} null = unknown scene
 * @param {object} args.catalog {providers:[{id}],models:{<provider>:[{id,inputModalities?}]}}
 * @param {Array<{provider,model}>|null} args.allowedModels null = policy unavailable
 * @param {string[]} [args.requires] capability tags for this scene
 */
export function verifyRoute({ route, catalog, allowedModels, requires = [] }) {
  const checks = []
  if (!route || (!route.provider && !route.model)) {
    return { verdict: route ? 'main-model' : 'unknown', unknown: !route, checks: [
      { name: 'route', status: route ? 'main-model' : 'fail', detail: route ? 'main model needs no subagent whitelist' : 'no route resolved' },
    ] }
  }
  const { provider, model } = route

  const allowed = inAllowed(allowedModels, provider, model)
  checks.push({ name: 'whitelist', status: allowed === null ? 'unverifiable' : (allowed ? 'ok' : 'fail'),
    detail: allowed === null ? 'allowedModels policy unavailable; cannot verify' : (allowed ? 'route is in allowedModels' : 'route is not in allowedModels') })

  const providerOk = catalogHasProvider(catalog, provider)
  checks.push({ name: 'provider', status: providerOk ? 'ok' : 'fail', detail: providerOk ? 'provider found in catalog' : 'provider not found in catalog' })
  const modelOk = catalogHasModel(catalog, provider, model)
  checks.push({ name: 'model', status: modelOk ? 'ok' : 'fail', detail: modelOk ? 'model found in catalog' : 'model not found in catalog' })

  for (const tag of requires) checks.push(checkRequirement(tag, catalog, provider, model))

  const failed = checks.filter(c => c.status === 'fail')
  const allVerified = checks.every(c => c.status === 'ok' || c.status === 'unverifiable')
  if (failed.length) return { verdict: 'fallback', unknown: false, checks }
  if (checks.some(c => c.status === 'unverifiable' && c.name === 'whitelist')) {
    return { verdict: 'unknown', unknown: true, checks }
  }
  return { verdict: 'ok', unknown: false, checks }
}
