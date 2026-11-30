# render/ 模块契约

本目录把原 `src/render.js`（1320 行）拆成三层。每层只做一件事，边界由下表固定；
任何一层新增职责都算契约变更，需要同时改本文件。

## 总览

| 模块 | 输入 | 输出 | 不变式 |
| --- | --- | --- | --- |
| `decode.js` | 一个运行时批次 `{ ops, strings, onHandler }`（可为 `null`），外加第三参数 `{ onHandler }` | `{ nodes: Map, root: object }` | 只做操作流解码，**不含任何绘制**；不 import 本目录其它模块；同一批次幂等；跨批次保留 root；handler 解析器**调用方的优先于 batch 自带的**，两者都缺时 handler 属性解码为 `undefined` |
| `dom.js` | `ctx` 与组件 props | 元素 | 唯一的元素工厂来源；不读全局状态；颜色只能来自 `../theme/` 的类名与变量 |
| `registry.js` | 组件名 → 绘制函数 | 绘制函数 / `renderNode` | 表本身不 import 任何绘制模块；lookup 是延迟的，避免循环依赖 |
| `options.js` | `props.options` | 归一化的选项数组 / 选项元素 | 只处理选项形状，不画布局 |
| `handlers.js` | 已绑定到运行时的回调 | DOM 事件适配器 / 纯值工具 | 不产生元素 |
| `icons.js` | 图标名与尺寸 | 24×24 内联线条 `<svg>`（39 个内置图标） | 仅使用 `stroke="currentColor"`，零外部字体与网络请求 |
| `diagnostics.js` | 编译诊断 + 源码 | 弱诊断定位列表与角落角标元素 | 只收 `unknown_prop` / `invalid_literal`；零问题时返回 `null` |
| `misc-helpers.js` | 组件 props 的一个枚举值 | 类名可用的取值 | 未知值降级为中性值，绝不返回空串 |
| `board/` | board 节点的子节点（含 `lane`、`node`、`edge` 与可选底图 `svg`） | 绝对定位面板 + 泳道/时间轴/生命线 + SVG 连线与标签 + 诊断 | 不测量真实文本；尺寸全部来自 `measure.js`；只读 props，不改节点 |
| `draw/*` | 一个节点 + 上下文 | 元素 | 每个文件只含一族组件；签名 `(node, props, ctx)`，用不到的尾部参数可以省略（如 `spacer(node, props)`、`field()`）；**不得出现颜色字面量** |
| `index.js` | 批次 + 选项 | 公开 API | 契约要求的三个导出是 `renderBatch` / `decodeBatch` / `componentNames`；另保留 `renderNode`（旧 render.js 也导出它，去掉会破坏既有调用方） |

## 三层的分工

```
decode.js  ──节点树──▶  index.js  ──ctx──▶  draw/*  ──元素──▶ 调用方
                            │
                            └──▶  board/  ──▶ draw/*（面板内容照常走注册表）
```

`board/` 与 `draw/` 都可能需要「画一个节点」，而 `renderNode` 定义在 `index.js`。
直接互相 import 会成环，因此两边统一走 `registry.js` 的延迟 lookup：
注册表在模块加载期填表，`renderNode` 在 `index.js` 执行到末尾时装入，
之后一切调用都通过 `lookup()`。依赖图因此是树，不是图。

## 各文件职责

```
render/
  index.js        公开 API；装注册表；renderNode 的调度与占位；挂载弱诊断角标
  decode.js       操作流 → 节点树（core/ops 的薄包装 + 跨批次 root）
  dom.js          el / svgEl / 类名助手 / kids / str / flatten
  registry.js     组件表与延迟 lookup
  options.js      选项归一化（radio / segmented / select 共用）
  handlers.js     回调适配与纯值工具（changeOf / toggleOf / stepOf / formatNumber / readFormValues / textOf / safeJson）
  icons.js        39 个内置 24×24 线条矢量图标（currentColor）
  diagnostics.js  弱诊断过滤、源码行号回读与角落诊断角标
  misc-helpers.js buttonVariant / statTrend / sparkTone
  board/
    index.js      调度：量尺寸 → 调布局引擎（DAG / 横纵泳道 / timeline / sequence）→ 摆面板/泳道/区域/生命线 → 连边
    measure.js    节点尺寸推算（内容驱动、确定性、含 CJK 全角加权折行）
    edges.js      箭头标记、路径元素、连线标签芯片、连线读数与 `unknown_edge_target`
  draw/
    layout.js     box / column / row / grid / card / divider / spacer / scroll / columns / tabs / tab / reveal
    text.js       title / text / bold / italic / code / caption / label / link / kbd / quote / callout / list / item / math
    controls.js   slider / switch / checkbox / radio / radio-group / segmented / segmented-control / select / input / textarea / stepper / rating / option / field / button / actions / form
    data.js       table / kv / stat / progress / badge / pill
    media.js      avatar / image / gallery / icon / carousel
    svg.js        svg / path / rect / circle / line / polygon / polyline / svg-text
    chart.js      chart / sparkline
    misc.js       timeline / steps / codeblock / json / popover
```

