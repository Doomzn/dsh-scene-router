# dsh-scene-router（P1 骨架）

DSH 场景模型路由插件。**一张路由表，四个出口共用；模型一栏留空，由主人逐行填写，插件绝不代选模型。**

## 场景（固定 11 个）

local-docs / office / data-analysis / code / architecture / vision / cad / research / web / writing / general。
其中 architecture 与 general 固定走主对话模型，不派 subagent。

## 配置两层

- 组合层：`cordis.patch.yml` 的 insert 行。
- 用户层：DSH settings 里本插件命名空间下的 `routeTable`（volatile），用户层覆盖组合层。
- 改完下一次请求生效，不重启。
- 配额轮换的 `quotaTable` / `quotaState` 与 `routeTable` 同在本插件命名空间，按键分开写（见下）。

## 四个出口（P2 已接）

- 斜杠命令 `/scene-router status | route <scene> | verify <scene> | ledger | init` — 状态/目录核验/生效路由/分派账本/初始化。
- 工具 `route_for(scene)` → `{provider,model,reasoningEffort,fallback,reason,unknown}`；判不了返 unknown，绝不编模型。
- skill（systemPrompt.section）— 派活前一句话报路线；表每次加载从实时配置生成，不写死。
- 设置页 — 模型栏由主人在 DSH settings 填；Provider 留空自动解析（结构化表单仍待真机 spike 定论）。

表引用的模型自动并入 subagent allowedModels 用户层（与现有取并集、冲突重试），写失败降级为提示，不静默吞。

## 能力声明

dsh.capabilities = [tools:register, system-prompt:write]（dsh-plugin-guide/docs/entry.md 触发表 C-11.2）。

高影响闸默认关闭：Config.guardEnabled 默认 false，mount 时仅在显式 true 时才注册全局 tools.guard()，避免误伤日常对话。真机验证无碍后再开。

真机回归（三条，均为宿主内实测，不是静态检查）：

1. `guardEnabled` 必须声明为 volatile——宿主 `settings.update` 只接受 volatile 字段，否则面板保存抛 `Config field "guardEnabled" is not volatile`（HTTP 500）。
2. 客户端 `factory` 返回的 plugin 对象必须带 `inject: ['slots']`。cordis 的 ReflectService 在未声明 inject 时读 `ctx.slots` 会抛 `cannot get property "slots" without inject`，而 apply() 里的 try/catch 会把它吞掉，外部表现是「插件已加载但左栏没有图标」。修复后真机左栏出现 ⚙ 场景路由。
3. 面板取数必须剥服务端信封：`GET /api/config` 返回 `{ok:true, config:{...}}`、`GET /api/models` 返回 `{ok:true, models:[...]}`。按裸 `cfg.routeTable` / 裸数组解包会得到 `{}` 和「0 个模型」——真机截图复现过，现已修。

## 当前范围与未决

P1：骨架 + 路由表读写 + 命令初版（37/37）。P2：route_for 工具 + skill + 白名单并入 + verify（65/65）。P3–P6 契约层：skill 实时报路线、派活 decision + 失败码分类（回退选 A：主模型重派、不自动换模型）、高影响闸 decision（local-docs/office 删文件/改配置/对外发送拦截）、账本数据结构 + badgeText；命令新增 `ledger`（全部 84/84 绿）。真机判据按主人裁决 A 放宽为契约层，UI 徽章/侧栏账本因宿主无接口标受阻。
- effort 读法已由主人确认：不填＝用该模型默认 effort。
- 设置页模型下拉（从已配置模型选、Provider 留空自动解析）为 P2 范围；P1 仅把表整体 volatile 持久化，结构化表单能力待运行时 spike 定论。
- 运行时验证按主人选的方案 A 走隔离测试 profile：集成测试用 rc.5 SettingsForms 的 describe/update/merge/revision 契约做忠实 fake，状态落盘并用第二个实例模拟重启，覆盖空表存读 / 重启仍在 / 用户层覆盖组合层 / 11 行 / 冲突重试 / unknown。**这是契约层验证，不是真实宿主运行时**——真机挂载仍待主人安排。
- `npx dsh-standards` 本机不可运行（npm 缓存 EPERM / registry 取包失败），静态检查器标记为受阻。

## 逐项调整（主人可随时改）

`/scene-router set <scene> <provider> <model> [effort]` 改某场景模型、`/scene-router unset <scene>` 清空回主模型；写用户层、覆盖组合层默认，改完下一次请求生效。默认表（cordis.patch.yml）只是初始分配，主人说了算。

## 配额轮换（用 N 次换模型）

按场景配一组有序模型、各自可用 N 次，用到头循环回第一个；按「成功派活次数」计，失败重试不重复计。这是按操作口径的按次近似，不读取真实 token 用量。

