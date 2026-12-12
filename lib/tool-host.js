/**
 * P2 route_for(scene) 宿主工具定义（宿主无关部分）。
 * 真正的 ctx.tools.register 接线在 runtime.js；这里只产出符合宿主校验的 definition。
 */
export const TOOL_NAME = 'route_for'

export const OUTPUT = {
  schema: {
    type: 'object',
    properties: {
      provider: { type: ['string','null'] },
      model: { type: ['string','null'] },
      reasoningEffort: { type: ['string','null'] },
      fallback: { type: ['object','null'] },
      reason: { type: 'string' },
      unknown: { type: 'boolean' },
    },
  },
  render: (_args, value) => [{ type: 'text', text: JSON.stringify(value ?? { unknown: true, reason: 'no result' }, null, 2) }],
}

export function toolDefinition({ execute, description } = {}) {
  return {
    name: TOOL_NAME,
    description: description || 'Resolve the effective model route for a named scene. Returns provider/model/reasoningEffort/fallback; unknown if the scene cannot be determined. Never invents a model.',
    parameters: {
      scene: { type: 'string', required: true, description: 'One of the 11 fixed scene ids.' },
    },
    output: OUTPUT,
    execute: typeof execute === 'function' ? execute : async () => ({ unknown: true, reason: 'not wired' }),
  }
}
