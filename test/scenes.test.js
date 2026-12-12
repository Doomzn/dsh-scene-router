import test from 'node:test'
import assert from 'node:assert/strict'
import { SCENE_IDS, SCENES, getScene, isSceneId, MAIN_ONLY_SCENES } from '../lib/scenes.js'

const EXPECTED = [
  'local-docs', 'office', 'data-analysis', 'code', 'architecture',
  'vision', 'cad', 'research', 'web', 'writing', 'general',
]

test('scene ids are the fixed 11, in order, no additions', () => {
  assert.deepEqual(SCENE_IDS, EXPECTED)
})

test('SCENES entries carry id, name, requires and main flag', () => {
  assert.equal(SCENES.length, 11)
  for (const s of SCENES) {
    assert.equal(typeof s.id, 'string')
    assert.equal(typeof s.name, 'string')
    assert.ok(Array.isArray(s.requires))
    assert.equal(typeof s.main, 'boolean')
  }
})

test('architecture and general are main-only', () => {
  assert.deepEqual(MAIN_ONLY_SCENES, ['architecture', 'general'])
  for (const id of MAIN_ONLY_SCENES) assert.equal(getScene(id).main, true)
  for (const id of EXPECTED.filter(x => !MAIN_ONLY_SCENES.includes(x))) assert.equal(getScene(id).main, false)
})

test('requires capability tags match the handoff table', () => {
  assert.deepEqual(getScene('local-docs').requires, ['long-context'])
  assert.deepEqual(getScene('office').requires, ['tools'])
  assert.deepEqual(getScene('data-analysis').requires, ['tools', 'code-exec'])
  assert.deepEqual(getScene('code').requires, ['code'])
  assert.deepEqual(getScene('architecture').requires, ['strong-reasoning'])
  assert.deepEqual(getScene('vision').requires, ['image-input'])
  assert.deepEqual(getScene('cad').requires, ['tools', 'long-context'])
  assert.deepEqual(getScene('research').requires, ['search', 'long-context'])
  assert.deepEqual(getScene('web').requires, ['tools'])
  assert.deepEqual(getScene('writing').requires, ['long-form'])
  assert.deepEqual(getScene('general').requires, [])
})

test('isSceneId / getScene reject unknown ids', () => {
  assert.equal(isSceneId('general'), true)
  assert.equal(isSceneId('nope'), false)
  assert.equal(isSceneId(undefined), false)
  assert.equal(getScene('nope'), undefined)
})
