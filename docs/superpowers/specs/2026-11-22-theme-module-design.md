# DIL 核心独立化与单一主题设计 · 2026-11-22

> 历史归档：本设计稿落地了「渲染器与主题迁入 `dil-core`、单主题契约化」的架构决策。后续视觉材质已从新拟态演进为当前的高清晰度极简亮/暗双色体系（`packages/core/src/theme/default.js`，保留 `theme.name === 'neumorphic'` 与 `MATERIAL_KEYS` 兼容契约）。

## 意图与缘由

用户提出两条决定，后者改变前者所处的框架。

第一条：DIL 卡片的目标视觉是**新拟态**（Neumorphism），只保留这一套主题，不再提供多套选择；主题做成显式模块，需要别的外观的人自己按契约替换。参照两张示意图，均由用户在会话中提供，临时副本为 `C:/Users/xincy/AppData/Local/Temp/dil-soft-ui-reference.png`（2156×1170）与 `C:/Users/xincy/AppData/Local/Temp/dil-neumorph-ref.png`（2200×1814），两张都只表现浅色。

第二条：`dil-core` 要成为**独立完整、可被其他项目直接采用**的核心。CLI 与插件只是交互层，渲染必须共用同一套实现。此前「CLI 与插件各写一个渲染器」不成立，是错误前提留下的结果。

这条框架决定了主题与渲染器的归属：它们属于 core，不属于任何一个交互层。

## 目标

- `dil-core` 自足：编译、运行时、操作流、布局、渲染、主题六层齐备，一个外部项目引入 core 就能画出 DIL 文档，不需要参考本仓库的 CLI 或插件。
- 只有一套渲染器。CLI 与插件都调 `dil-core/render`，差别只在注入的元素工厂。
- 只有一套主题。材质取值、类名词汇、组件规则都在 core；外部替换主题是替换一个对象，不是改源码里的某个文件。
- 新拟态材质达到参照图水准，明暗两套各自成立。
- 保留 DSH 内的主题联动：`--dsw-*` / `--dsh-*` / `--ds-*` 变量回退与 `var()` / `color-mix()` 引用不得被求值成字面量。

## 非目标

- 不在插件设置里提供主题选择。
- 不新增运行时依赖；core 不引 React、不碰 DOM、不 import Node 内置模块。
- 不改 operation wire 格式、组件目录（catalog）契约与组件类名。
- 不重做诊断角标策略、降级阶梯与 board 布局算法。

## 反目标

技术可行但算失败的结果：

- core 仍需要外部提供渲染器或样式表才能画出一张卡，外部项目必须读本仓库源码才能用。
- CLI 与插件各自维护一份组件绘制代码或 CSS 清单。
- 主题替换必须改 core 源码才能生效。
- 生成器把 `var()` 引用压平，DSH 发布主题变量后卡片不再跟随。
- 已保存的插件配置因字段删除而静默失效，host fiber 不激活。

## 约束

