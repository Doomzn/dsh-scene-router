/**
 * Route table shape (handoff §4). Model columns start blank and are owned by
 * the user; this module never fills a model on anyone's behalf.
 *
 * Shape: { version: 1, routes: { <scene>: { provider, model, reasoningEffort,
 * fallbacks: [{provider, model, reasoningEffort}], requires: [...] } } }
 */

import { SCENE_IDS, getScene } from './scenes.js'

export const ROUTE_TABLE_VERSION = 1

function blankRouteFor(scene) {
  const meta = getScene(scene)
  return {
    provider: null,
    model: null,
    reasoningEffort: null,
    fallbacks: [],
    requires: [...(meta ? meta.requires : [])],
  }
}

export function emptyRouteTable() {
  const routes = {}
  for (const id of SCENE_IDS) routes[id] = blankRouteFor(id)
  return { version: ROUTE_TABLE_VERSION, routes }
}

export function isBlankRoute(route) {
  if (route == null) return true
  return (route.provider == null || route.provider === '')
    && (route.model == null || route.model === '')
}

function normalizeFallbackList(raw) {
  if (raw == null) return []
  if (!Array.isArray(raw)) throw new Error('fallbacks must be an array')
  return raw.map((f, i) => {
    if (f == null || typeof f !== 'object') throw new Error('fallbacks[' + i + '] must be an object')
    return {
      provider: f.provider ?? null,
      model: f.model ?? null,
      reasoningEffort: f.reasoningEffort ?? null,
    }
  })
}

/**
 * Normalize any stored/composed table into the canonical shape. Unknown scene
 * keys and non-v1 versions are rejected rather than silently carried.
 */
export function normalizeRouteTable(raw) {
  const input = raw && typeof raw === 'object' ? raw : {}
  if (input.version !== undefined && input.version !== ROUTE_TABLE_VERSION) {
    throw new Error('unsupported route table version: ' + String(input.version))
  }
  const rawRoutes = input.routes && typeof input.routes === 'object' ? input.routes : {}
  for (const key of Object.keys(rawRoutes)) {
    if (!SCENE_IDS.includes(key)) throw new Error('unknown scene in route table: ' + key)
  }
  const out = emptyRouteTable()
  for (const id of SCENE_IDS) {
    const entry = rawRoutes[id]
    if (entry == null) continue
    if (typeof entry !== 'object') throw new Error('route for ' + id + ' must be an object')
    out.routes[id] = {
      provider: entry.provider ?? null,
      model: entry.model ?? null,
      reasoningEffort: entry.reasoningEffort ?? null,
      fallbacks: normalizeFallbackList(entry.fallbacks),
      requires: [...getScene(id).requires],
    }
  }
  return out
}
