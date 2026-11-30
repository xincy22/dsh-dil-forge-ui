# DIL 渲染层降级与诊断角标

本文件规定渲染层能对「画不全」做的三件事，以及三件事各自的边界。降级不是把错误藏起来，而是把错误变成看得见的一种状态。

## 降级阶梯

| 情形 | 渲染层做什么 | 依据 |
| --- | --- | --- |
| 目录认识这个组件，宿主还画不出 | 画占位框，写到组件名与原因 | render/index.js 的 `placeholder()` |
| 目录完全不认识这个标签（小写） | 同上；节点已在编译期带上 `unknown_component` | spec/repair.md 第 20 行 |
| 属性名拼错，或字面量类型不对 | 该属性被编译期丢弃，卡片照常绘制；卡片角落出现诊断角标 | spec/repair.md 第 21-23 行 |
| 程序求值失败 | 围栏回退，保留上一棵画好的树 | client.js 的 `state.error` 分支 |
| board 面板内容超出估算高度 | 面板右下角出现溢出标记 | board/measure.js 与 `nodeHeight()` |

前两类是 soft，第四类是 hard，第三类是 weak。hard 与 soft 会触发修复请求；weak 不触发，只进角标。

## 诊断角标

角标只由 `renderBatch` 追加，不参与节点树的解码：它描述的是「这份源码被编译时丢了什么」，与运行时的节点图无关。

- **输入**：`renderBatch` 的 `options.diagnostics`（编译报告原文）与 `options.source`（产生这张卡的 DIL 文本）。
- **过滤**：只保留 `unknown_prop` 与 `invalid_literal`；其它诊断码留给各自的归属方。
- **定位**：编译诊断不带行号，行号由 `locateProblems` 在源文本里按组件名的第 n 次出现回读。找不到时不编造：`line` 为 `null`，角标显示 `line unknown`。
- **呈现**：关闭时是角落里的计数，悬停或键盘聚焦展开清单，每行给出「行号 / 组件 / 属性 / 处理结果」。
- **不占位**：没有 weak 问题时 `diagnosticsBadge()` 返回 `null`，元素列表与无诊断时逐项相等。

### 接缝

渲染层只提供两样东西，围栏层各接一行：

| 调用点 | 接法 |
| --- | --- |
| `renderBatch(batch, { h, nodes, diagnostics, source })` | `diagnostics` 传当前版本源码的编译报告，`source` 传该版本源码 |
| `renderBatch(...).problems` | 已定位的 weak 列表；围栏层若要把问题交给修复链，读这里 |

围栏层的根元素 `.dil-fence` 是角标的包含块，因此 `position: relative` 在 `packages/core/src/theme/structure.css` 里给 `.dil-fence`，而 `display`、`minWidth` 与 `margin` 由围栏层内联设置。

## token

角标与展开面板的颜色、圆角、阴影与字号全部通过组件 token 表达：结构规则在 `packages/core/src/theme/structure.css`，亮/暗两套取值由唯一默认主题 `packages/core/src/theme/default.js` 提供（两套键集合严格相等且与 `MATERIAL_KEYS` 对齐）：

| token | 亮色（`tokens.light`） | 暗色（`tokens.dark`） | 用途 |
| --- | --- | --- | --- |
| `--dil-diag-bg` | `#fcedec` | `rgb(224 130 130 / 20%)` | 16px 角标圆点底色（柔和危险色 wash） |
| `--dil-diag-ink` | `#b04444` | `#ef9797` | 角标数字与高对比墨色 |
| `--dil-diag-shadow` | `inset 0 0 0 1px rgb(176 68 68 / 26%)` | `inset 0 0 0 1px rgb(239 151 151 / 24%)` | 1px 同色细环（细碎件保持扁平） |
| `--dil-diag-radius` | `999px` | `999px` | 圆形/胶囊角标 |
| `--dil-diag-mark-size` | `10px` | `10px` | 角标字号 |
| `--dil-diag-blur` | `none` | `none` | 背景模糊（默认关闭） |
| `--dil-diag-panel-bg` / `--dil-diag-panel-ink` | `#ffffff` / `#222222` | `#28282b` / `#eeeeee` | 悬停/聚焦展开的诊断清单面板 |
| `--dil-diag-panel-shadow` / `--dil-diag-panel-radius` | `var(--dil-elevation-overlay)` / `12px` | `var(--dil-elevation-overlay)` / `12px` | 悬浮面板层级与圆角 |

`scripts/audit-theme.mjs --strict` 执行 23 项单主题契约审计（校验 `MATERIAL_KEYS` 与明暗键集一致、13 个宿主 `--dsw-*`/`--dsh-*`/`--ds-*` 回退变量、4 条暗色选择器、无残留多风格选择器、无卡片重入闪烁动画、组件类名与结构样式一致等）。

## 不做什么

- 不在渲染层修改诊断内容：行号是回读出来的附加信息，编译报告本身不变。
- 不对 weak 问题发起修复请求，也不在流式期间更新角标内容以外的任何东西。
- 不使用内联颜色：角标的每个视觉取值都必须先成为 token。
