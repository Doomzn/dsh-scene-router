/**
 * P5 高影响操作闸（设计书 §11.1）：local-docs / office 档 subagent
 * 不许删文件、改 DSH 配置、对外发送。宿主 guard 只拿到 ToolExecution，
 * 看不到场景标签 → sceneOf 为 best-effort；解析不出就不拦（不误伤）。
 * 本文件是纯逻辑 + 守卫工厂，真机拦截效果标 not-run。
 */
export const HIGH_IMPACT_SCENES = Object.freeze(['local-docs', 'office'])

const DELETE_RE = /(^|[^a-z])(delete|remove|unlink|rmdir|rm|del|trash|fs_delete)([^a-z]|$)/i
const OUTBOUND_RE = /^(bili_post|bili_comment|bili_dm_reply|bili_reply|bili_dynamic_comment|send|send_|email|publish|post_message|wecom_)/i
const CONFIG_PATH_RE = /(cordis|DSHData|\.dsh[\\/]|profiles[\\/]|settings|[\\/]config)/i
const CONFIG_TOOL_RE = /^(edit|write|replace|move|copy|create_skill|yushe_config_apply|schedule_|mnemon_runtime_memory)/i
const ALWAYS_CONFIG_RE = /^(yushe_config_apply|schedule_|create_skill|mnemon_runtime_memory)/i

export function isHighImpactTool(exec) {
  const name = String(exec?.name ?? '')
  const args = exec?.arguments && typeof exec.arguments === 'object' ? exec.arguments : {}
  if (DELETE_RE.test(name)) return true
  if (OUTBOUND_RE.test(name)) return true
  if (ALWAYS_CONFIG_RE.test(name)) return true
  if (CONFIG_TOOL_RE.test(name)) {
    const path = String(args.file_path ?? args.path ?? args.target ?? args.filePath ?? '')
    if (CONFIG_PATH_RE.test(path)) return true
  }
  return false
}

export function createHighImpactGuard({ sceneOf } = {}) {
  return (exec) => {
    if (typeof sceneOf !== 'function') return undefined
    let scene
    try { scene = sceneOf(exec) } catch { return undefined }
    if (!HIGH_IMPACT_SCENES.includes(scene)) return undefined
    if (!isHighImpactTool(exec)) return undefined
    const name = String(exec?.name ?? '')
    return {
      reason: '高影响操作闸：' + scene + ' 档 subagent 不允许调用 ' + name +
        '（删除文件 / 修改 DSH 配置 / 对外发送）；退回主模型，请主人确认后再做。',
    }
  }
}
