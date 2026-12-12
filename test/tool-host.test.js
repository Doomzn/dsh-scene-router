import test from 'node:test'
import assert from 'node:assert/strict'
import { toolDefinition, TOOL_NAME } from '../lib/tool-host.js'

test('route_for definition has the host-required shape', async () => {
  const def = toolDefinition({ execute: async () => ({ unknown: true }) })
  assert.equal(def.name, TOOL_NAME)
  assert.equal(typeof def.description, 'string')
  assert.equal(def.parameters.scene.type, 'string')
  assert.equal(def.output.schema.type, 'object')
  assert.equal(typeof def.output.render, 'function')
  const blocks = def.output.render({}, { provider: 'p', model: 'm', unknown: false })
  assert.equal(blocks[0].type, 'text')
  assert.ok(blocks[0].text.includes('"model"'))
})

test('route_for render keeps unknown honest', () => {
  const def = toolDefinition({ execute: async () => ({}) })
  const blocks = def.output.render({}, null)
  assert.ok(blocks[0].text.includes('unknown'))
})
