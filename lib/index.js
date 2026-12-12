/**
 * DSH 场景模型路由插件入口（P1 骨架）。
 * 一张路由表四出口；模型一栏留空，由主人填写，本插件绝不代选。
 * Config 必须在入口声明（宿主从入口读取 schema）；apply 的宿主无关逻辑在 runtime.js。
 */
import z from '@deepseek-ai/schemastery'
import { createRouter } from './runtime.js'
import { createPanelServer } from './server.js'

export const name = 'dsh-scene-router'

export const Config = z.object({
  // 整张路由表作为一个 volatile 字段持久化在 DSH settings 用户层；
  // 结构见 routes.js，模型列初始为空。
  routeTable: z.any().volatile(),
  // 配额轮换：配置表与运行态分开存，均为 volatile，由 runtime 以独立命名空间读写；
  // 没配轮换的场景不受影响，形状见 quota.js（normalizeQuotaTable/State）。
  quotaTable: z.any().volatile(),
  quotaState: z.any().volatile(),
  // 高影响操作闸：默认 false，绝不自动注册全局 tools.guard；
  // 主人真机验证无误后显式设 true 才开启。
  // 真机回归：必须是 volatile——宿主 settings.update 只接受 volatile 字段，
  // 否则面板保存抛 "Config field "guardEnabled" is not volatile"（HTTP 500）。
  guardEnabled: z.boolean().default(false).volatile(),
})

export function apply(ctx, config) {
  const router = createRouter(ctx)
  router.mount(config)

  // 面板服务是 best-effort：createPanelServer 是 async，端口占用等错误以 Promise rejection
  // 形式异步抛出，同步 try/catch 抓不到——必须用 .catch() 吞掉并 warn，绝不能拖垮 profile 启动。
  const warn = (e) => {
    try { ctx?.get('logger')?.warn?.('dsh-scene-router: panel server 启动失败（best-effort）：' + (e?.message ?? String(e))) } catch {}
  }
  try {
    Promise.resolve(createPanelServer({ ...router.panelAccessors(), port: 17866, host: '127.0.0.1' }))
      .catch(warn)
  } catch (e) {
    warn(e)
  }
}
