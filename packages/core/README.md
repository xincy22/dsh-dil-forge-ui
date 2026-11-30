# dil-core

DIL 的核心实现：把一段 DIL 文本编译成可执行的 JavaScript 程序，再用一个不依赖 DOM 的运行时把它变成一棵可增量更新的渲染树。本包不导入任何 `node:` 内置模块，也不触碰 `document` / `window`，因此同一份代码能跑在 CLI、浏览器围栏层和 Worker 里。

## 六层边界

| 层 | 文件 | 做什么 | 不做什么 |
| --- | --- | --- | --- |
| 编译 | `src/scan.js`、`src/catalog/`、`src/parse/`、`src/emit/` | 纯函数：解析出 AST，再降级为程序文本、常量表、诊断与降级 Markdown，并校验属性 | 不求值模型写的表达式，不渲染，不持有状态 |
| 运行时 | `src/runtime.js`（单独入口）、`src/ops.js`、`src/composite.js` | 无 DOM：jsx 工厂、keyed hook 槽、walk/diff、操作编码与解码 | 不认识 DIL 文本，不做词法或语法分析 |
| 布局 | `src/layout.js`（单独入口） | 纯几何排版引擎：分层 DAG、横纵泳道图、多轨时间轴/流水线、时序生命线 | 不碰 DOM，不测量真实文本，不输出样式 |
| 渲染 | `src/render/`（单独入口） | 解码操作流、按目录画出元素树（含内置图标与弱诊断角标）；元素工厂由调用方注入 | 不 import React，不碰 DOM，不写死颜色字面量 |
| 主题 | `src/theme/`（单独入口） | 类名词汇、容器查询结构 CSS、明暗双色极简默认主题、`themeCss()` | 不求值 `var()`/`color-mix()`，不写死宿主颜色 |
| 宿主 | 包外（CLI、DSH 插件） | 提供元素工厂与配置，把渲染结果挂到页面，并按需附加客户端交互增强 | 不复制渲染代码，不自带样式表 |

`src/composite.js` 处在编译与运行时之间：它的 DIL 源码由 `emit/composite.js` 的 `compileComposite` 编译（编译层），它的函数体由 `buildComposites` 用沙箱的 `__dil` 与 `DIL` 实例化（运行时的调用方）。

## 两个公开 API

`compileDil(source)` 返回 `{ code, constants, diagnostics, fallbackMarkdown, stats }`。`code` 是一段 JavaScript 程序文本，形如 `DIL.render(__dil.jsx(() => { … }, { key }))`；`constants` 是静态文本的常量表，流式输出时只换数据不换程序；`diagnostics` 记录被丢弃的属性、自动闭合的标签与未完成的构造；`fallbackMarkdown` 是没有运行时时的降级呈现；`stats` 是节点、常量、语句、表达式与公式的计数。编译是纯函数，同一个输入永远得到同一个输出，未写完的文档也能编译。

`createDilRuntime({ catalog })` 返回 `{ loadProgram, dispatch, tick }`。`loadProgram(code)` 求值一段编译产物并返回首批操作；`dispatch` 处理宿主回传的用户交互与处理器调用；`tick` 推进级联更新。运行时只产出操作流，由宿主决定如何落地。

## 依赖图

```
  scan.js          catalog/          (catalog 不依赖任何一方)
      |                |
      +--> parse/ -----+              (只依赖 scan)
               |
             emit/                    (只依赖 parse 与 catalog)
               |
          composite.js                (只依赖 emit + catalog)
               |
            index.js                  (只做再导出)

  runtime.js  --> worker.js           (独立入口，与上面整条链不相交)
```

`scan.js` 与 `catalog/` 不依赖任何模块；`parse/` 只依赖 `scan.js`；`emit/` 只依赖 `parse/` 与 `catalog/`；`composite.js` 只依赖 `emit/` 与 `catalog/`；`index.js` 只做再导出；`runtime.js` 不依赖以上任何一个，`worker.js` 只依赖运行时。

依赖方向单向：`emit` → `parse` → `scan`，`catalog` 独立。`parse/` 不 import 任何 `emit/` 或渲染相关模块，这一条由 `parse/CONTRACTS.md` 的不变式约束。

任何一条导入方向都不允许反向，原因有三条：

