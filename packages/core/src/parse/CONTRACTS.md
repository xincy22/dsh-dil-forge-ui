# parse 契约

纯解析层：把 DIL 源码变成 AST 与语句文本。与宿主、渲染、运行时都无关。

## 输入

DIL 源码字符串，可以是完整文档，也可以是流式输出到一半的半成品（未闭合标签、未闭合的 `{`、写到一半的公式、只输入了半个标签名）。输入也可以为空或非字符串，按空文档处理。

## 输出

`parseDocument(source, diagnostics?)` 返回：

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `children` | 节点数组 | 文档根下的 AST，节点只有 `el` / `text` / `expr` / `math` 四种 |
| `statements` | 字符串数组 | `{@body …}` 语句的原始文本，未经改写、未被执行 |

`diagnostics` 是传入的数组，原地追加：`stray_close_tag`、`unclosed_tag`、`dropped_incomplete`、`statement_in_markup`。

同一目录下的其余导出都是这条链上可单独调用的纯函数（`scanDocument`、`parseInline`、`parseMarkup`、`parseLiteral`、`isLiteralExpression`、节点构造器）。

## 不变式

1. **从不抛错。** 任何输入都返回结果：截断的标签回滚到最后一个完整位置，所有仍打开的标签自动闭合，未闭合的公式与插值记一条诊断后丢弃。流式输出每来一个前缀都必须能解析出东西。
2. **从不执行模型代码。** 字面量由 `literal.js` 手写读取，属性、表达式与语句一律以源码文本原样保留。这里没有 `eval`、`new Function`、`Function`。
3. **不引用任何渲染概念。** 不认识组件、类名、颜色、DOM、CSS、宿主 API。组件名对 parse 只是一个字符串；`<slider>` 与 `<div>` 同等对待。
4. **依赖方向单向。** 只依赖 `../scan.js` 与本目录。不 import `emit/`、`catalog/`，也不 import 运行时。
5. **不改写语句。** 语句是文本；加 key、加守卫、裁剪 scope 都是 `emit` 的事。

## 文件

| 文件 | 内容 |
| --- | --- |
| `literal.js` | 字面量读取：数组、对象、字符串、数字、`true`/`false`/`null`，遇到自由标识符或调用即判定为表达式 |
| `nodes.js` | AST 节点：`element` / `textNode` / `exprNode` / `mathNode` |
| `tags.js` | JSX 风格标签扫描、`<codeblock>` 原始文本正文读取，以及 `\(…\)` / `\[…\]` 公式读取 |
| `inline.js` | 行内 Markdown 与 LaTeX |
| `blocks.js` | 块结构：围栏、标题、分隔线、引用、公式、语句、列表、标记、段落 |
| `document.js` | 块 → AST + 语句（`parseDocument`） |
| `index.js` | 对外入口 |
