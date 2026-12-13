/**
 * dsh-scene-router 客户端面板（Task 4）。
 * 浏览器半端：ModuleLoader 包裹，slot 注册侧栏图标 + 整页 iframe；
 * iframe 内 vanilla JS 直接 fetch 同源 /api/config 与 /api/models。
 * 客户端插件绝不抛：ErrorBoundary + 每处 fetch 的 catch 兜底。
 */
window.__ModuleLoader__.load({
  // 宿主 client-modules 按 Loader 行名（=包名）认领 bundle 并按包名 require 物化，
  // 这里必须是包名本身；写成 'dsh-scene-router-panel' 会导致模块永不物化、左栏无图标。
  id: 'dsh-scene-router',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    const React = require('react')

    var PANEL_ID = 'dsh-scene-router:settings'
    var SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-forms allow-popups-to-escape-sandbox'

    var PANEL_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>场景路由 · 设置</title>
<style>
:root{
  --bg:#f4f5f7;--surface:#fff;--surface-2:#fafbfc;
  --line:#e6e8ec;--line-2:#d6dae1;
  --ink:#14171c;--ink-2:#4b5563;--ink-3:#8b93a1;
  --accent:#2f6df6;--accent-soft:#eaf0fe;
  --ok:#127a4b;--ok-soft:#e7f6ee;--bad:#b4361c;--bad-soft:#fdeeea;
  --radius:12px;
}
*{box-sizing:border-box}
html,body{height:100%}
body{
  margin:0;padding:0 0 76px;background:var(--bg);color:var(--ink);
  font:13px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;
  -webkit-font-smoothing:antialiased;
}
::selection{background:var(--accent-soft)}
.wrap{max-width:1060px;margin:0 auto;padding:22px 24px 0}
.top{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin:0 0 18px}
h1{font-size:19px;font-weight:600;letter-spacing:.2px;margin:0}
.sub{margin:5px 0 0;color:var(--ink-3);font-size:12px}
.status{
  display:inline-flex;align-items:center;gap:7px;margin:2px 0 0;padding:5px 11px;
  border-radius:999px;background:var(--ok-soft);color:var(--ok);
  font-size:12px;white-space:nowrap;transition:background .2s,color .2s;
}
.status:before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor;flex:none}
.status.bad{background:var(--bad-soft);color:var(--bad)}
.status.wait{background:#eef0f3;color:var(--ink-3)}
.grid{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:16px;align-items:start}
.col{display:flex;flex-direction:column;gap:16px;min-width:0}
@media (max-width:840px){.grid{grid-template-columns:1fr}}
.card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:0 1px 2px rgba(16,24,40,.04);overflow:hidden}
.card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px 12px;border-bottom:1px solid var(--line)}
.card-body{padding:14px 16px}
h2{font-size:13px;font-weight:600;margin:0}
.hint{margin:3px 0 0;font-size:12px;color:var(--ink-3)}
.hint.bad{color:var(--bad)}
.hint.ok{color:var(--ok)}
.tools{display:flex;align-items:center;gap:8px;flex:none}
.badge{
  display:inline-flex;align-items:center;padding:2px 9px;border-radius:999px;
  background:var(--surface-2);border:1px solid var(--line);color:var(--ink-3);
  font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap;
}
.scenes{display:flex;flex-direction:column}
.scene{
  display:grid;grid-template-columns:126px minmax(0,1fr) minmax(0,1.2fr) 78px;
  gap:8px;align-items:center;padding:7px 0;border-bottom:1px dashed var(--line);
}
.scene:last-child{border-bottom:0}
.scene-name{font-size:12.5px;font-weight:500;line-height:1.3;min-width:0}
.scene-id{display:block;font:11px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--ink-3)}
.inp{
  width:100%;min-width:0;padding:6px 9px;border:1px solid var(--line-2);border-radius:8px;
  background:var(--surface-2);color:var(--ink);font:12px/1.5 inherit;
  transition:border-color .15s,box-shadow .15s,background .15s;
}
.inp::placeholder{color:#a9b0bb}
.inp:hover{border-color:#c3c9d3}
.inp:focus{outline:none;border-color:var(--accent);background:#fff;box-shadow:0 0 0 3px var(--accent-soft)}
.inp.empty{background:#f2f4f7;border-style:dashed}
select.inp{
  appearance:none;cursor:pointer;padding-right:26px;
  background-image:url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%236b7280' stroke-width='1.4' stroke-linecap='round'/%3E%3C/svg%3E");
  background-repeat:no-repeat;background-position:right 9px center;
}
select.inp:focus{background-image:url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%232f6bff' stroke-width='1.4' stroke-linecap='round'/%3E%3C/svg%3E")}
.fb{
  justify-self:end;padding:2px 9px;border-radius:999px;border:1px solid var(--line);
  background:var(--surface-2);color:var(--ink-3);font-size:11px;white-space:nowrap;
}
.fb.zero{color:var(--ink-3);border-style:dashed;background:transparent}
textarea{
  width:100%;min-height:96px;padding:10px 12px;resize:vertical;
  border:1px solid var(--line-2);border-radius:10px;background:var(--surface-2);color:var(--ink);
  font:12px/1.55 ui-monospace,SFMono-Regular,Consolas,monospace;
  transition:border-color .15s,box-shadow .15s,background .15s;
}
textarea.short{min-height:96px}
textarea:focus{outline:none;border-color:var(--accent);background:#fff;box-shadow:0 0 0 3px var(--accent-soft)}
.raw{margin-top:12px}
.raw .hint{margin-top:7px}
.hidden{display:none}
.empty{
  display:flex;gap:8px;align-items:flex-start;margin:0 0 10px;padding:9px 11px;
  border:1px dashed var(--line-2);border-radius:10px;background:var(--surface-2);
  color:var(--ink-3);font-size:12px;
}
.empty code{font:11.5px ui-monospace,Consolas,monospace;background:#eef0f3;border-radius:4px;padding:1px 5px}
.switch{display:inline-flex;align-items:center;gap:10px;cursor:pointer;user-select:none;font-size:12.5px}
.switch input{
  appearance:none;-webkit-appearance:none;position:relative;flex:none;margin:0;
  width:36px;height:20px;border-radius:999px;background:#d5d9e1;cursor:pointer;
  transition:background .18s;
}
.switch input:after{
  content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;
  background:#fff;box-shadow:0 1px 2px rgba(16,24,40,.25);transition:transform .18s;
}
.switch input:checked{background:var(--accent)}
.switch input:checked:after{transform:translateX(16px)}
.switch input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.field{display:flex;flex-direction:column;gap:5px;margin-top:10px}
.field span{font-size:11.5px;color:var(--ink-3)}
.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:10px}
button{font:inherit}
.btn{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  padding:7px 17px;border-radius:9px;border:1px solid var(--accent);
  background:var(--accent);color:#fff;font-size:12.5px;font-weight:500;cursor:pointer;
  transition:filter .15s,transform .06s,background .15s,color .15s,border-color .15s;
}
.btn:hover{filter:brightness(1.06)}
.btn:active{transform:translateY(1px)}
.btn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.btn.ghost{background:transparent;border-color:var(--line-2);color:var(--ink-2);font-weight:400}
.btn.ghost:hover{background:var(--surface-2);border-color:#c3c9d3;color:var(--ink);filter:none}
.btn.block{width:100%;margin-top:12px}
.foot{
  position:fixed;left:0;right:0;bottom:0;z-index:9;
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:11px 24px;background:rgba(255,255,255,.93);
  -webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);
  border-top:1px solid var(--line);
}
.foot .hint{margin:0}
.dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:#b8860b;margin-right:7px;vertical-align:1px}
@media (max-width:640px){
  .wrap{padding:18px 14px 0}
  .top{flex-direction:column;gap:10px}
  .scene{grid-template-columns:1fr 1fr;row-gap:6px}
  .scene-name{grid-column:1 / -1}
  .fb{justify-self:start}
}
</style>
</head>
<body>
<div class="wrap">
  <div class="top">
    <div>
      <h1>场景路由</h1>
      <p class="sub">按场景把请求分发到不同模型 · 保存后即时生效</p>
    </div>
    <p id="msg" class="status">正在读取配置…</p>
  </div>
  <div class="grid">
    <section class="card">
      <div class="card-head">
        <div>
          <h2>场景与模型</h2>
          <p class="hint">主模型留空视为未配置，请求按回退链降级</p>
        </div>
        <div class="tools">
          <span class="badge" id="routeCount">—</span>
          <button id="toggleRaw" class="btn ghost" type="button">编辑 JSON</button>
        </div>
      </div>
      <div class="card-body">
        <div class="scenes" id="sceneList"></div>
        <div id="rawWrap" class="raw hidden">
          <textarea id="routeTable" spellcheck="false" aria-label="路由表"></textarea>
          <p class="hint" id="routeHint">直接编辑完整 JSON，合法即同步到上方</p>
        </div>
      </div>
    </section>
    <div class="col">
      <section class="card">
        <div class="card-head">
          <div>
            <h2>守卫</h2>
            <p class="hint">拦截能力不足的模型被派到高要求场景</p>
          </div>
        </div>
        <div class="card-body">
          <label class="switch" for="guardEnabled">
            <input type="checkbox" id="guardEnabled">
            <span>启用越权守卫</span>
          </label>
        </div>
      </section>
      <section class="card">
        <div class="card-head">
          <div>
            <h2>快速填充</h2>
            <p class="hint">选好场景和模型，一键写入上面那行</p>
          </div>
          <span class="badge" id="modelCount">—</span>
        </div>
        <div class="card-body">
          <div class="two">
            <label class="field"><span>provider</span><select id="provider" class="inp"></select></label>
            <label class="field"><span>model</span><select id="model" class="inp"></select></label>
          </div>
          <label class="field"><span>应用到场景</span><select id="scenePick" class="inp"></select></label>
          <button id="applyModel" class="btn block" type="button">填入该场景</button>
        </div>
      </section>
      <section class="card">
        <div class="card-head">
          <div>
            <h2>配额轮换表</h2>
            <p class="hint">按场景配置备用模型与调用上限</p>
          </div>
        </div>
        <div class="card-body">
          <textarea id="quotaTable" spellcheck="false" aria-label="配额轮换表" placeholder="还没有配置配额轮换，保持 {} 即可"></textarea>
        </div>
      </section>
    </div>
  </div>
</div>
<div class="foot">
  <p class="hint" id="footHint">改动会写回本地面板配置</p>
  <button id="save" class="btn" type="button">保存</button>
</div>
<script>
(function () {
  'use strict'
  var BASE = 'http://127.0.0.1:17866'
  var SCENES = [
    ['local-docs', '资料整理'],
    ['office', '办公'],
    ['data-analysis', '数据分析'],
    ['code', '代码'],
    ['architecture', '总体框架'],
    ['vision', '多模态看图'],
    ['cad', 'CAD / 工程图'],
    ['research', '深度调研'],
    ['web', '网页抓取'],
    ['writing', '长文写作'],
    ['general', '未归类']
  ]
  var routes = {}
  var version = 1
  var dirty = false
  function byId(id) { return document.getElementById(id) }
  function errText(e) { return e && e.message ? e.message : String(e) }
  function say(text, kind) {
    var n = byId('msg')
    n.textContent = text
    n.className = 'status' + (kind ? ' ' + kind : '')
  }
  function markDirty() {
    dirty = true
    byId('footHint').innerHTML = '<span class="dot"></span>有未保存的改动'
  }
  function markClean(text) {
    dirty = false
    byId('footHint').textContent = text || '改动会写回本地面板配置'
  }
  function fillSceneOptions() {
    var sel = byId('scenePick')
    sel.innerHTML = ''
    for (var i = 0; i < SCENES.length; i++) {
      var opt = document.createElement('option')
      opt.value = SCENES[i][0]
      opt.textContent = SCENES[i][1] + ' · ' + SCENES[i][0]
      sel.appendChild(opt)
    }
  }
  function readRoutes(rt) {
    var t = rt && typeof rt === 'object' ? rt : {}
    version = t.version || 1
    return t.routes && typeof t.routes === 'object' ? t.routes : {}
  }
  function writeRaw() {
    byId('routeTable').value = JSON.stringify({ version: version, routes: routes }, null, 2)
  }
  function countRoutes() {
    var n = 0
    for (var i = 0; i < SCENES.length; i++) {
      var r = routes[SCENES[i][0]]
      if (r && (trim(r.provider) || trim(r.model))) n++
    }
    byId('routeCount').textContent = n + ' / ' + SCENES.length + ' 已配置'
  }
  function trim(v) { return String(v == null ? '' : v).replace(/^\s+|\s+$/g, '') }
  function pruneRoutes() {
    for (var i = 0; i < SCENES.length; i++) {
      var id = SCENES[i][0]
      var row = routes[id]
      if (!row || typeof row !== 'object') continue
      // 服务端 validateConfig 要求 provider 与 model 均非空；两栏都空的场景视为未配置，
      // 必须从表里删掉，否则保存会被 400 拒掉。
      if (!trim(row.provider) && !trim(row.model)) delete routes[id]
    }
  }
  function setField(id, field, value) {
    var row = routes[id]
    if (!row || typeof row !== 'object') row = routes[id] = { provider: '', model: '', fallbacks: [] }
    row[field] = value
    pruneRoutes()
    writeRaw()
    var hint = byId('routeHint')
    hint.textContent = '已同步到 JSON'
    hint.className = 'hint ok'
    countRoutes()
    markDirty()
  }
  // 模型目录形如 ['qwen/qwen3.8-flash-next', 'magpie/qwenwork/frontier-1']：
  // 只在第一个斜杠处切分——模型名自己带斜杠（qwenwork/frontier-1）不能切坏。
  var catalog = []
  function parseCatalog(list) {
    var out = []
    for (var i = 0; i < list.length; i++) {
      var id = String(list[i])
      var at = id.indexOf('/')
      if (at <= 0) { out.push({ id: id, provider: id, model: '' }); continue }
      out.push({ id: id, provider: id.slice(0, at), model: id.slice(at + 1) })
    }
    return out
  }
  function providerNames() {
    var seen = {}
    var out = []
    for (var i = 0; i < catalog.length; i++) {
      if (seen[catalog[i].provider]) continue
      seen[catalog[i].provider] = 1
      out.push(catalog[i].provider)
    }
    return out.sort()
  }
  function modelsOf(provider) {
    var out = []
    for (var i = 0; i < catalog.length; i++) {
      if (catalog[i].provider === provider) out.push(catalog[i].model)
    }
    return out
  }
  function addOption(sel, value, label) {
    var opt = document.createElement('option')
    opt.value = value
    opt.textContent = label
    sel.appendChild(opt)
  }
  // 当前值不在目录里也要留住（换过号、目录缺凭据时会这样），否则一渲染就把配置抹了。
  function setOptions(sel, values, current, placeholder) {
    sel.innerHTML = ''
    var seen = {}
    if (current && values.indexOf(current) < 0) {
      addOption(sel, current, current + '（当前）')
      seen[current] = 1
    }
    if (!current) addOption(sel, '', placeholder || '请选择')
    for (var i = 0; i < values.length; i++) {
      if (seen[values[i]]) continue
      addOption(sel, values[i], values[i])
    }
    sel.value = current || ''
  }
  function renderScenes() {
    var host = byId('sceneList')
    host.innerHTML = ''
    for (var i = 0; i < SCENES.length; i++) {
      (function (pair) {
        var id = pair[0]
        var row = routes[id] || null
        var wrap = document.createElement('div')
        wrap.className = 'scene'
        var name = document.createElement('div')
        name.className = 'scene-name'
        name.textContent = pair[1]
        var code = document.createElement('span')
        code.className = 'scene-id'
        code.textContent = id
        name.appendChild(code)
        wrap.appendChild(name)
        // 目录加载成功就只给下拉选，不让人手打 provider/model；
        // 目录为空（没凭据/取数失败）才退回输入框，免得彻底改不了。
        var providers = providerNames()
        var p
        var m
        if (providers.length) {
          p = document.createElement('select')
          p.className = 'inp'
          setOptions(p, providers, row && row.provider ? String(row.provider) : '', '选择 provider')
          p.addEventListener('change', function () {
            var next = p.value
            var list = modelsOf(next)
            var curModel = trim(m.value)
            var nextModel = list.indexOf(curModel) >= 0 ? curModel : (list.length ? list[0] : '')
            setOptions(m, list, nextModel, '选择 model')
            m.value = nextModel
            setField(id, 'provider', next)
            if (nextModel !== curModel) setField(id, 'model', nextModel)
          })
          m = document.createElement('select')
          m.className = 'inp'
          setOptions(m, row && row.provider ? modelsOf(String(row.provider)) : [],
            row && row.model ? String(row.model) : '', '选择 model')
          m.addEventListener('change', function () { setField(id, 'model', m.value) })
        } else {
          p = document.createElement('input')
          p.className = 'inp'
          p.placeholder = 'provider'
          p.value = row && row.provider ? String(row.provider) : ''
          p.addEventListener('input', function () { setField(id, 'provider', trim(p.value)) })
          m = document.createElement('input')
          m.className = 'inp'
          m.placeholder = 'model'
          m.value = row && row.model ? String(row.model) : ''
          m.addEventListener('input', function () { setField(id, 'model', trim(m.value)) })
        }
        wrap.appendChild(p)
        wrap.appendChild(m)
        var fbs = row && Array.isArray(row.fallbacks) ? row.fallbacks : []
        var chip = document.createElement('span')
        chip.className = 'fb' + (fbs.length ? '' : ' zero')
        chip.textContent = fbs.length ? '回退 ' + fbs.length : '无回退'
        var chain = []
        for (var j = 0; j < fbs.length; j++) chain.push(String(fbs[j].provider) + '/' + String(fbs[j].model))
        chip.title = chain.length ? chain.join(' → ') : '未配置回退链'
        wrap.appendChild(chip)
        host.appendChild(wrap)
      })(SCENES[i])
    }
    countRoutes()
  }
  var state = { cfg: null, models: null, bad: null }
  function sayStatus() {
    if (state.bad) { say(state.bad, 'bad'); return }
    if (state.cfg === null || state.models === null) return
    say('配置已读取 · 模型 ' + state.models + ' 个')
  }
  function applyConfig(cfg) {
    cfg = cfg || {}
    routes = readRoutes(cfg.routeTable)
    writeRaw()
    renderScenes()
    byId('guardEnabled').checked = !!cfg.guardEnabled
    var q = cfg.quotaTable && typeof cfg.quotaTable === 'object' ? cfg.quotaTable : {}
    byId('quotaTable').value = JSON.stringify(q, null, 2)
  }
  function loadConfig() {
    fetch(BASE + '/api/config')
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })
      .then(function (body) {
        applyConfig(body && body.config ? body.config : body)
        state.cfg = true
        sayStatus()
      })
      .catch(function (e) {
        state.bad = '读取配置失败：' + errText(e)
        sayStatus()
      })
  }
  function loadModels() {
    fetch(BASE + '/api/models')
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })
      .then(function (body) {
        var models = body && Array.isArray(body.models) ? body.models : body
        var list = Array.isArray(models) ? models : []
        catalog = parseCatalog(list)
        byId('modelCount').textContent = list.length + ' 个'
        fillQuickPickers()
        renderScenes()
        state.models = list.length
        sayStatus()
      })
      .catch(function (e) {
        state.bad = '加载模型失败：' + errText(e)
        sayStatus()
      })
  }
  function onRawInput() {
    var hint = byId('routeHint')
    try {
      var parsed = JSON.parse(byId('routeTable').value || '{}')
      routes = readRoutes(parsed)
      renderScenes()
      hint.textContent = 'JSON 合法，已同步到上方'
      hint.className = 'hint ok'
      markDirty()
    } catch (e) {
      hint.textContent = 'JSON 有误：' + errText(e)
      hint.className = 'hint bad'
    }
  }
  function toggleRaw() {
    var box = byId('rawWrap')
    var hidden = box.className.indexOf('hidden') >= 0
    box.className = hidden ? 'raw' : 'raw hidden'
    byId('toggleRaw').textContent = hidden ? '收起 JSON' : '编辑 JSON'
  }
  function applyToScene() {
    var provider = trim(byId('provider').value)
    var model = trim(byId('model').value)
    if (!provider || !model) { say('先选好 provider 和 model 再填入', 'bad'); return }
    var id = byId('scenePick').value
    var row = routes[id]
    if (!row || typeof row !== 'object') row = routes[id] = { provider: '', model: '', fallbacks: [] }
    row.provider = provider
    row.model = model
    writeRaw()
    renderScenes()
    byId('scenePick').value = id
    markDirty()
    say('已填入 ' + id + ' · 记得保存')
  }
  function fillQuickPickers() {
    var ps = providerNames()
    var cur = trim(byId('provider').value)
    var next = ps.indexOf(cur) >= 0 ? cur : (ps.length ? ps[0] : '')
    setOptions(byId('provider'), ps, next, '选择 provider')
    syncQuickModels()
  }
  function syncQuickModels() {
    var ms = modelsOf(byId('provider').value)
    var cur = trim(byId('model').value)
    var next = ms.indexOf(cur) >= 0 ? cur : (ms.length ? ms[0] : '')
    setOptions(byId('model'), ms, next, '选择 model')
  }
  function saveConfig() {
    var cfg
    try {
      cfg = {
        routeTable: (function () {
          var rt = JSON.parse(byId('routeTable').value || '{}')
          var keep = rt && typeof rt === 'object' ? rt : {}
          var rs = keep.routes && typeof keep.routes === 'object' ? keep.routes : {}
          for (var k in rs) {
            if (!Object.prototype.hasOwnProperty.call(rs, k)) continue
            var r = rs[k]
            if (!r || typeof r !== 'object' || (!trim(r.provider) && !trim(r.model))) delete rs[k]
          }
          return { version: keep.version || 1, routes: rs }
        })(),
        quotaTable: JSON.parse(byId('quotaTable').value || '{}'),
        guardEnabled: !!byId('guardEnabled').checked
      }
    } catch (e) {
      say('保存失败：表格不是合法 JSON（' + errText(e) + '）', 'bad')
      return
    }
    fetch(BASE + '/api/config', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(cfg)
    })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })
      .then(function () { applyConfig(cfg); markClean('已保存'); say('已保存') })
      .catch(function (e) { say('保存失败：' + errText(e), 'bad') })
  }
  document.addEventListener('DOMContentLoaded', function () {
    fillSceneOptions()
    byId('save').addEventListener('click', saveConfig)
    byId('applyModel').addEventListener('click', applyToScene)
    byId('provider').addEventListener('change', syncQuickModels)
    byId('routeTable').addEventListener('input', onRawInput)
    byId('toggleRaw').addEventListener('click', toggleRaw)
    byId('quotaTable').addEventListener('input', markDirty)
    byId('guardEnabled').addEventListener('change', markDirty)
    loadConfig()
    loadModels()
  })
})()
</script>
</body>
</html>`

    class ErrorBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { failed: false }
      }
      componentDidCatch(err, info) {
        try {
          if (typeof console !== 'undefined' && console.warn) console.warn('[scene-router panel] render failed', err, info)
        } catch (ignored) {}
        try { this.setState({ failed: true }) } catch (ignored) {}
      }
      render() {
        if (this.state.failed) {
          return React.createElement('div', { style: { padding: 16, color: '#b4361c' } }, '面板渲染出错，请重新打开。')
        }
        return this.props.children
      }
    }

    function PanelIcon() {
      return React.createElement('span', {
        title: '场景路由',
        'aria-label': '场景路由',
        style: { fontSize: 16, lineHeight: '20px' }
      }, '⚙')
    }

    function PageComponent() {
      return React.createElement(ErrorBoundary, null,
        React.createElement('div', { style: { width: '100%', height: '100%', overflow: 'hidden', background: '#fff' } },
          React.createElement('iframe', {
            title: '场景路由设置',
            srcDoc: PANEL_HTML,
            sandbox: SANDBOX,
            style: { width: '100%', height: '100%', border: '0', display: 'block', background: '#fff' }
          })
        )
      )
    }

    function apply(ctx) {
      try {
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, PageComponent))
      } catch (e) {
        try { if (typeof console !== 'undefined' && console.warn) console.warn('[scene-router panel] main slot failed', e) } catch (ignored) {}
      }
      try {
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 20, label: '场景路由' }, PanelIcon))
      } catch (e) {
        try { if (typeof console !== 'undefined' && console.warn) console.warn('[scene-router panel] sidebar slot failed', e) } catch (ignored) {}
      }
    }

    // cordis 的服务是注入式的：没在 plugin 上声明 inject，读 ctx.slots 会抛
    // 'cannot get property "slots" without inject'，被 apply 里的 try/catch 吞掉后
    // 表现就是「插件加载了但左栏没图标」。先例：kanban 返回 { apply, inject:[...] }，
    // yushe 导出 { inject: ["slots"], apply }。
    exports.apply = apply
    return { PanelIcon: PanelIcon, PageComponent: PageComponent, apply: apply, inject: ['slots'] }
  }
})
