/**
 * Task 4 客户端面板测试：源码文本校验型（不执行浏览器/React 代码）。
 * 读 lib/client.js 源字符串，断言 ModuleLoader / slot 注册 / iframe srcDoc /
 * error boundary / 三端点 / 三块编辑区 / provider-model 下拉 / iframe sandbox 全部就位。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const src = readFileSync(resolve(__dirname, '../lib/client.js'), 'utf8')

test('client.js 用 window.__ModuleLoader__.load({id,factory:(require)=>...}) 范式', () => {
  assert.match(src, /window\.__ModuleLoader__\.load\s*\(/, '缺 ModuleLoader.load')
  assert.match(src, /factory\s*:\s*\(?require\)?\s*=>/, '缺 factory:(require)=> 形式')
  assert.match(src, /const\s+React\s*=\s*require\(['"]react['"]\)/, '缺 require("react")')
  assert.match(src, /return\s*\{[^}]*PanelIcon[^}]*PageComponent[^}]*\}/s, 'factory 须 return {PanelIcon,PageComponent}')
})

test('client.js 的 ModuleLoader id 必须等于包名（宿主 client-modules 按包名认领 bundle）', () => {
  // 真机回归：曾写 id:'dsh-scene-router-panel'，与所有可用先例（yushe/kanban/workbench 用包名）不一致，
  // 宿主 client-modules 组 combo 后按包名 require，id 不符则模块永不物化 → 左栏无图标、面板服务也不被拉起。
  const head = src.slice(src.indexOf('__ModuleLoader__.load('))
  const m = head.slice(0, 600).match(/\bid\s*:\s*['"]([^'"]+)['"]/)
  assert.ok(m, '未找到 ModuleLoader id')
  assert.equal(m[1], 'dsh-scene-router', 'ModuleLoader id 必须是包名 dsh-scene-router')
})

test('client.js 注册 sidebar.panellist 与 main 两个 slot（PANEL_ID/场景路由/order 20）', () => {
  assert.match(src, /PANEL_ID\s*=\s*['"]dsh-scene-router:settings['"]/, 'PANEL_ID 错误')
  assert.match(src, /ctx\.slots\.inject\(['"]sidebar\.panellist['"]\s*,/, '缺 sidebar.panellist inject')
  assert.match(src, /ctx\.slots\.register\(\s*\{[^}]*name\s*:\s*['"]sidebar\.panellist['"][^}]*id\s*:\s*PANEL_ID[^}]*order\s*:\s*20[^}]*label\s*:\s*['"]场景路由['"][^}]*\}/s, '侧栏注册参数不齐')
  assert.match(src, /ctx\.slots\.inject\(['"]main['"]\s*,/, '缺 main inject')
  assert.match(src, /ctx\.slots\.register\(\s*\{[^}]*name\s*:\s*['"]main['"][^}]*key\s*:\s*PANEL_ID[^}]*\}/s, 'main 注册缺 key')
})

test('client.js 用 iframe srcDoc 内联整页并设置 sandbox 权限', () => {
  assert.match(src, /React\.createElement\(\s*['"]iframe['"]/, '缺 iframe')
  assert.match(src, /srcDoc\s*:\s*PANEL_HTML/, 'iframe 未用 srcDoc 内联 PANEL_HTML')
  assert.match(src, /sandbox\s*:\s*SANDBOX/, 'iframe 缺 sandbox')
  assert.match(src, /allow-scripts\s+allow-same-origin\s+allow-popups\s+allow-forms\s+allow-popups-to-escape-sandbox/, 'sandbox 权限不全')
})

test('client.js 用 ErrorBoundary class + componentDidCatch 兜底，不把异常抛给宿主', () => {
  assert.match(src, /class\s+ErrorBoundary\s+extends\s+React\.Component/, '缺 ErrorBoundary class')
  assert.match(src, /componentDidCatch\s*\(/, '缺 componentDidCatch')
  assert.match(src, /React\.createElement\(\s*ErrorBoundary\s*,/, 'PageComponent 未被 ErrorBoundary 包裹')
})

test('client.js 覆盖 GET /api/config、GET /api/models、POST /api/config 三端点且 fetch 都有 catch', () => {
  assert.match(src, /fetch\(\s*BASE\s*\+\s*['"]\/api\/config['"]\s*\)/, '缺 GET /api/config')
  assert.match(src, /fetch\(\s*BASE\s*\+\s*['"]\/api\/models['"]\s*\)/, '缺 GET /api/models')
  assert.match(src, /fetch\(\s*BASE\s*\+\s*['"]\/api\/config['"]\s*,/, '缺 POST /api/config 调用')
  assert.match(src, /method\s*:\s*['"]POST['"]/, '缺 method POST')
  const catches = src.match(/\.catch\s*\(/g) || []
  assert.ok(catches.length >= 3, '三处 fetch 都要 catch，实际 ' + catches.length)
})

test('client.js srcDoc 含三块编辑区（routeTable/quotaTable/guardEnabled）与 provider/model 下拉', () => {
  assert.match(src, /routeTable[\s\S]*quotaTable[\s\S]*guardEnabled/, 'srcDoc 三块编辑区不齐')
  assert.match(src, /<textarea[^>]*routeTable/, '缺 routeTable 编辑区')
  assert.match(src, /<textarea[^>]*quotaTable/, '缺 quotaTable 编辑区')
  assert.match(src, /id="guardEnabled"/, '缺 guardEnabled 开关')
  // 主人 m05648：不要手写，尽量选。provider / model 必须是 <select>，不能再是 input+datalist。
  assert.match(src, /<select id="provider"[^>]*>/, '快速填充的 provider 应是 select')
  assert.match(src, /<select id="model"[^>]*>/, '快速填充的 model 应是 select')
  assert.doesNotMatch(src, /<datalist/, '不应再有 datalist（改成下拉了）')
  assert.doesNotMatch(src, /id="modelPick"/, '不应再有一行手打 provider/model 的输入框')
})

test('client.js srcDoc 三处 fetch 指向面板服务绝对地址 127.0.0.1:17866，无裸相对 /api', () => {
  assert.match(src, /var\s+BASE\s*=\s*['"]http:\/\/127\.0\.0\.1:17866['"]/, '缺面板服务 BASE 常量 http://127.0.0.1:17866')
  assert.match(src, /fetch\(\s*BASE\s*\+\s*['"]\/api\/config['"]\s*\)/, 'GET /api/config 未用绝对地址')
  assert.match(src, /fetch\(\s*BASE\s*\+\s*['"]\/api\/models['"]\s*\)/, 'GET /api/models 未用绝对地址')
  assert.match(src, /fetch\(\s*BASE\s*\+\s*['"]\/api\/config['"]\s*,/, 'POST /api/config 未用绝对地址')
  assert.doesNotMatch(src, /fetch\(\s*['"]\/api\//, '仍有裸相对路径 fetch(/api/...)')
})

/**
 * 真机回归（m05506 截图）：面板顶部显示「模型列表已加载（0 个）」、两张表都是 {}，
 * 但服务端实测 GET /api/config 返回 {ok:true,config:{...11 场景}}、GET /api/models 返回
 * {ok:true,models:[...24]}。原因是内联脚本按裸 config / 裸数组解包，没剥外层信封。
 * 这条测试不只看源码文本：它把 PANEL_HTML 里的 <script> 抠出来，用假 DOM + 假 fetch
 * 真跑一遍 loadConfig()/loadModels()，喂的就是服务端真实信封形状。
 */
