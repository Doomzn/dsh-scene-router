import test from 'node:test'
import assert from 'node:assert/strict'
import { SCENE_IDS } from '../lib/scenes.js'
import { validateConfig, collectModels, normalizePayload } from '../lib/panel-config.js'

const good = () => ({
  routeTable: {
    routes: {
      code: { provider: 'qwen', model: 'q3', fallbacks: [{ provider: 'trae', model: 't1' }] },
    },
  },
  quotaTable: {
    writing: [{ provider: 'qwen', model: 'q3', limit: 5 }],
  },
  guardEnabled: true,
})

test('合法三块配置通过校验', () => {
  assert.deepEqual(validateConfig(good()), { ok: true, errors: [] })
})

test('未知场景 / N=0 / 模型格式错 → ok:false 且 errors 指明字段', () => {
  const bad = {
    routeTable: {
      routes: {
        'no-such': { provider: 'p', model: 'm' },
        code: { provider: 'bad/provider', model: 'm' },
      },
    },
    quotaTable: {
      writing: [{ provider: 'p', model: 'm', limit: 0 }],
    },
    guardEnabled: true,
  }
  const r = validateConfig(bad)
  assert.equal(r.ok, false)
  const fields = r.errors.map(e => e.field)
  assert.ok(fields.includes('routeTable.no-such'), '未知场景字段')
  assert.ok(fields.includes('routeTable.code'), '模型格式错字段')
  assert.ok(fields.includes('quotaTable.writing[0].limit'), 'N=0 字段')
  for (const e of r.errors) assert.ok(typeof e.field === 'string' && e.field.length > 0, '每条错误都有 field')
  assert.ok(r.errors.some(e => e.field === 'routeTable.no-such' && e.message === '未知场景'))
  assert.ok(r.errors.some(e => e.field === 'quotaTable.writing[0].limit' && e.message === 'N 须为正整数'))
})

test('collectModels 汇总 routes + fallbacks + quotaTable，去重并排序', () => {
  const cfg = {
    routeTable: {
      routes: {
        code: {
          provider: 'z', model: 'm2',
          fallbacks: [{ provider: 'a', model: 'm1' }, { provider: 'z', model: 'm2' }],
        },
      },
    },
    quotaTable: {
      writing: [{ provider: 'b', model: 'm3', limit: 1 }, { provider: 'a', model: 'm1', limit: 2 }],
    },
  }
  assert.deepEqual(collectModels(cfg), ['a/m1', 'b/m3', 'z/m2'])
})

test('normalizePayload 只留三块且 guardEnabled 归一布尔', () => {
  const out = normalizePayload({
    routeTable: { routes: {} },
    quotaTable: { code: [] },
    guardEnabled: 'yes',
    extra: 1,
  })
  assert.deepEqual(Object.keys(out).sort(), ['guardEnabled', 'quotaTable', 'routeTable'])
  assert.equal(out.guardEnabled, true)
  assert.equal(out.extra, undefined)
  assert.deepEqual(normalizePayload({}).guardEnabled, false)
  assert.deepEqual(normalizePayload({}).quotaTable, {})
})

test('SCENE_IDS 恰好 11 个（从 scenes.js 导入）', () => {
  assert.equal(SCENE_IDS.length, 11)
})

test('模型格式边界：provider 不许含斜杠；model 允许含斜杠（真实 id 如 qwenwork/frontier-1）', () => {
  const withModel = (provider, model) => ({
    routeTable: { routes: { code: { provider, model } } },
    quotaTable: {},
  })
  assert.equal(validateConfig(withModel('p', 'm')).ok, true)
  assert.equal(validateConfig(withModel('magpie', 'qwenwork/frontier-1')).ok, true, '真实模型 id 带斜杠必须能存')
  for (const bad of [withModel('p/x', 'm'), withModel('  ', 'm'), withModel('p', '   '), withModel(undefined, undefined)]) {
    const r = validateConfig(bad)
    assert.equal(r.ok, false)
    assert.ok(r.errors.some(e => e.field === 'routeTable.code'), '错误字段指向 routeTable.code')
  }
})