- 配置存 settings 用户层本插件命名空间的 `quotaTable`（场景 → [{provider, model, reasoningEffort?, limit}]），运行态 `quotaState`（场景 → {index, used}）按键分开写、互不覆盖，也绝不覆盖 `routeTable`。
- 真机回归：宿主 `settings.update(ns)` 只认 `include` 树下真实存在的插件条目，未声明的 `dsh-scene-router:quota` 会抛 `No configurable plugin entry`（面板保存 500），所以配额不使用独立命名空间。
- 派活算路由前按状态挑当前模型，用它覆盖表行主模型（fallback/requires 原样保留），再走原决策链，保住「用户明说 > 路由表 > general」与失败接手。
- 没配轮换的场景完全不受影响。effort 不填＝用该模型默认。
- 账本 `/scene-router ledger` 末尾「配额」列显示本次模型 ×第几次。

## 左侧设置面板

客户端插件 `lib/client.js` 在左侧栏注册图标、点开渲染主区面板；面板是 srcDoc 内联 HTML，通过本地 HTTP 与服务端通信。

- 面板服务 `lib/server.js`：只绑 `127.0.0.1:17866`，三端点 `GET /api/config`、`GET /api/models`、`POST /api/config`，另对 `OPTIONS` 回 204 并带 CORS 头（iframe 是 about:srcdoc 源，必须放行）。
- 服务端启动是 best-effort：`createPanelServer` 是 async，端口占用以 rejection 形式抛出，入口用 `.catch()` 记 warn，绝不拖垮 profile。
- 面板与路由共用同一份 settings，不另存：`routeTable` / `quotaTable` / `guardEnabled` 都在本插件命名空间。保存时三块**合成一次 `update`**，避免某块被宿主拒写时留下半截配置。
- 模型下拉读当前 profile 的真实目录：先 `llm.listProviders/listModels`，缺凭据返回空时再从 settings 的 `llm-pi-ai` providers 兜底。目录非空时 provider / model **只给下拉选**，不给手打；目录为空（没凭据、取数失败）才退回输入框，免得彻底改不了。
- 面板只写配置，绝不写运行态 `quotaState`。
- 面板布局：左列「场景与模型」逐行是 provider / model 两个下拉 + 回退链 chip；右列自上而下是守卫开关、快速填充（provider 下拉 → model 下拉联动 + 场景下拉 + 「填入该场景」）、配额轮换表。常见改法全部靠选，不用手打、也不用改 JSON。
- 模型目录形如 `qwen/qwen3.8-flash-next`、`magpie/qwenwork/frontier-1`，**只在第一个斜杠处切分** provider 与 model；否则 `qwenwork/frontier-1` 会被切坏。
- 当前值不在目录里时（换过号、目录缺凭据）仍保留为「当前」选项，不因一次渲染把已存配置抹掉。
- 底部固定条是状态区：任一输入改动即打黄点「有未保存的改动」，保存成功后回到「已保存」。
- 隔离 profile 真机验证（端口 17866）：11 场景表读回完整、5 个真实模型、POST 带斜杠模型 id（`magpie/qwenwork/frontier-1`）写入成功、quotaTable 读回一致、`/api/debug` 已移除回 404。面板 UI 的实际点开渲染未验证（agent-browser socket 目录受 ACL 限制），如实标受阻。

## 真机配置数据验证

`node scripts/verify-real-config.mjs`（带 NODE_PATH 指向 desktop node_modules）读插件真实路由表 + desktop 真实 provider 目录/workbuddy lastCatalog/allowedModels，用插件真 lib 跑 11 场景：9 个 subagent 场景命中表内模型、2 个 main-only 留主模型、白名单并入项都在目录内。这是真实配置数据驱动，不是 DSH 实例挂载。另在隔离 profile（`_router-test-profile`，DSH_HOME 指向工作区内，不碰 desktop）起过真实 DSH 实例验证挂载：插件成功激活、面板服务三端点真实读写通过。

## 结构

- `lib/scenes.js` — 11 场景固定词表
- `lib/routes.js` — 路由表结构、空表、规范化
- `lib/route-for.js` — 场景解析优先级
- `lib/render.js` — 状态渲染 + 目录核验
- `lib/table-store.js` — settings 投影 + 冲突重试
- `lib/index.js` — 插件入口（Config + apply，宿主相关）
- `lib/runtime.js` — 命令运行逻辑（宿主无关，便于契约测试）
- `lib/decision.js` — 派活决策 + 失败码分类（回退选 A）
- `lib/guard.js` — 高影响闸纯逻辑（local-docs/office 拦截 decision）
- `lib/ledger.js` — 分派账本数据结构 + badgeText
- `test/*.test.js` — 154 项测试（P1–P6 契约接线 + 配额轮换 + 面板真跑行为；static≠runtime）
