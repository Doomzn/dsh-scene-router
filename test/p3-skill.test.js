import test from 'node:test'
import assert from 'node:assert/strict'
import { skillText } from '../lib/skill.js'
import { SCENE_IDS } from '../lib/scenes.js'

test('P3 skill 文本含派活前报路线指令', () => {
  const text = skillText({ table: { routes: {} } })
  assert.match(text, /route_for/)
  assert.match(text, /一句话报出路线/)
  assert.match(text, /unknown/)
  assert.match(text, /用户明说 > 路由表 > general/)
})

test('P3 skill 表随实时配置变化（模型不写死在源码）', () => {
  const a = skillText({ table: { routes: { code: { provider: 'trae', model: 'deepseek-v4.1-flash' } } } })
  const b = skillText({ table: { routes: { code: { provider: 'trae', model: 'glm-5.3-flash' } } } })
  assert.match(a, /code: trae\/deepseek-v4\.1-flash/)
  assert.match(b, /code: trae\/glm-5\.3-flash/)
  assert.notEqual(a, b)
})

test('P3 skill 列出全部 11 场景，main-only 与 unfilled 有标注', () => {
  const text = skillText({ table: { routes: {} } })
  for (const id of SCENE_IDS) assert.match(text, new RegExp('- ' + id + ':'))
  assert.match(text, /architecture: unfilled \(主模型\) \[main-only\]/)
})