function extractPanelScript() {
  const start = src.indexOf('var PANEL_HTML = ')
  assert.ok(start >= 0, '未找到 PANEL_HTML 定义')
  const openTick = src.indexOf('`', start)
  const closeTick = src.lastIndexOf('`')
  assert.ok(openTick > 0 && closeTick > openTick, 'PANEL_HTML 模板字符串未闭合')
  const html = src.slice(openTick + 1, closeTick)
  const m = html.match(/<script>([\s\S]*?)<\/script>/)
  assert.ok(m, 'PANEL_HTML 里没有内联 <script>')
  return m[1]
}

function makeDom() {
  const nodes = new Map()
  function node(id) {
    if (!nodes.has(id)) {
      const el = {
        id,
        value: '',
        textContent: '',
        className: '',
        checked: false,
        children: [],
        listeners: {},
        appendChild(child) { this.children.push(child); return child },
        addEventListener(name, fn) { this.listeners[name] = fn }
      }
      // 真 DOM 里 host.innerHTML = '' 会清空子节点；假 DOM 若只存字符串，
      // renderScenes 重渲染就会把新行叠在旧行后面（一键填入后断言会读到旧行）。
      let html = ''
      Object.defineProperty(el, 'innerHTML', {
        get() { return html },
        set(v) { html = String(v); if (html === '') this.children.length = 0 }
      })
      nodes.set(id, el)
    }
    return nodes.get(id)
  }
  return {
    nodes,
    document: {
      getElementById: node,
      // 场景表是脚本用 createElement 现搭的（div/span/input），假 DOM 得给齐最小外壳，
      // 否则 renderScenes 一碰 appendChild 就抛，面板只能停在「正在读取配置…」。
      createElement(tag) {
        const el = {
          tag,
          value: '',
          textContent: '',
          className: '',
          title: '',
          placeholder: '',
          checked: false,
          children: [],
          listeners: {},
          appendChild(child) { this.children.push(child); return child },
          addEventListener(name, fn) { this.listeners[name] = fn }
        }
        // 下拉是 setOptions 每次先 innerHTML='' 再逐个 appendChild 重建的；
        // 假 DOM 若不清 children，选一次 provider 就会把选项叠成一长串。
        let html = ''
        Object.defineProperty(el, 'innerHTML', {
          get() { return html },
          set(v) { html = String(v); if (html === '') this.children.length = 0 }
        })
        return el
      },
      addEventListener(name, fn) { node('__document__').listeners[name] = fn }
    }
  }
}

