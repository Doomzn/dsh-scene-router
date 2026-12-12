import test from 'node:test'
import assert from 'node:assert/strict'
import { SCENE_IDS } from '../lib/scenes.js'
import { normalizeRouteTable } from '../lib/routes.js'
import { renderStatus } from '../lib/render.js'

test('renderStatus lists all 11 scenes', () => {
  const text = renderStatus({ table: normalizeRouteTable({}), catalog: { providers: [], models: {} } })
  for (const id of SCENE_IDS) assert.ok(text.includes(id), 'missing scene ' + id)
})

test('renderStatus marks blank routes as unfilled and shows requires', () => {
  const text = renderStatus({ table: normalizeRouteTable({}), catalog: { providers: [], models: {} } })
  assert.match(text, /unfilled|待填|blank/i)
  assert.match(text, /long-context/)
})

test('renderStatus shows a filled route with provider/model', () => {
  const t = normalizeRouteTable({ routes: { code: { provider: 'trae', model: 'deepseek-v4.1-flash' } } })
  const text = renderStatus({ table: t, catalog: { providers: [], models: {} } })
  assert.ok(text.includes('trae'))
  assert.ok(text.includes('deepseek-v4.1-flash'))
})

test('renderStatus prints catalog verification when catalog supplied', () => {
  const t = normalizeRouteTable({ routes: { code: { provider: 'trae', model: 'deepseek-v4.1-flash' } } })
  const catalog = {
    providers: [{ id: 'trae', name: 'TRAE' }],
    models: { trae: [{ provider: 'trae', id: 'deepseek-v4.1-flash', name: 'DeepSeek', inputModalities: ['text'] }] },
  }
  const text = renderStatus({ table: t, catalog })
  assert.match(text, /catalog|目录|verif/i)
})

test('renderStatus flags a model absent from the catalog', () => {
  const t = normalizeRouteTable({ routes: { code: { provider: 'trae', model: 'ghost-model' } } })
  const catalog = {
    providers: [{ id: 'trae', name: 'TRAE' }],
    models: { trae: [{ provider: 'trae', id: 'real-model', name: 'Real' }] },
  }
  const text = renderStatus({ table: t, catalog })
  assert.match(text, /not found|missing|不在目录|未找到/i)
})