| 约束 | 来源 |
| --- | --- |
| core 主入口不导出运行时，compile-only 端不得连带加载 | [packages/core/src/index.js:13-15](../../../packages/core/src/index.js#L13-L15) |
| core 无 Node 内置模块、无 DOM、无 React | [packages/core/package.json](../../../packages/core/package.json) 描述 |
| 元素工厂 `h` 由调用方注入，渲染层不 import React | [packages/plugin/src/render/index.js:23-24](../../../packages/plugin/src/render/index.js#L23-L24) |
| 运行时本就设计为由 Worker、frame 与 CLI 共同驱动 | [packages/core/src/runtime.js:5](../../../packages/core/src/runtime.js#L5)、[:49](../../../packages/core/src/runtime.js#L49) |
| `spec/components.json` 的生成物与源一致性由测试守 | [README.md](../../../README.md#L16) |
| CSS 必须以 JS 字符串形式提供，否则 Node 无法直接 import core | 本轮新增，见「主题以数据形式进 core」 |
| 当前工作树有大量未提交改动；本次不提交、不推送、不撤销 | 用户长期规则 |

## 目标架构

| 包 | 职责 | 不做什么 |
| --- | --- | --- |
| `dil-core` | 编译、目录、运行时、操作流、布局、**渲染**、**主题** | 不读文件、不碰 DOM、不引 React |
| `dil-cli` | 命令分发、文件读写、HTML 元素工厂、静态页外壳 | 不绘制组件、不持有样式表 |
| `dil-plugin` | 围栏注册、React 元素工厂、配置、样式注入、修复链 | 不绘制组件、不持有样式表 |

core 的导出面：

| 子路径 | 内容 |
| --- | --- |
| `.` | 编译与目录（保持轻量，不含运行时与渲染） |
| `./compile` `./parse` `./emit` `./catalog` | 编译各段 |
| `./runtime` | 求值器与操作流编码 |
| `./ops` | 操作流解码原语 |
| `./layout` | board 布局引擎注册表 |
| `./render` | `renderBatch` / `decodeBatch` / `componentNames`，元素工厂注入 |
| `./theme` | 类名词汇、默认新拟态主题、`themeCss()`、`MATERIAL_KEYS`、契约版本 |

渲染与主题不挂主入口，与运行时同样的理由：只写文档、只做校验的消费方不该连带加载绘制代码。

## 渲染器进 core

渲染层现状在 [packages/plugin/src/render/](../../../packages/plugin/src/render/) 下，19 个文件约 88 KB，含 decode、registry、dom 工厂、七个组件族与 board。这层已经满足 core 的约束：全局范围内 `document` / `window` / `navigator` / `getBoundingClientRect` 零命中，元素工厂以 `options.h` 注入（[index.js:127-129](../../../packages/plugin/src/render/index.js#L127-L129)）。

整体迁入 `packages/core/src/render/`，唯一改动是把 `dil-core/*` 的自引用改成相对路径。

**宿主契约只有一条**：`h(type, props, children?) => element`，可选的 `onHandler` 用于绑定交互回调。core 的 README 要把这条写成外部项目接入的全部要求，并给一个最小示例。

## 主题以数据形式进 core

主题拆成三份，全部在 `packages/core/src/theme/`：

| 文件 | 内容 | 性质 |
| --- | --- | --- |
| `vocabulary.js` | 现 [packages/plugin/src/theme.js](../../../packages/plugin/src/theme.js) 的类名词汇与 token 阶梯 | 手写，随目录契约演进 |
| `structure.css` | 现 [packages/plugin/src/theme.css](../../../packages/plugin/src/theme.css) 的组件规则，约 2455 行、418 个选择器 | 手写，结构层源文件 |
| `structure.js` | 由 `structure.css` 生成的 CSS 文本常量 | 生成，提交入库 |
| `default.js` | 默认新拟态主题：`tokens.light` / `tokens.dark` / `rules` | 手写，材质层 |
| `index.js` | 组装 `theme` 对象、`MATERIAL_KEYS`、`version`、`themeCss()` | 契约与生成器 |

CSS 不进 JS import。核心若 `import './structure.css'`，Node 直接加载 core 就会失败，esbuild 的 `--loader:.css=text` 也得跟着进每个消费方。改成把 CSS 文本生成为 JS 常量后，core 是纯 ESM，任何环境直接 import；结构层仍是可编辑的 `.css`，生成脚本 `scripts/emit-theme-structure.mjs` 负责同步，配套漂移测试照 `spec/components.json` 的先例。

副产物：插件与 CLI 都不再 import `.css`，`--loader:.css=text` 与 [css-loader.mjs](../../../packages/plugin/test/css-loader.mjs) / [css-hook.mjs](../../../packages/plugin/test/css-hook.mjs) 可以撤掉。

### 主题契约

```js
export const version = 1
export const MATERIAL_KEYS = Object.freeze([/* 全部材质 CSS 变量名 */])
export const theme = {
  name: 'neumorphic',
  tokens: {
    light: { '--dil-surface-page': '#e8ebf0', /* …MATERIAL_KEYS 每一项… */ },
    dark:  { /* 同上，键集合与 light 完全一致 */ },
  },
  rules: '/* 内凹面板内凸起 tile、按下阴影反转、白色高光细边 */',
}
export function themeCss() { /* structure.js + 亮色块 + 暗色块 + rules */ }
```

要点：

- `tokens.light` 与 `tokens.dark` 键集合必须一致且等于 `MATERIAL_KEYS`。
- **键集合不能由 `SEMANTIC_TOKENS` / `COMPONENT_TOKENS` 反推**。那两张表是词表与类名契约，只覆盖 21 个变量名，其中 5 个 `--dil-badge-*-soft` 从未被任何风格覆写；四套旧样式实际覆写 46 键，会漏掉 30 个。`MATERIAL_KEYS` 以那 46 键并集为基线逐键裁决，再补 `theme.css` 的全局原始值层与全部 diag token。
- 值一律字符串，不求值。13 个外部宿主回退分属 `--dsw-*` / `--dsh-*` / `--ds-*` 三个命名空间，`--ds-font-family-code` 属第三个，校验不能只匹配前两个。`--dil-badge-*-ink` 只在旧风格文件定义、`theme.css` 仅以 `var(…, 回退色)` 引用，固化回退色会让 ink 失效。
- 暗色块必须逐字保留现 `theme.css` 的四条暗色选择器（原文件 194-197 行与 2317-2320 行），含 `body[data-dil-scheme="dark"]`；四套旧样式的暗色组缺这一条。
- **明暗回退不对称**：亮色语义角色保留 `--dsw-alias-…` 外层回退，暗色不带。带外层回退会让 DSH 发布的变量覆盖调好的新拟态暗色板，与「打磨好这一个」冲突。契约写明这条取舍。
- 输出不含 `url()`、`@import`、`@font-face`，不含 `data-dil-style="…"` 属性选择器。

### 外部替换主题

替换单元是 `theme` 对象。外部项目传自己的 `{ name, tokens, rules }` 给 `themeCss()`，或直接取用自己生成的 CSS 文本，都不需要改 core 源码。本仓库内（CLI 与插件）默认用 `dil-core/theme` 的默认实现。

## 交互层收缩

| 包 | 现状 | 改后 |
| --- | --- | --- |
| CLI | 自带 31 KB 渲染器，直接走编译树拼 HTML，绕开运行时 | 只留命令分发与 HTML 元素工厂；`render` 驱动 `dil-core/runtime` 取操作流，交 `dil-core/render` 绘制 |
| 插件 | 自带渲染器与四份样式表 | 只留围栏层、React 元素工厂、配置与修复链；渲染与主题来自 core |

CLI 的 `render` 因此与聊天里的卡片走同一条链路：编译、运行时求值、操作流、解码、同一渲染器、同一类名。产出仍是自包含 HTML，控件为 `disabled`、无脚本（本轮的取舍，见「已定决策」）。

## 迁移清单

| 动作 | 对象 |
| --- | --- |
| 迁入 core | `packages/plugin/src/render/**`（19 文件）→ `packages/core/src/render/`；`theme.js` → `packages/core/src/theme/vocabulary.js`；`theme.css` → `packages/core/src/theme/structure.css` |
| 迁入 core 测试 | `packages/plugin/test/theme.test.mjs`、`diagnostics.test.mjs` 中属渲染层的断言 → `packages/core/test/` |
| 新增 | `core/src/theme/{default.js,structure.js,index.js}`；`scripts/emit-theme-structure.mjs`；`packages/cli/src/host-html.js` |
| 删除 | `packages/plugin/src/styles/{soft,neo,glass,lively}.css`；`packages/plugin/src/styles.js`；`packages/plugin/src/theme.{js,css}` 迁走后不留副本；`packages/plugin/test/{css-loader,css-hook}.mjs`；`packages/plugin/test/soft-states.test.mjs`（内容改写为单主题断言） |
| 改 | `core/package.json` 的 exports 增 `./render` `./theme`；`plugin/src/client.js` 改 import `dil-core/render`；`cli/src/render.js` 改为驱动运行时；`scripts/{preview,audit-theme,check-freshness}.mjs`；根 `package.json` 的 build 与 test glob |
| 重写断言 | `built.test.mjs`、`config-schema.test.mjs`、`plugin.test.mjs`、`diagnostics.test.mjs`、`theme.test.mjs`、`cli.test.mjs` 里按四套风格写的部分 |

## 残留清单

| 位置 | 处理 |
| --- | --- |
| `docs/plugin-preview-{soft,neo,glass,lively}.html/.png`、`docs/plugin-preview.html/.png` | 由改后的 `preview.mjs` 重生成，只留一页一图 |
| `docs/board-preview-*.html/.png`（8 个） | 已核实无任何生成器引用，arch-board 只产出 `board.html` 与 `board-{overview,core,panel,plugin,plugin-render}.png`。直接删除 |
| `docs/board.html`、`docs/board-data.json` | 标题与清单含「四套主题」与四个 CSS 文件，改文案后重生成 `board.html` |
| `docs/theme-audit.json` | 由 `audit-theme.mjs` 写出，随脚本改造更新 |
| `docs/profile-test.md` | 历史记录，非自动化校验。保留并注明属旧版本，或删；由 builder 决定 |
| `packages/plugin/lib/*.js` | 构建产物，随 `npm run build` 重生成 |
| `README.md` | 「Three layers」需补渲染与主题两层的归属；增一节说明外部项目如何只用 core |

## 配置与向后兼容

- 设置表单去掉 `style` 字段，但 `validateConfig` 保留它作为「接受但忽略」的弃用字段，四个旧值归一化。直接删会让带 `style` 的已保存配置触发 `unknown config key`，`additionalProperties: false` 使 cordis 抛 `ValidationError`，整个 host fiber 不激活（[host.js:210-225](../../../packages/plugin/src/host.js#L210-L225)）；`docs/profile-test.md:417,679` 记录了这类 profile。
- `publishedConfig()` 只发布 `{ enabled }`；`client.js` 的 `adoptConfig()` 去掉风格分支。
- `index.js` 对外导出的 `STYLES` 不能直接删除，第三方按具名导入会在加载期报错。保留为单值数组或改名，具体形态留给 builder。
- `data-dil-style` 保留为 DOM 上的固定兼容属性，避免改动 `cli.test.mjs` 与预览文件名；CSS 不再依赖属性选择器切换。

## 打磨范围

以现 [neo.css](../../../packages/plugin/src/styles/neo.css) 的双向光照对为底，按参照图调整：基底改中性浅灰、收紧阴影半径、给凸起件补白色高光细边、拉开内凹槽与凸起面、五种语义 wash 从同色改为低饱和同色系、保留橙红类小面积点缀。落在 `default.js` 的 token 与 `rules` 里，不改组件类名。

## 验收

- `npm test` 全绿、fixtures 8/8、`check:freshness` 通过、`git diff --check` 无输出。
- core 可被独立使用：一个不依赖仓库其他包的最小示例能从 `dil-core` 导入编译、运行时、渲染与主题，用自定义 `h` 画出元素树；该示例写进 core README 并作为测试。
- 单渲染器：CLI 产物与插件卡片对同一文档输出相同的类名与 DOM 结构（控件 `disabled` 除外），由快照或对比断言守住。
- 主题契约测试：`tokens.light`/`tokens.dark` 键集合一致且等于 `MATERIAL_KEYS`、含 `var()`/`color-mix()` 的值原样保留、13 个外部回退未被压平、暗色四条选择器齐备、生成 CSS 无 `url()`/`@import`/`@font-face`/四套残留。
- `structure.js` 与 `structure.css` 一致，漂移测试照 `spec/components.json` 的先例。
- `audit-theme.mjs --strict` 改为契约校验后通过。单主题下旧的跨套比较恒空，不能只把 `STYLES` 改成单值；新校验逐项判键集合、值形态、明暗齐备、无残留、组件类名契约，并渲染 light / dark 两页确认材质属性变化而字体与胶囊形状不动。`carriesPaint()` 里硬编码的 `rgb(31, 107, 79)` 改为从 token 取。
- 预览改用临时脚本输出到 Temp，人工核对新拟态观感与两端一致性；不覆盖仓库 `docs/`。
- 不提交、不推送、不动 profile、不碰 54667 GUI、不改会话存储；不运行 `npm run check`。

## 已定决策

- 渲染器与主题整体归 core；CLI 与插件收缩为交互层，各自只提供元素工厂。
- 主题替换单元是 `theme` 对象，外部项目通过 API 注入，不改 core 源码。
- 暗色不另设视觉目标，从浅色材质逻辑推导；两张参照图都只有浅色。
- 明暗回退不对称：亮色带宿主回退，暗色不带。
- CLI 页面保持静态：共用渲染器与操作流后 DOM 与类名一致，控件 `disabled`、无脚本。要交互可后续加参数，不在本轮。

## 留给 builder 自行决定

具体 token 数值、阴影与圆角参数、生成器内部实现、`structure.js` 的生成方式、测试文件拆分与迁移顺序、临时预览脚本写法、core README 的示例形态。
