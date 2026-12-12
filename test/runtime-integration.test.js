/**
 * P1 运行时集成测试。用 rc.5 SettingsForms 的 describe/update/merge/revision
 * 契约做忠实 fake，状态写到磁盘，用第二个实例模拟「重启后仍在」。
 * 这是契约层面的验证，不是真实宿主运行时——报告里会如实标注。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRouter } from '../lib/runtime.js'
import { SCENE_IDS } from '../lib/scenes.js'

function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) }
function merge(under, over) {
  if (!isObj(under) || !isObj(over)) return over
  const out = { ...under }
  for (const [k, v] of Object.entries(over)) out[k] = merge(out[k], v)
  return out
}

class FakeSettings {
  constructor(file, seed = {}) {
    this.file = file
    let stored = null
    try { stored = JSON.parse(readFileSync(file, 'utf8')) } catch {}
    this.base = stored?.base ?? seed.base ?? {}
    this.user = stored?.user ?? seed.user ?? {}
    this.revision = 0
    this.save()
  }
  save() { writeFileSync(this.file, JSON.stringify({ base: this.base, user: this.user })) }
  describe() {
    return [{ ns: 'dsh-scene-router', value: merge(this.base, this.user), base: this.base, user: this.user, revision: this.revision, applies: 'live' }]
  }
  async update(ns, patch, expectedRevision) {
    if (expectedRevision !== undefined && expectedRevision !== this.revision) {
      const err = new Error('settings namespace "' + ns + '" changed since it was read')
      err.code = 'SETTINGS_CONFLICT'
      throw err
    }
    this.user = merge(this.user, patch)
    this.revision += 1
    this.save()
  }
}

function makeCtx(settings, overrides = {}) {
  const services = {
    settings,
    commands: { register() { return () => {} } },
    llm: { listProviders() { return [] }, async listModels() { return [] } },
    agentDefaultModel: { currentSelection() { return { provider: null, model: null, reasoningEffort: null } } },
    ...overrides,
  }
  return {
    get(name) { return services[name] },
    fiber: { entry: { options: { id: 'dsh-scene-router' } } },
    effect(fn) { fn(); return () => {} },
  }
}
function tmp() { return mkdtempSync(join(tmpdir(), 'dsh-scene-router-')) }

test('P1: fresh empty table has 11 scenes, all model columns blank', () => {
  const dir = tmp()
  const router = createRouter(makeCtx(new FakeSettings(join(dir, 'p.json'))))
  const t = router.readTable()
  assert.equal(t.version, 1)
  assert.deepEqual(Object.keys(t.routes).sort(), [...SCENE_IDS].sort())
  for (const id of SCENE_IDS) {
    assert.equal(t.routes[id].provider, null, id + ' provider blank')
    assert.equal(t.routes[id].model, null, id + ' model blank')
  }
  rmSync(dir, { recursive: true, force: true })
})

test('P1: init writes to user layer; status prints all 11 scenes', async () => {
  const dir = tmp()
  const settings = new FakeSettings(join(dir, 'p.json'))
  const router = createRouter(makeCtx(settings))
  assert.equal((await router.handle({ rawInput: 'init' })).kind, 'success')
  assert.ok(settings.describe()[0].user?.routeTable, 'user layer must hold routeTable')
  const st = await router.handle({ rawInput: 'status' })
  assert.equal(st.kind, 'success')
  for (const id of SCENE_IDS) assert.ok(st.text.includes(id), 'status lists ' + id)
  rmSync(dir, { recursive: true, force: true })
})

test('P1: restart from disk still reads the saved table', async () => {
  const dir = tmp()
  const file = join(dir, 'p.json')
  await createRouter(makeCtx(new FakeSettings(file))).handle({ rawInput: 'init' })
  const r2 = createRouter(makeCtx(new FakeSettings(file)))
  const t = r2.readTable()
  assert.equal(t.version, 1)
  assert.deepEqual(Object.keys(t.routes).sort(), [...SCENE_IDS].sort())
  rmSync(dir, { recursive: true, force: true })
})

test('P1: user layer overrides composition layer', () => {
  const dir = tmp()
  const base = { version: 1, routes: { code: { provider: 'base-prov', model: 'base-model' } } }
  const user = { version: 1, routes: { code: { provider: 'user-prov', model: 'user-model' } } }
  const settings = new FakeSettings(join(dir, 'p.json'), { base: { routeTable: base }, user: { routeTable: user } })
  const t = createRouter(makeCtx(settings)).readTable()
  assert.equal(t.routes.code.provider, 'user-prov')
  assert.equal(t.routes.code.model, 'user-model')
  rmSync(dir, { recursive: true, force: true })
})

test('P1: conflict retried with fresh revision', async () => {
  const dir = tmp()
  const settings = new FakeSettings(join(dir, 'p.json'))
  const orig = settings.update.bind(settings)
  let calls = 0
  settings.update = async (...args) => {
    calls++
    if (calls === 1) { settings.revision++; const e = new Error('conflict'); e.code = 'SETTINGS_CONFLICT'; throw e }
    return orig(...args)
  }
  assert.equal((await createRouter(makeCtx(settings)).handle({ rawInput: 'init' })).kind, 'success')
  assert.equal(calls, 2, 'retried once')
  rmSync(dir, { recursive: true, force: true })
})

test('P1: unknown scene returns unknown, never a fabricated route', async () => {
  const dir = tmp()
  const r = await createRouter(makeCtx(new FakeSettings(join(dir, 'p.json')))).handle({ rawInput: 'route no-such-scene' })
  assert.equal(r.kind, 'success')
  assert.ok(r.text.includes('unknown'))
  rmSync(dir, { recursive: true, force: true })
})
