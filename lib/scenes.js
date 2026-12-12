/**
 * The fixed 11-scene vocabulary from the handoff §3. Scene ids are immutable:
 * additions require the owner's decision, never a code-side invention.
 */

export const SCENES = Object.freeze([
  Object.freeze({ id: 'local-docs', name: '资料整理', requires: Object.freeze(['long-context']), main: false }),
  Object.freeze({ id: 'office', name: '办公', requires: Object.freeze(['tools']), main: false }),
  Object.freeze({ id: 'data-analysis', name: '数据分析', requires: Object.freeze(['tools', 'code-exec']), main: false }),
  Object.freeze({ id: 'code', name: '代码', requires: Object.freeze(['code']), main: false }),
  Object.freeze({ id: 'architecture', name: '总体框架', requires: Object.freeze(['strong-reasoning']), main: true }),
  Object.freeze({ id: 'vision', name: '多模态看图', requires: Object.freeze(['image-input']), main: false }),
  Object.freeze({ id: 'cad', name: 'CAD / 工程图', requires: Object.freeze(['tools', 'long-context']), main: false }),
  Object.freeze({ id: 'research', name: '深度调研', requires: Object.freeze(['search', 'long-context']), main: false }),
  Object.freeze({ id: 'web', name: '网页抓取', requires: Object.freeze(['tools']), main: false }),
  Object.freeze({ id: 'writing', name: '长文写作', requires: Object.freeze(['long-form']), main: false }),
  Object.freeze({ id: 'general', name: '未归类', requires: Object.freeze([]), main: true }),
])

export const SCENE_IDS = Object.freeze(SCENES.map(s => s.id))
export const MAIN_ONLY_SCENES = Object.freeze(SCENES.filter(s => s.main).map(s => s.id))

const BY_ID = new Map(SCENES.map(s => [s.id, s]))

export function getScene(id) {
  return typeof id === 'string' ? BY_ID.get(id) : undefined
}

export function isSceneId(id) {
  return BY_ID.has(id)
}