async function runPanel(payloadByPath) {
  const script = extractPanelScript()
  const dom = makeDom()
  const calls = []
  const fetchStub = (url, init) => {
    calls.push({ url, init })
    const path = String(url).replace(/^https?:\/\/127\.0\.0\.1:17866/, '')
    const body = payloadByPath[path]
    if (body === undefined) return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) })
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) })
  }
  // eslint-disable-next-line no-new-func
  new Function('document', 'fetch', script)(dom.document, fetchStub)
  const boot = dom.document.getElementById('__document__').listeners.DOMContentLoaded
  assert.ok(typeof boot === 'function', '面板脚本未注册 DOMContentLoaded 引导')
  boot()
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0))
  return { dom, calls }
}

test('面板真跑：服务端 {ok,config} 信封必须剥开回填两张表（真机曾显示 {}）', async () => {
  const routeTable = { version: 1, routes: { office: { provider: 'workbuddy', model: 'hy4flash-free' } } }
  const quotaTable = { pools: { qwen: { members: ['a', 'b'] } } }
  const { dom } = await runPanel({
    '/api/config': { ok: true, config: { routeTable, quotaTable, guardEnabled: true } },
    '/api/models': { ok: true, models: ['qwen/qwen3.8-flash-next', 'workbuddy/hy4flash-free'] }
  })
  const routeValue = dom.document.getElementById('routeTable').value
  const quotaValue = dom.document.getElementById('quotaTable').value
  assert.notEqual(routeValue.trim(), '{}', '路由表被回填成 {} —— 没有剥 {ok,config} 信封')
  assert.deepEqual(JSON.parse(routeValue), routeTable, '路由表内容与 /api/config 的 config.routeTable 不一致')
  assert.deepEqual(JSON.parse(quotaValue), quotaTable, '配额轮换表内容不一致')
  assert.equal(dom.document.getElementById('guardEnabled').checked, true, 'guardEnabled 未回填')
})

test('面板真跑：服务端 {ok,models} 信封必须剥开填进 provider/model 下拉（真机曾显示 0 个）', async () => {
  const models = ['qwen/qwen3.8-flash-next', 'workbuddy/hy4flash-free', 'trae/deepseek-v4.1-flash']
  const { dom } = await runPanel({
    '/api/config': { ok: true, config: { routeTable: {}, quotaTable: {}, guardEnabled: false } },
    '/api/models': { ok: true, models }
  })
  const providers = dom.document.getElementById('provider').children.map((c) => c.value)
  assert.deepEqual(providers, ['qwen', 'trae', 'workbuddy'], 'provider 下拉应来自 /api/models，实际 ' + JSON.stringify(providers))
  assert.deepEqual(
    dom.document.getElementById('model').children.map((c) => c.value),
    ['qwen3.8-flash-next'],
    'model 下拉应只列当前 provider 的模型'
  )
  assert.match(dom.document.getElementById('msg').textContent, new RegExp(String(models.length)), '提示里的模型数应为 ' + models.length)
})