## 两条有行为后果的约定

### 节点高度是确定性的，溢出会被标出来

`board/measure.js` 给每一类子节点一个明确高度：正文一行 22px、标题行 28px（含 `props.title` 多行折行估算）、
正文行距 4px、节点内边距 16px，文本换行按 `visualLength` 对 CJK/全角字符按 ~1.9× ASCII 宽度加权；列表与表格按行数、图表按 `props.height`、
图片按高度或 160px。同一棵树永远得到同一个数值，不读 DOM，不做真实文本测量。

估算值有上限 `ROW.cap`（420px）：一个面板不能把整块板无限拉长。超过上限时面板
按上限出图，差额不被吞掉。`nodeHeight()` 返回 `{ height, needed, overflow }`，
`needed > height` 时面板在正文之后渲染一个 `dil-node-overflow` 标记，被截掉的
内容因此显式报出来，不再静默消失。

旧实现把列表与表格行数隐式 `Math.min(6, …)`，溢出既不可见也不可测；现在截断点
是显式的常量，且必然伴随标记。catalog 不接受 `node` 上的 `height`（`unknown_prop`），
所以实际可触发的溢出源就是这条上限。

样式由 `packages/core/src/theme/structure.css` 与 `default.js` 提供，本目录不写颜色。

### handler 解析器由调用方决定，batch 自带的会被覆盖

线上一个 handler 属性只有 id：`[VAL.HANDLER, 7]`。它变成一个可调用函数，前提是解码时
有解析器。解析器有两个可能的来源，优先级是写死的：

1. `decodeBatch(batch, nodes, { onHandler })` 的第三参数，即调用方（`renderBatch`
   的 `options.onHandler`）注入的那个；
2. `batch.onHandler`，跟着批次本身走。

两者同时存在时用调用方的，`batch.onHandler` 一次都不会被调用。理由是来源可信度：
batch 与 handler id 走同一条 wire，而调用方注入的解析器由宿主持有，正是把交互发回
运行时的那条通道；让 wire 上的东西覆盖它，等于把交互路由交给消息本身。

这条优先级由 `packages/plugin/test/handler-forwarding.test.mjs` 的四条用例钉住：
调用方单独给、batch 单独给、两者同时给、以及 `decodeBatch` 的第三参数直连。

曾经 `renderBatch` 没把这个选项转发下去，`decodeBatch` 也只认 `batch.onHandler`，
结果所有 `onChange` / `onClick` / `onSubmit` 在解码期就是 `undefined`：卡片画得出来，
但滑块、开关、下拉、按钮全部点不动，且不报任何错。

### 连线指向不存在的节点会产生诊断

`board/edges.js` 的 `readLinks` 读出连线的两端 id，`missingEdgeTargets` 与板上真实
存在的面板 id 对比，缺失一条就产出一条
`{ code: 'unknown_edge_target', from, to, missing }`，形状与编译期诊断一致。
诊断写进 `renderBatch` 返回值的 `diagnostics` 数组；连线本身仍然不画，
因为它的端点没有位置。

诊断在绘制期产生，不在解码期：`renderBatch` 每次调用新建一个空数组放进 `ctx`，
board 往它里面追加。同一棵树渲染两次会得到两条完全相同的诊断，这是刻意的——
调用方拿到的是「这一次绘制看到了什么」，不是一份跨渲染累积的日志。
