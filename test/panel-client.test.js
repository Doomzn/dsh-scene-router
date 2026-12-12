/**
 * Task 4 客户端面板测试：源码文本校验型（不执行浏览器/React 代码）。
 * 读 lib/client.js 源字符串，断言 ModuleLoader / slot 注册 / iframe srcDoc /
 * error boundary / 三端点 / 三块编辑区 / datalist / iframe sandbox 全部就位。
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

test('client.js srcDoc 含三块编辑区（routeTable/quotaTable/guardEnabled）与 model datalist', () => {
  assert.match(src, /routeTable[\s\S]*quotaTable[\s\S]*guardEnabled/, 'srcDoc 三块编辑区不齐')
  assert.match(src, /<textarea[^>]*routeTable/, '缺 routeTable 编辑区')
  assert.match(src, /<textarea[^>]*quotaTable/, '缺 quotaTable 编辑区')
  assert.match(src, /id="guardEnabled"/, '缺 guardEnabled 开关')
  assert.match(src, /<datalist[^>]*>/, '缺 datalist')
  assert.match(src, /<\/datalist>/, 'datalist 未闭合')
})

test('client.js srcDoc 三处 fetch 指向面板服务绝对地址 127.0.0.1:17866，无裸相对 /api', () => {
  assert.match(src, /var\s+BASE\s*=\s*['"]http:\/\/127\.0\.0\.1:17866['"]/, '缺面板服务 BASE 常量 http://127.0.0.1:17866')
  assert.match(src, /fetch\(\s*BASE\s*\+\s*['"]\/api\/config['"]\s*\)/, 'GET /api/config 未用绝对地址')
  assert.match(src, /fetch\(\s*BASE\s*\+\s*['"]\/api\/models['"]\s*\)/, 'GET /api/models 未用绝对地址')
  assert.match(src, /fetch\(\s*BASE\s*\+\s*['"]\/api\/config['"]\s*,/, 'POST /api/config 未用绝对地址')
  assert.doesNotMatch(src, /fetch\(\s*['"]\/api\//, '仍有裸相对路径 fetch(/api/...)')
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
