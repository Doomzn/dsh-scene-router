import test from 'node:test'
import assert from 'node:assert/strict'
import { skillText } from '../lib/skill.js'
import { SCENE_IDS } from '../lib/scenes.js'
import { emptyRouteTable } from '../lib/routes.js'

test('skill lists all 11 scenes and tells the model to report route before dispatch', () => {
  const text = skillText({ table: emptyRouteTable() })
  for (const id of SCENE_IDS) assert.ok(text.includes(id), 'missing scene ' + id)
  assert.ok(text.includes('route_for'))
  assert.ok(text.includes('scene-router'))
  assert.ok(text.includes('派活前'))
})

test('skill reflects the live table, not a hardcoded copy', () => {
  const t = emptyRouteTable()
  t.routes.code = { provider: 'trae', model: 'deepseek-v4.1-flash', reasoningEffort: 'medium' }
  const text = skillText({ table: t })
  assert.ok(text.includes('deepseek-v4.1-flash'))
  assert.ok(text.includes('medium'))
})

test('skill marks architecture and general as main-only and blank rows as main model', () => {
  const text = skillText({ table: emptyRouteTable() })
  assert.ok(text.includes('architecture'))
  assert.ok(text.includes('general'))
  assert.ok(text.includes('主模型'))
  assert.ok(text.includes('unfilled') || text.includes('未填'))
})
