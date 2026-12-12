/**
 * P6 分派账本数据结构与徽章文本（交接书 §8）。
 * 宿主无公开 badge / sidebar 注册接口 → UI 呈现受阻；
 * 本模块只保证「每次决策有一行可查」，不假报徽章已显示。
 */
export function createLedger({ max = 200 } = {}) {
  const rows = []
  return {
    record({ task, scene, route, trigger, reason, quotaInfo } = {}) {
      const row = {
        ts: new Date().toISOString(),
        task: task ?? '', scene: scene ?? '',
        route: { provider: route?.provider ?? null, model: route?.model ?? null, reasoningEffort: route?.reasoningEffort ?? null },
        trigger: trigger ?? '', reason: reason ?? '',
        quotaInfo: quotaInfo ?? null,
      }
      rows.push(row)
      if (rows.length > max) rows.shift()
      return row
    },
    list() { return rows.map(r => ({ ...r, route: { ...r.route } })) },
    clear() { rows.length = 0 },
  }
}

export function badgeText(route) {
  if (!route || (!route.provider && !route.model)) return ''
  const base = (route.provider ?? '?') + '/' + (route.model ?? '?')
  return route.reasoningEffort ? base + ' · ' + route.reasoningEffort : base
}

export function formatLedger(rows) {
  const head = '时间\t任务\t场景\t路由\t触发原因\t配额'
  const body = (Array.isArray(rows) ? rows : []).map(r => {
    const quota = r.quotaInfo ? (r.quotaInfo.model + ' ×' + r.quotaInfo.count) : ''
    return [r.ts ?? '', r.task ?? '', r.scene ?? '', badgeText(r.route) || '主模型', r.trigger ?? '', quota].join('\t')
  })
  return [head, ...body].join('\n')
}
