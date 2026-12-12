/**
 * Route-table store helpers. The settings service owns persistence and
 * revision conflicts; these helpers only project a descriptor into a
 * canonical table and wrap writes. No model is ever chosen here.
 */

import { normalizeRouteTable, emptyRouteTable } from './routes.js'

/** Read the resolved route table from one settings descriptor (or a fallback raw value). */
export function tableFromDescriptor(descriptor) {
  const raw = descriptor?.value?.routeTable ?? descriptor?.routeTable ?? {}
  try {
    return normalizeRouteTable(raw)
  } catch {
    return emptyRouteTable()
  }
}

/** Wrap a canonical table into the settings.update patch shape. */
export function tablePatch(table) {
  return { routeTable: normalizeRouteTable(table) }
}

/** Retry an async write when the host reports a settings revision conflict. */
export async function retryOnConflict(fn, maxAttempts = 3) {
  let last
  const attempts = Math.max(1, maxAttempts)
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn(i)
    } catch (error) {
      if (error?.code !== 'SETTINGS_CONFLICT') throw error
      last = error
    }
  }
  throw last
}
