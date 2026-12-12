/**
 * Scene resolution (handoff §5). Priority: user explicit > route table >
 * general (main model). Never invents a model; unknown stays unknown.
 */

import { getScene, MAIN_ONLY_SCENES } from './scenes.js'
import { isBlankRoute } from './routes.js'

export const MAIN_MODEL = Object.freeze({ provider: null, model: null, reasoningEffort: null })

/**
 * @param {object} args
 * @param {string} args.scene candidate scene id
 * @param {object} args.table normalized route table
 * @param {object} args.main {provider, model, reasoningEffort?} main-model selection
 * @param {object} [args.explicit] user-explicit {provider, model, reasoningEffort?}
 */
export function routeFor({ scene, table, main, explicit }) {
  const toRoute = sel => ({
    provider: sel?.provider ?? null,
    model: sel?.model ?? null,
    reasoningEffort: sel?.reasoningEffort ?? null,
    fallbacks: [],
  })

  if (explicit && explicit.provider && explicit.model) {
    return {
      route: { ...toRoute(explicit), fallbacks: [] },
      reason: 'explicit: user named a scene/model directly',
      unknown: false,
      hintToFill: false,
    }
  }

  const meta = getScene(scene)
  if (!meta) {
    return { route: null, reason: 'unknown: scene id not recognized', unknown: true, hintToFill: false }
  }

  const mainSel = main ?? MAIN_MODEL
  if (MAIN_ONLY_SCENES.includes(scene)) {
    return {
      route: { ...toRoute(mainSel), fallbacks: [] },
      reason: 'main-only: ' + scene + ' stays on the main conversation model',
      unknown: false,
      hintToFill: false,
    }
  }

  const row = table?.routes?.[scene]
  if (isBlankRoute(row)) {
    return {
      route: { ...toRoute(mainSel), fallbacks: [] },
      reason: 'blank: route for ' + scene + ' is unfilled, using main model',
      unknown: false,
      hintToFill: true,
    }
  }

  return {
    route: {
      provider: row.provider,
      model: row.model,
      reasoningEffort: row.reasoningEffort ?? null,
      fallbacks: [...(row.fallbacks ?? [])],
    },
    reason: 'table: route for ' + scene + ' taken from the route table',
    unknown: false,
    hintToFill: false,
  }
}
