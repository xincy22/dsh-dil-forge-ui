# dil-plugin

把正文里的 ```dil 围栏交给 DIL：围栏不再显示为代码块，而是由编译器与运行时产出的组件就地渲染。

## 与 CLI 的独立性

插件不 import `dil-cli`，也不 shell 出去调用任何命令。CLI 是同一套 core 封面的另一个消费者，两者共享编译结果的定义，不共享进程。这样做的原因是：插件跑在 DSH 的 Host 进程与浏览器里，而 CLI 属于开发期工具，让运行时依赖一个命令行程序会把部署面扩大一倍。

## 与 core 的依赖关系

插件只依赖 `dil-core`，并且只用它的公开入口：

| 位置 | 用什么 | 为什么不自己写 |
| --- | --- | --- |
| `src/host.js` | `compileDil` / `compileSummary` / `catalogText`，正文取自 `snapshotEvents()` | 宿主侧重写编译器会让围栏与检查工具对“这份文档是什么意思”给出两种答案；skill 目录由 `catalogText('full')` 实时生成，永不与编译器漂移 |
| `src/client.js` | `compileDil`、`dil-core/render`（`decodeBatch` / `renderBatch`）、`dil-core/theme`（`themeCss`） | 编译、渲染器与主题样式全部留在 core；插件只提供 React 元素工厂、Worker 沙箱、KaTeX 公式排版与客户端交互增强 |
| `src/generated/runner-source.js` | 由 `scripts/build-runner.mjs` 摊平 `dil-core/runtime` + lockdown 生成 | 程序求值发生在独立 Blob Worker 中，浏览器只消费它产出的操作流 |

`dil-core` 的主入口刻意不导出运行时、渲染器与主题（见 `packages/core/README.md`），因此 Host 侧只加载编译器与目录，浏览器端再按子路径引入 `dil-core/render` 与 `dil-core/theme`。插件不再维护任何重复的组件绘制代码或样式表。

## 组成

| 文件 | 作用 |
| --- | --- |
| `src/index.js` | Host 入口，转出 `name` / `inject` / `apply` / `Config` / `STYLES` 及围栏辅助函数 |
| `src/host.js` | 注册 `dil_check` 只读检查工具、挂载 `dil` skill（`ctx.skills`）、注入轻量系统提示词（`ctx.systemPrompt`）、通过 `webserver/index-inject` 发布配置并接线可选修复链 |
| `src/client.js` | 注册 `conversation.chat.markdown.fence` 的 `key: 'dil'` 层、注入 `themeCss()`、内置 KaTeX 渲染、流式节流与 Worker 生命周期管理 |
| `src/enhance.js` | 浏览器线程渐进交互增强：图表 120fps 悬停十字线与悬浮 tooltip、轮播箭头按钮与鼠标拖拽、窄容器横向可滑 tabs/segmented 边缘渐隐、`<board>` 自适应缩放 |
| `src/sandbox.js` | Blob Worker 通道：先 lockdown，再把程序交给 runner |
| `src/generated/runner-source.js` | 生成物：摊平后的 runtime + lockdown，由 `npm run build:runner` 产出 |
| `src/repair/` | 自动修复链（默认 `repair: 'off'`，需宿主具备回传通道后再启用，见 `spec/repair.md`） |
| `cordis.patch.yml` | 插入一行 Host 插件 |

## 为什么程序不在页面里执行

围栏层只做三件事：编译正文、把程序交给沙箱、把操作流画成元素。**它不执行模型写的代码**。

程序在 Blob Worker 里求值：先把 `fetch` / `WebSocket` / `setTimeout` / `Worker` / `WebAssembly` / `eval` / `Function` 从 worker 全局删掉，再收起第一份程序。页面拿到的只有操作流——一串整数加一张字符串表——处理器也只以 `fn#N` 形式往返，函数本身从不离开沙箱。

这条边界不是可选项：模型写的代码天然是不可信输入，在页面里求值等于把 cookie、token 与 DOM 一并交给它。`src/sandbox.js` 在起不了 Worker 时返回 `null`，层于是回退到代码块；它不会退化成「在页面里 evaluate」——那种退化与沙箱正常工作从外部看没有区别，正是这个模块要避免的事。

## 席位契约

`conversation.chat.markdown.fence` 是 `kind: hoc` 的席位，包在代码块外面。owner props 是 `{ lang, code, streaming, meta }`，其中 `lang` 已小写化；`children` 是默认的代码块。

- 返回自己的元素而不返回 `children`，等于替换代码块；
- 渲染 `children`，等于装饰代码块；
- 层的根元素不设外边距，围栏本身的块级盒子负责与相邻段落间距；
- 层内出错只影响这一个围栏，并且会回退到 `children`。

`math` / `diff` / `patch` 三个 key 已被 DSH 自己占用，本插件只用 `dil`。

## 检查工具、Skill、System Prompt 与配置

