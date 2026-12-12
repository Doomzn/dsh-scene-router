// lib/server.js —— 面板本地 HTTP 服务：仅绑 127.0.0.1，三端点。
import { createServer } from 'node:http'
import { validateConfig, normalizePayload } from './panel-config.js'

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,HEAD,POST,OPTIONS',
  'access-control-allow-headers': '*',
}

function json(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', ...CORS_HEADERS })
  res.end(JSON.stringify(body))
}
export async function createPanelServer({ getConfig, getModels, saveConfig, port = 17866, host = '127.0.0.1' }) {
  const server = createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS)
      res.end()
      return
    }
    try {
      const u = new URL(req.url, 'http://' + host)
      if (req.method === 'GET' && u.pathname === '/api/config') return json(res, 200, { ok: true, config: await getConfig() })
      if (req.method === 'GET' && u.pathname === '/api/models') return json(res, 200, { ok: true, models: await getModels() })
      if (req.method === 'POST' && u.pathname === '/api/config') {
        let raw = ''
        for await (const chunk of req) raw += chunk
        let cfg
        try { cfg = JSON.parse(raw) } catch { return json(res, 400, { ok: false, errors: [{ field: 'body', message: 'JSON 解析失败' }] }) }
        const check = validateConfig(cfg)
        if (!check.ok) return json(res, 400, { ok: false, errors: check.errors })
        await saveConfig(normalizePayload(cfg))
        return json(res, 200, { ok: true })
      }
      return json(res, 404, { ok: false, error: 'not found' })
    } catch (err) {
      return json(res, 500, { ok: false, error: String(err?.message ?? err) })
    }
  })
  await new Promise((resolve, reject) => server.listen(port, host, resolve).on('error', reject))
  const actualPort = server.address().port
  return { server, port: actualPort, close: () => new Promise((r) => server.close(r)) }
}
