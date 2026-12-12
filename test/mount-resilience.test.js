/**
 * 真机回归：隔离 profile 里 commands 服务可能缺失（ctx.get('commands') 返回 undefined
 * 或抛错）。mount 必须静默降级，绝不因单个出口拖垮整个插件启动。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRouter } from '../lib/runtime.js'

function tmpSettings() {
  const dir = mkdtempSync(join(tmpdir(), 'router-resil-'))
  const file = join(dir, 'settings.json')
  writeFileSync(file, JSON.stringify({ user: {}, base: {} }))
  return { file, dir }
}

function ctxWith(commandsValue, commandsThrows) {
  return {
    fiber: { entry: { options: { id: 'dsh-scene-router' } } },
    effect: (fn) => { if (typeof fn === 'function') fn() },
    get(name) {
      if (name === 'commands') {
        if (commandsThrows) throw new Error('service commands not found')
        return commandsValue
      }
      if (name === 'tools') return { register: () => {} }
      if (name === 'systemPrompt') return { section: () => {} }
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'minimax3', model: 'MiniMax-M4' }) }
      if (name === 'llm') return { listProviders: () => [], listModels: async () => [] }
      if (name === 'settings') return { describe: () => [], update: async () => {} }
      return undefined
    },
  }
}

test('commands 返回 undefined 时 mount 不抛错', () => {
  const s = tmpSettings()
  const router = createRouter(ctxWith(undefined, false))
  assert.doesNotThrow(() => router.mount(), 'commands 缺失应静默降级')
  rmSync(s.dir, { recursive: true, force: true })
})

test('ctx.get(commands) 抛错时 mount 不抛错', () => {
  const s = tmpSettings()
  const router = createRouter(ctxWith(null, true))
  assert.doesNotThrow(() => router.mount(), 'get 抛错应静默降级')
  rmSync(s.dir, { recursive: true, force: true })
})
