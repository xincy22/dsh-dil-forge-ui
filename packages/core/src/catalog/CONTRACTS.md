# catalog 契约

组件目录与 token 表。编译期校验、宿主渲染、提示词生成共用这一份数据。

## 输入

组件名与一个属性对象（`validateProps`），或一个 token 尺度名（`scaleTable` / `scaleNames`），或提示词的详略档位（`catalogText('full' | 'compact')`）。

## 输出

| 导出 | 输出 |
| --- | --- |
| `COMPONENTS` | 组件名 → `{ doc, children, props, composite?, evidence? }` |
| `validateProps(name, props)` | `{ props, diagnostics }`，`props` 只含被接受的项 |
| `catalogText(detail)` | 可直接拼进系统提示词的目录文本 |
| `scaleTable` / `scaleNames` | 某个 token 尺度的表与其名字 |
| `componentNames` / `isComponent` / `componentPropNames` | 查询 |

四个尺度常量 `SPACE` / `RADIUS` / `SIZE` / `WEIGHT` 与 `TONE` / `JUSTIFY` / `ALIGN` / `BACKGROUND` 都是冻结值。

## 不变式

1. **不依赖任何一方。** 不 import `parse`、`emit`、运行时或宿主；catalog 是被依赖的叶子。
2. **运行时中立。** 没有 DOM、没有 Node 内置、没有颜色字面量，只给 token 名。
3. **未知组件原样放行。** `validateProps` 对目录外的组件返回全部属性且不报错，由渲染层画占位符。
4. **数据即文档。** `catalogText` 完全由 `COMPONENTS` 与 token 表生成，不另写一份。

## 文件

| 文件 | 内容 |
| --- | --- |
| `tokens.js` | `SPACE` / `RADIUS` / `SIZE` / `WEIGHT` / `TONE` / `JUSTIFY` / `ALIGN` / `BACKGROUND` |
| `contracts.js` | 属性描述符与读取它的谓词（`literalFits`、`describeExpected`、`scaleTable` 等） |
| `entries.js` | 组件表与查询、`validateProps` |
| `prompt.js` | `catalogText` |
| `index.js` | 对外入口 |