test('面板真跑：模型名自带斜杠时只在第一个斜杠处切分（qwenwork/frontier-1 不能切坏）', async () => {
  const { dom } = await runPanel({
    '/api/config': { ok: true, config: { routeTable: {}, quotaTable: {}, guardEnabled: false } },
    '/api/models': { ok: true, models: ['magpie/qwenwork/frontier-1'] }
  })
  assert.deepEqual(dom.document.getElementById('provider').children.map((c) => c.value), ['magpie'], 'provider 应为 magpie')
  assert.deepEqual(
    dom.document.getElementById('model').children.map((c) => c.value),
    ['qwenwork/frontier-1'],
    'model 应保留 qwenwork/frontier-1 的斜杠'
  )
})

test('面板真跑：切换 provider 后 model 下拉跟着换，并自动落到该 provider 的第一个模型', async () => {
  const { dom } = await runPanel({
    '/api/config': {
      ok: true,
      config: { routeTable: { version: 1, routes: { office: { provider: 'qwen', model: 'q3' } } }, quotaTable: {}, guardEnabled: false }
    },
    '/api/models': { ok: true, models: ['qwen/q3', 'qwen/q4', 'workbuddy/hy4flash-free'] }
  })
  const pick = dom.document.getElementById('provider')
  pick.value = 'workbuddy'
  pick.listeners.change()
  assert.deepEqual(
    dom.document.getElementById('model').children.map((c) => c.value),
    ['hy4flash-free'],
    '切到 workbuddy 后 model 下拉应只剩 workbuddy 的模型'
  )
  assert.equal(dom.document.getElementById('model').value, 'hy4flash-free', 'model 应自动落到第一个可用模型')
})

test('面板真跑：POST /api/config 发出的 body 是 {routeTable,quotaTable,guardEnabled} 三键', async () => {
  const { dom, calls } = await runPanel({
    '/api/config': { ok: true, config: { routeTable: { routes: {} }, quotaTable: {}, guardEnabled: false } },
    '/api/models': { ok: true, models: [] }
  })
  const routeTable = { version: 2, routes: { code: { provider: 'qwen', model: 'q3' } } }
  dom.document.getElementById('routeTable').value = JSON.stringify(routeTable)
  dom.document.getElementById('quotaTable').value = '{"pools":{}}'
  dom.document.getElementById('guardEnabled').checked = true
  dom.document.getElementById('save').listeners.click()
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0))
  const post = calls.filter((c) => c.init && c.init.method === 'POST').pop()
  assert.ok(post, '点保存没有发出 POST /api/config')
  const sent = JSON.parse(post.init.body)
  assert.deepEqual(sent, { routeTable, quotaTable: { pools: {} }, guardEnabled: true })
})

test('面板真跑：provider/model 两栏都空的场景必须从路由表里剔掉（否则服务端 400）', async () => {
  const { dom, calls } = await runPanel({
    '/api/config': {
      ok: true,
      config: {
        routeTable: {
          version: 1,
          routes: {
            code: { provider: 'qwen', model: 'q3' },
            office: { provider: 'workbuddy', model: 'hy4flash-free' }
          }
        },
        quotaTable: {},
        guardEnabled: false
      }
    },
    '/api/models': { ok: true, models: ['qwen/q3'] }
  })
  // 模拟主人把「办公」这一行的 provider 与 model 都清空（行内是下拉，走 change）
  const sceneRows = dom.document.getElementById('sceneList').children
    .filter((c) => c.className === 'scene')
    .map((c) => c.children.filter((x) => x.tag === 'select'))
  const officeRow = sceneRows[1]
  assert.equal(officeRow.length, 2, '每个场景行应有 provider 与 model 两个下拉')
  officeRow[0].value = ''
  officeRow[0].listeners.change()
  officeRow[1].value = ''
  officeRow[1].listeners.change()
  const raw = JSON.parse(dom.document.getElementById('routeTable').value)
  assert.deepEqual(Object.keys(raw.routes), ['code'], '空行没被剔掉：' + Object.keys(raw.routes).join(','))
  assert.equal(raw.routes.code.provider, 'qwen', '有值的行被误删')

  dom.document.getElementById('save').listeners.click()
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0))
  const post = calls.filter((c) => c.init && c.init.method === 'POST').pop()
  assert.ok(post, '点保存没有发出 POST /api/config')
  const sent = JSON.parse(post.init.body)
  assert.deepEqual(Object.keys(sent.routeTable.routes), ['code'], 'POST 里仍带着空行')
})

