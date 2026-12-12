import test from 'node:test'
import assert from 'node:assert/strict'
import { createPanelServer } from '../lib/server.js'

const goodConfig = () => ({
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

async function withServer(opts, fn) {
  const handle = await createPanelServer({ port: 0, ...opts })
  try {
    return await fn('http://127.0.0.1:' + handle.port, handle)
  } finally {
    await handle.close()
  }
}

test('GET /api/config 回注入的 config', async () => {
  const cfg = goodConfig()
  await withServer({ getConfig: async () => cfg }, async (base) => {
    const res = await fetch(base + '/api/config')
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { ok: true, config: cfg })
  })
})

test('GET /api/models 回注入的 models', async () => {
  const models = ['a/m1', 'b/m2']
  await withServer({ getModels: async () => models }, async (base) => {
    const res = await fetch(base + '/api/models')
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { ok: true, models })
  })
})

test('POST /api/config 成功：规整后 body 交给 saveConfig 并回 {ok:true}', async () => {
  let saved
  await withServer({ saveConfig: async (payload) => { saved = payload } }, async (base) => {
    const input = { ...goodConfig(), extra: 'drop-me' }
    const res = await fetch(base + '/api/config', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { ok: true })
    assert.ok(saved, 'saveConfig 被调用')
    assert.deepEqual(Object.keys(saved).sort(), ['guardEnabled', 'quotaTable', 'routeTable'])
    assert.equal(saved.guardEnabled, true)
    assert.equal(saved.extra, undefined)
    assert.deepEqual(saved.routeTable, input.routeTable)
    assert.deepEqual(saved.quotaTable, input.quotaTable)
  })
})

test('POST /api/config 校验失败：400 {ok:false,errors}', async () => {
  let saveCalled = false
  await withServer({ saveConfig: async () => { saveCalled = true } }, async (base) => {
    const bad = {
      routeTable: { routes: { 'no-such': { provider: 'p', model: 'm' } } },
      quotaTable: {},
    }
    const res = await fetch(base + '/api/config', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(bad),
    })
    assert.equal(res.status, 400)
    const body = await res.json()
    assert.equal(body.ok, false)
    assert.ok(Array.isArray(body.errors) && body.errors.length > 0)
    assert.ok(body.errors.some(e => e.field === 'routeTable.no-such'))
    assert.equal(saveCalled, false, '校验失败不应调用 saveConfig')
  })
})

test('未知路径回 404', async () => {
  await withServer({}, async (base) => {
    const res = await fetch(base + '/nope')
    assert.equal(res.status, 404)
    assert.deepEqual(await res.json(), { ok: false, error: 'not found' })
  })
})

test('OPTIONS /api/config 预检回 204 且带完整 CORS 头；普通 GET 也带 CORS 头', async () => {
  await withServer({ getConfig: async () => ({}) }, async (base) => {
    const preflight = await fetch(base + '/api/config', {
      method: 'OPTIONS',
      headers: {
        'origin': 'http://127.0.0.1:51108',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    })
    assert.equal(preflight.status, 204, 'OPTIONS 预检应回 204')
    assert.match(preflight.headers.get('access-control-allow-origin') || '', /\*/, '预检缺 allow-origin')
    assert.match(preflight.headers.get('access-control-allow-methods') || '', /POST/, '预检 allow-methods 缺 POST')
    const preflightAllowHeaders = (preflight.headers.get('access-control-allow-headers') || '').toLowerCase()
    assert.ok(preflightAllowHeaders === '*' || preflightAllowHeaders.includes('content-type'), '预检 allow-headers 需允许 content-type（* 通配或显式列出均可）')

    const get = await fetch(base + '/api/config')
    assert.equal(get.status, 200)
    assert.match(get.headers.get('access-control-allow-origin') || '', /\*/, 'GET 缺 allow-origin')
    assert.match(get.headers.get('access-control-allow-methods') || '', /POST/, 'GET allow-methods 缺 POST')
    const getAllowHeaders = (get.headers.get('access-control-allow-headers') || '').toLowerCase()
    assert.ok(getAllowHeaders === '*' || getAllowHeaders.includes('content-type'), 'GET allow-headers 需允许 content-type（* 通配或显式列出均可）')
  })
})
