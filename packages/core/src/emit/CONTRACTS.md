# emit 契约

`parse` 的下游：把 AST 变成可执行的 JavaScript 程序文本、常量表与诊断。只读不画。

## 输入

`parse` 的输出（AST 节点数组 + 语句文本），或者直接给一份 DIL 源码 —— 入口会自己调 `parseDocument`。

## 输出

| 入口 | 输出 |
| --- | --- |
| `compileDil(source)` | `{ code, constants, diagnostics, fallbackMarkdown, stats }` |
| `compileSummary(source)` | 同上，另加 `components`、`unknownComponents` |
| `fallbackMarkdown(source)` | 没有运行时时的降级 Markdown 字符串 |
| `compileComposite(source, propNames)` | `{ code, constants, diagnostics }`，`code` 是一个 `function (props) { … }` 表达式 |

`code` 是纯 JavaScript 源码字符串，只调用 `__dil.jsx` / `DIL.*`。`constants` 是静态文本表，流式增长只换数据不换程序。

## 不变式

1. **`code` 是纯 JS 源码字符串。** 不夹带 DIL 语法，不需要解析器就能求值；下发给运行时之前不在这里求值。
2. **同一输入必得同一输出。** 没有时间、随机数、全局可变状态参与；诊断的顺序也是确定的。
3. **只依赖 `parse` 与 `catalog`。** 不 import 运行时、宿主、DOM，也不 import 渲染层。
4. **被目录拒绝的属性在生成期丢弃。** 不合法属性进不了程序，只留一条诊断。
5. **诊断去重。** 同一构造在扫描和降级里各报一次时，出口只剩一条。

## 文件

| 文件 | 内容 |
| --- | --- |
| `statements.js` | 语句改写：scope 裁剪、状态键、`__dilSafe` 守卫（`lowerStatements` 为文档与复合组件共用） |
| `constants.js` | 常量表 `Constants` 与 `constantsSource` |
| `codegen.js` | 节点 → `__dil.jsx(…)` 调用，并在生成期做目录校验 |
| `composite.js` | 复合组件编译（`compileComposite`） |
| `diagnostics.js` | 诊断去重 |
| `index.js` | 对外入口 |
