# 重构规划

> 历史归档：本文件记录早期 commit `1346572` 时的模块拆分计划，该重构已全部完成，且渲染层与主题层已进一步迁入 `packages/core/src/{render,theme}`。现行模块结构见 `packages/core/README.md` 与各目录 `CONTRACTS.md`。

仓库现状（79 测试全绿，HEAD 1346572）：

| 文件 | 大小 | 同时承担的事 |
| --- | --- | --- |
| `core/src/compile.js` | 41 KB | 词法块切分、JSX 扫描、行内 Markdown + LaTeX、语句改写、代码生成、复合组件编译 |
| `plugin/src/render.js` | 55 KB | 操作流解码、48 个组件的绘制、board 布局调度、节点尺寸推算 |
| `core/src/catalog.js` | 29 KB | 组件契约、token 表、校验、提示词文本生成 |

## 目标结构

```
packages/core/src/
  scan.js            词法助手（不动）
  catalog/
    index.js         对外：COMPONENTS、validateProps、scaleTable…
    contracts.js     组件与属性的描述符类型
    entries.js       63 个组件的声明
    tokens.js        SPACE / RADIUS / SIZE / WEIGHT
    prompt.js        catalogText
  parse/             ← 纯解析，不含渲染概念
    literal.js       字面量读取（从不执行模型代码）
    nodes.js         AST：el / text / expr / math
    tags.js          JSX 风格标签扫描
    inline.js        行内 Markdown + LaTeX
    blocks.js        块结构
    document.js      块 → AST + 语句
    index.js         对外：parseDocument
  emit/              ← AST → 程序
    statements.js    语句改写（状态键、守卫、return）
    constants.js     常量表
    codegen.js       节点 → __dil.jsx 调用
    composite.js     复合组件编译
    diagnostics.js   诊断去重
    index.js         对外：compileDil / compileSummary / fallbackMarkdown
  layout.js          布局引擎注册表（不动）
  ops.js / runtime.js / worker.js   （不动）
```

```
packages/plugin/src/
  render/
    decode.js        操作流 → 节点树
    theme.js         token → 类名（现 theme.js 迁入）
    board/
      index.js       调度：量尺寸、调引擎、连边
      measure.js     节点尺寸推算（内容驱动）
      edges.js       marker 与路径
    draw/            按组件族分文件
      layout.js      box / row / grid / card / divider …
      text.js        title / text / bold / code / caption / link …
      controls.js    slider / switch / checkbox / select / input …
      data.js        table / kv / stat / progress / badge …
      media.js       image / gallery / avatar / icon
      chart.js       chart / sparkline
      misc.js        timeline / steps / codeblock / json / math
    index.js         对外：renderBatch / decodeBatch / componentNames
  theme.js           对外：token 表与类名（不动位置）
```

## 模块契约（每份都要写进对应目录的 CONTRACTS.md）

| 模块 | 输入 | 输出 | 不变式 |
| --- | --- | --- | --- |
| `parse` | DIL 源码字符串，可为半成品 | `{ tree, statements, diagnostics }` | 从不抛错；从不执行模型代码；不引用任何渲染概念 |
| `emit` | `parse` 的输出 | `{ code, constants, diagnostics, fallbackMarkdown, stats }` | `code` 是纯 JS 源码字符串；同一输入必得同一输出 |
| `layout` | 节点框、连线、选项 | `{ width, height, positions }` | 纯几何；不读 DOM；未知引擎回退默认 |
| `render/decode` | 操作流批次 | 节点树 | 幂等；不持有状态 |
| `render/board` | 板节点的子节点 | 绝对定位面板 + SVG 连线 | 不测量真实文本；尺寸由 measure 决定 |
| `render/draw` | 一个节点 + 上下文 | 元素 | 只输出类名与少量动态内联；不写颜色字面量 |

## 顺带要修的问题

1. **节点高度估算**：现在按行数估，长文本会溢出被 `overflow:hidden` 裁掉。改成内容驱动的确定性估算（每类子节点有明确行高与内边距），并把「估算可能偏小」变成可检测的：节点内容超出时在角落显示一个溢出标记，而不是静默裁剪。
2. **连线引用不存在的 id**：现在静默跳过。改成产生诊断，与编译期诊断同格式。
3. **theme.css 的编辑纪律**：所有改动只做精确替换或追加，禁止整文件重写；每次改动后跑类名契约测试。

## 执行顺序

1. `core/catalog` 拆分（纯机械，无行为变化）
2. `core/parse` + `core/emit` 拆分（无行为变化，靠 79 个测试守）
3. `plugin/render` 拆分（同上）
4. 修节点高度与连线诊断（有行为变化，补测试）
5. 最终验收：79+ 测试、8 fixtures、主题审计 0 未变、board 预览正常

每一步单独提交，任何一步失败可回滚。