test('面板真跑：快速填充把 provider/model 一键写进选中的场景并标记未保存', async () => {
  const { dom } = await runPanel({
    '/api/config': {
      ok: true,
      config: {
        routeTable: { version: 1, routes: { code: { provider: 'qwen', model: 'q3' } } },
        quotaTable: {},
        guardEnabled: false
      }
    },
    '/api/models': { ok: true, models: ['qwen/q3', 'workbuddy/hy4flash-free'] }
  })
  // 场景下拉必须由脚本填满（否则主人选不了目标场景）
  const scenePick = dom.document.getElementById('scenePick')
  assert.ok(scenePick.children.length >= 11, '场景下拉只有 ' + scenePick.children.length + ' 项')
  assert.equal(scenePick.children[0].value, 'local-docs', '场景下拉第一项应是 local-docs')
  assert.doesNotMatch(dom.document.getElementById('footHint').innerHTML, /dot/, '初始不应显示未保存黄点')

  const providerPick = dom.document.getElementById('provider')
  providerPick.value = 'workbuddy'
  providerPick.listeners.change()
  dom.document.getElementById('model').value = 'hy4flash-free'
  scenePick.value = 'office'
  dom.document.getElementById('applyModel').listeners.click()

  const raw = JSON.parse(dom.document.getElementById('routeTable').value)
  assert.deepEqual(raw.routes.office, { provider: 'workbuddy', model: 'hy4flash-free', fallbacks: [] }, '一键填入没写进 office')
  assert.equal(raw.routes.code.provider, 'qwen', '一键填入误改了别的场景')
  const officeRow = dom.document.getElementById('sceneList').children
    .filter((c) => c.className === 'scene')[1]
    .children.filter((x) => x.tag === 'select')
  assert.equal(officeRow[0].value, 'workbuddy', '左侧行没跟着刷新')
  assert.match(dom.document.getElementById('footHint').innerHTML, /dot/, '未保存应显示黄点')
})

test('面板真跑：保存成功后底部提示回到干净状态', async () => {
  const { dom } = await runPanel({
    '/api/config': { ok: true, config: { routeTable: { routes: {} }, quotaTable: {}, guardEnabled: false } },
    '/api/models': { ok: true, models: [] }
  })
  dom.document.getElementById('guardEnabled').listeners.change()
  assert.match(dom.document.getElementById('footHint').innerHTML, /dot/, '改守卫应标记未保存')
  dom.document.getElementById('save').listeners.click()
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0))
  assert.equal(dom.document.getElementById('footHint').textContent, '已保存', '保存后底部提示应为已保存')
})

test('client.js 必须在 plugin 对象上声明 inject:["slots"]（cordis 未 inject 就取 ctx.slots 会抛错）', () => {
  // 真机回归：宿主 cordis 的 ReflectService 在未声明 inject 时读 ctx.slots 会抛
  // 'cannot get property "slots" without inject'；本插件 apply() 里两处 try/catch 把它
  // 静默吞掉，表现就是"插件已加载但左栏无图标"。先例 kanban 返回 { apply, inject: [...] }、
  // yushe 导出 { inject: ["slots"], apply }。
  assert.match(src, /inject\s*:\s*\[[^\]]*['"]slots['"]/, 'plugin 对象必须声明 inject: ["slots"]')
  const ret = src.slice(src.lastIndexOf('return {'))
  assert.match(ret, /inject\s*:\s*\[[^\]]*['"]slots['"]/, 'factory 的 return 对象里必须带 inject: ["slots"]')
})