1. 编译必须能在没有运行时的地方工作。CLI 只编译不渲染，围栏层在拿到编译产物前不该加载运行时；一旦 `emit/` 反向依赖 `runtime.js`，这条路径就断了。
2. Worker 只装得下运行时。沙箱里求值的是已经编好的程序，编译发生在沙箱外；让 `runtime.js` 引入 `emit/` 会把词法器一并拖进沙箱，也把信任边界扩大到不该扩大的地方。
3. 循环会让求值顺序变得不确定。ESM 的循环依赖里，先被求值的一方看到的是尚未初始化的绑定，表现是偶发的 undefined，而在流式渲染中这类失败极难复现。

`index.js` 不导出运行时，正是为了保住第 1 条：`import 'dil-core'` 不会连带加载 `runtime.js`。

## 目录

| 文件 | 内容 |
| --- | --- |
| `src/scan.js` | 词法助手：`readBalanced`、`skipString`、`isBalanced`、`splitTopLevel` |
| `src/catalog/` | 组件目录（77 个组件）与 token 表，编译校验与提示词共用同一份；见 `catalog/CONTRACTS.md` |
| `src/parse/` | 纯解析：字面量、标签（含 `<codeblock>` 原文与标签内公式）、行内 Markdown、块结构、文档降级；入口 `parseDocument`；见 `parse/CONTRACTS.md` |
| `src/emit/` | 程序生成：语句改写、常量表、节点代码生成、复合组件、诊断；入口 `compileDil`、`compileSummary`、`fallbackMarkdown`、`compileComposite`；见 `emit/CONTRACTS.md` |
| `src/composite.js` | 四个复合组件（`statRow` / `choiceCard` / `pricingCard` / `productCard`）的 DIL 源码与 `buildComposites` |
| `src/ops.js` / `src/runtime.js` / `src/worker.js` | 操作流编解码、无 DOM 运行时与 Worker 沙箱入口 |
| `src/layout.js` | `<board>` 纯几何布局引擎：分层 DAG、横纵泳道、`timeline` 多轨流水线、`sequence` 时序生命线 |
| `src/render/` | 宿主无关渲染器、39 个内置矢量图标、弱诊断角标；见 `render/CONTRACTS.md` 与 `render/DIAGNOSTICS.md` |
| `src/theme/` | 类名词汇（`vocabulary.js`）、结构样式（`structure.css` / `structure.js`）、默认明暗主题（`default.js`）与 `themeCss()` |
| `src/index.js` | 包入口，只做编译与目录再导出（不含运行时与渲染） |


## 渲染与主题的宿主契约

外部项目只用 core 画图时，需要符合的唯一约定是元素工厂：

```js
h(type, props, children?) => element
```

可选的第四个参数 `onHandler` 由 `decodeBatch` 在解码交互回调时使用。渲染与主题都不挂在主入口，避免只做编译或校验的消费方连带加载绘制代码。

```js
import { compileDil } from 'dil-core'
import { createDilRuntime } from 'dil-core/runtime'
import { decodeBatch, renderBatch } from 'dil-core/render'
import { themeCss } from 'dil-core/theme'

const compiled = compileDil(source)
const runtime = createDilRuntime({})
const first = runtime.loadProgram(compiled.code)
const nodes = new Map()
decodeBatch(first, nodes, { onHandler: (id) => () => runtime.dispatch({ t: 'handler', id }) })
const tree = renderBatch({ ops: [], strings: [] }, {
  h: (type, props, children) => ({ type, props, children }),
  nodes,
}).element
```

样式由 `themeCss()` 返回：结构层（含 `.dil-fence` 容器查询自适应规则）、亮色 token、暗色 token 与微交互规则按序拼接。替换主题不需要修改 core 源码，传入自己的 `{ name, tokens, rules }` 即可；`tokens.light` 与 `tokens.dark` 键集合必须一致且与 `MATERIAL_KEYS` 对齐。默认主题采用高清晰度极简风格（与 ChatGPT 明暗画布一致：亮色纯白卡片与 1px 细边框、暗色石墨中性层；仅最外层 `<card>` 带轻微中性投影，嵌套卡片回退至平铺副表面，`<chart>` / `<stat>` / `<carousel>` / `<timeline>` 默认无外框，细碎控件保持扁平；出于向后兼容契约，`theme.name` 保留为 `'neumorphic'`）。微交互过渡与 `prefers-reduced-motion` 降级属于主题规则，不随交互层变化而丢失。
