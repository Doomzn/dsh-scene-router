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
<title>场景路由 · 设置</title>
<style>
*{box-sizing:border-box}
body{font:13px/1.6 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#1b1e23;background:#f6f7f9;margin:0;padding:18px}
h1{font-size:17px;margin:0 0 12px}
h2{font-size:13px;margin:0 0 8px;color:#48505b}
section{background:#fff;border:1px solid #e4e6ea;border-radius:9px;padding:12px 14px;margin-bottom:12px}
textarea{width:100%;min-height:130px;font:12px/1.5 ui-monospace,Consolas,monospace;border:1px solid #d7dbe1;border-radius:6px;padding:8px;resize:vertical}
input{font:12px inherit;padding:5px 8px;border:1px solid #d7dbe1;border-radius:6px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0}
.row label{color:#48505b;min-width:56px}
#msg{min-height:18px;font-size:12px;color:#17794a;margin:0 0 10px}
#msg.bad{color:#b4451f}
button{font:12px inherit;padding:6px 16px;border:1px solid #1f4e79;border-radius:6px;background:#1f4e79;color:#fff;cursor:pointer}
</style>
</head>
<body>
<h1>场景路由 · 设置</h1>
<p id="msg">准备读取配置…</p>
<section>
  <h2>路由表（JSON）</h2>
  <textarea id="routeTable" spellcheck="false" aria-label="路由表"></textarea>
</section>
<section>
  <h2>配额轮换表（JSON）</h2>
  <textarea id="quotaTable" spellcheck="false" aria-label="配额轮换表"></textarea>
</section>
<section>
  <h2>守卫开关</h2>
  <label><input type="checkbox" id="guardEnabled"> 启用越权守卫</label>
</section>
<section>
  <h2>模型</h2>
  <datalist id="modelOptions"></datalist>
  <div class="row"><label for="modelPick">选模型</label><input id="modelPick" list="modelOptions" placeholder="provider/model，例如 qwen/m1"></div>
  <div class="row"><label for="provider">provider</label><input id="provider" placeholder="qwen"></div>
  <div class="row"><label for="model">model</label><input id="model" placeholder="m1"></div>
</section>
<button id="save" type="button">保存</button>
<script>
(function () {
  'use strict'
  var BASE = 'http://127.0.0.1:17866'
  function byId(id) { return document.getElementById(id) }
  function say(text, bad) {
    var n = byId('msg')
    n.textContent = text
    n.className = bad ? 'bad' : ''
  }
  function applyConfig(cfg) {
    cfg = cfg || {}
    byId('routeTable').value = JSON.stringify(cfg.routeTable || {}, null, 2)
    byId('quotaTable').value = JSON.stringify(cfg.quotaTable || {}, null, 2)
    byId('guardEnabled').checked = !!cfg.guardEnabled
  }
  var state = { cfg: null, models: null, bad: null }
  function sayStatus() {
    if (state.bad) { say(state.bad, true); return }
    if (state.cfg === null || state.models === null) return
    say('配置已读取，可直接编辑 · 模型列表已加载（' + state.models + ' 个）')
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
        state.bad = '读取配置失败：' + (e && e.message ? e.message : String(e))
        sayStatus()
      })
  }
  function loadModels() {
    fetch(BASE + '/api/models')
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })
      .then(function (body) {
        var models = body && Array.isArray(body.models) ? body.models : body
        var list = Array.isArray(models) ? models : []
        var dl = byId('modelOptions')
        dl.innerHTML = ''
        list.forEach(function (m) {
          var opt = document.createElement('option')
          opt.value = String(m)
          dl.appendChild(opt)
        })
        state.models = list.length
        sayStatus()
      })
      .catch(function (e) {
        state.bad = '加载模型失败：' + (e && e.message ? e.message : String(e))
        sayStatus()
      })
  }
  function splitModel() {
    var raw = byId('modelPick').value.trim()
    if (!raw) return
    var at = raw.indexOf('/')
    if (at < 0) {
      byId('provider').value = raw
      byId('model').value = ''
      return
    }
    byId('provider').value = raw.slice(0, at)
    byId('model').value = raw.slice(at + 1)
  }
  function saveConfig() {
    var cfg
    try {
      cfg = {
        routeTable: JSON.parse(byId('routeTable').value || '{}'),
        quotaTable: JSON.parse(byId('quotaTable').value || '{}'),
        guardEnabled: !!byId('guardEnabled').checked
      }
    } catch (e) {
      say('保存失败：表格不是合法 JSON（' + (e && e.message ? e.message : String(e)) + '）', true)
      return
    }
    fetch(BASE + '/api/config', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(cfg)
    })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })
      .then(function () { say('已保存') })
      .catch(function (e) { say('保存失败：' + (e && e.message ? e.message : String(e)), true) })
  }
  document.addEventListener('DOMContentLoaded', function () {
    byId('save').addEventListener('click', saveConfig)
    byId('modelPick').addEventListener('change', splitModel)
    byId('modelPick').addEventListener('input', splitModel)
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
          return React.createElement('div', { style: { padding: 16, color: '#b4451f' } }, '面板渲染出错，请重新打开。')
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