- **`dil_check` 工具**：不接受源码参数，也不改正文。模型写完 ```` ```dil ```` 后调用它，插件从 Session 的最后一条 `assistant/message`（经由 `session.snapshotEvents()`；无此接口的旧 Session 才退回 `eventAt()`）抽取每个围栏，逐块交给 `compileSummary`，回报组件清单、未知组件、诊断与统计。避免模型把 DIL 再次转义塞进 JSON 参数。
- **`dil` Skill 注册**：通过可选依赖 `ctx.inject(['skills'], ...)` 注册 `dil` skill provider，将 `skills/dil/SKILL.md` 与 `dil-core` 实时生成的 `catalogText('full')` 拼接提供给模型。
- **System Prompt 轻量引导**：通过可选依赖 `ctx.inject(['systemPrompt'], ...)` 注入简短触发策略（`order: 620`，`interpolate: false`），告知模型何时主动加载 `dil` skill、何时保持原生 Markdown（当 `enabled: false` 时自动跳过）。
- **配置项（Standard Schema）**：
  - `enabled`（boolean，默认 `true`）：控制是否渲染 ```` ```dil ```` 围栏与注入 System Prompt；
  - `repair`（`'off' | 'on'`，默认 `'off'`）：控制是否在回合结束后启用自动修复链；
  - 旧版 `style` 字段仍被校验器接受并忽略，保证已有 profile 配置平稳升级。配置通过 `webserver/index-inject` 发布到 `globalThis.__DIL_PLUGIN_CONFIG__`。

## 安装

1. 构建主题、沙箱 runner 与插件两半：

   ```sh
   npm run build             # 在 dil/ 根目录：build:theme + build:runner + build:plugin
   ```

   其中 `npm run build:plugin` 做两件事：把 `src/client.js` 打成 IIFE 分包（`dil-core`、`dil-core/render`、`dil-core/theme`、`katex`、`./enhance.js` 等全部内联，`react` 留给平台表），把 `src/index.js` 打成 ESM 宿主入口（`dil-core` 保持外置）。

   **客户端必须静态 import**。工厂函数里的 `require('dil-core')` 看起来能解析，实际 esbuild 会原样保留，页面的 require 表没有这一项，插件在首次渲染时就死掉——`test/built.test.mjs` 用一个只有平台模块的假加载器跑打包产物，专门守这条。

   打包产物以 `window.__ModuleLoader__.load({ id: 'dil-plugin', factory })` 结尾，加载器按 `package.json` 里的包名寻址它。
2. 宿主入口落在 `lib/index.js`，即 `main` 指向的位置；客户端入口落在 `lib/client.js`，对应 `exports['./client']`。

3. 用 DSH 的 `install_bundle` 安装本目录，或在 `cordis.patch.yml` 的 profile 补丁层里写：

   ```yaml
   - insert:
       - id: dil-plugin
         name: 'dil-plugin'
   ```

   两半来自同一条包：Host 走 `exports['.']`，浏览器走 `dsh.client` 声明的 `exports['./client']`。

## 验证

```sh
npm run check                                   # 构建 + 全部 241 条单测 + 8 组 fixtures + preview
node scripts/audit-theme.mjs --strict           # 23 项单主题契约审计
npm run check:freshness                         # 检查构建产物未落后于源码
```

其中 `packages/plugin/test/*.test.mjs` 共 167 条用例（连同 core 37 条、cli 37 条，共 241 条），覆盖：清单与补丁、打包产物在无 `document` 假加载器中的加载、Standard Schema 配置校验、DSH `skills` / `systemPrompt` / `dil_check` 集成、席位注册与流式节流、handler 解析与转发、全部 77 个目录组件的真 React 渲染契约与零告警检查、14 类能力与 4 模式泳道/流水线/时序图渲染、类名/主题契约、弱诊断角标以及自动修复链。

用例使用假的 slots 与 react 桩件，不需要起 DSH；涉及真实视觉观感与客户端交互时，还需在 DSH 或 `scripts/preview-answer.mjs` 的 Chromium 渲染结果中目视确认。

## 已知边界

- 编译失败或程序加载失败的围栏回退到默认代码块（或保留上一棵成功渲染的树），不回退到空白。
- 复合组件（`statRow` / `pricingCard` / `productCard` / `choiceCard`）由运行时展开，渲染器永远看不到它们的名字。
- `chart` 为纯 SVG 引擎，支持柱状（纵向/横向/堆叠）、折线/面积、组合图、环形/饼图、散点、数值 X 轴、对数 Y 轴（`yLog`）、区域/参考线/点标注，并由 `src/enhance.js` 在客户端附加 120fps 悬停十字线与悬浮 tooltip，不依赖外部绘图库。
- `board` 统一支持 4 种模式：分层 DAG（支持 `<lane>` 横/纵泳道）、多轨时间轴/流水线（`layout="timeline"`）、时序生命线（`layout="sequence"`）及底图 `<svg>` + 固定坐标 `<node>`，均零手算坐标。
- 公式排版由客户端内置 KaTeX 完成：检测到页面已加载 KaTeX CSS 时输出 `htmlAndMathml`，否则自动切换为原生 `mathml`，不依赖外部字体 URL。