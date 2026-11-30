# DIL 语法规范

本规范描述 `packages/core/src/emit/`、`catalog/`、`scan.js` **已经实现**的行为。出现分歧时以这三个模块为准，规范随之修订。

## 证据级别

每条规则后面标注级别：

| 级别 | 含义 |
| --- | --- |
| `tri` | 三份公开拆解一致：Thesys、Disdjj，以及由二者派生的实现 |
| `single` | 单一来源（一份拆解，或一次实测的原生行为） |
| `own` | 本项目自定，上游无对应行为 |

`tri` 与 `single` 只说明上游也这么做；落地的判定仍以本仓库代码为准。`own` 全部由本仓库代码定义。

---

## 一、词法层

一份 DIL 文档由四种记号构成。

### 1.1 Markdown 文本 `tri`

行文是最外层的默认记号。竖直方向按空行切成块（见第二节），块内字符即文本，落到常量表。同一段文字的连续多行合并成一行：行首行尾空白去掉，行间以单个空格连接（`scanDocument` 的 paragraph 分支）。实测三行 `one` / `two` / `three` 得到常量 `"one two three"`。

行内 Markdown 在 **Markdown 行文**中识别：`**粗体**` 与 `__粗体__` 编译成 `bold`，`*斜体*` 与 `_斜体_` 编译成 `italic`，单个反引号包裹的片段编译成 `code`，`[标签](地址)` 编译成 `link`（`href` 为字面量属性）。未闭合的 `**` 按普通文字处理，不报诊断（`parseInline` 找不到闭合位时把标记写回缓冲区）。`tri`

### 1.2 JSX 标签 `tri`

标签名以字母开头，后续允许 `[A-Za-z0-9_.-]`（`parseTag` 的匹配式为 `^[A-Za-z][\w.-]*`）。属性名允许 `[A-Za-z_$][\w$:-]`。

属性值有三种写法：带引号的字符串（按字面量读入）；花括号包裹的表达式（先按字面量解析，是字面量就折叠成常量属性，否则作为表达式留在代码里）；裸词（必须能读成字面量，否则整个标签作废）。只有属性名没有等号的写法等于 `true`：`<switch checked/>` 编译出 `checked: true`。花括号展开的属性记为 spread，编译成 `...__dilSafe(() => (…), {})`。`tri`

**标签正文内的 Markdown 不展开，但支持 `\(…\)` / `\[…\]` 公式与 `<codeblock>` 原文正文。** `<card>**粗体**</card>` 的正文仍是纯文本常量，不会生成 `bold`（组件内加粗/斜体请使用 `<bold>` / `<italic>`）；但 `parseMarkup` 会在切分 `<`、`{` 之前先识别 `\(…\)` 与 `\[…\]` 定界符并产出 `math` 节点，确保公式内部的 `{…}` 不会被误认为表达式插值。`<codeblock>` 属于原始文本标签（`RAW_TEXT_TAGS`），其标签正文内的换行、缩进、`<` 与 `{` 均原样保留（若整段正文恰好是一个单独的 `{expr}` 表达式，则按动态表达式编译）。`own`（本仓库实现的选择）

正文空白按 JSX 规则折叠：跨行的文本段删去首尾空白、内部换行压成单个空格；只由缩进组成的文本段整段丢弃（`normalizeMarkupText`）。`single`

### 1.3 表达式 `tri`

花括号开始，靠 `readBalanced` 找到配对的右花括号，其间尊重字符串、模板字符串、注释与嵌套。内容去除首尾空白后非空则编译成表达式子节点，生成 `__dilSafe(() => (…), null)`；内容为空不产生节点，也不报诊断。

行文里的插值前缀是 `$` 加左花括号。`Price is ${price} today` 得到一个表达式子节点，前后文各自成为常量。标签正文里左花括号直接表示表达式，不需要 `$` 前缀。`own`（该前缀是 Markdown 行文层的约定）

### 1.4 语句行 `tri`

语句行以 `{@` 开头（允许前置空白），独占一行，内容可跨行，靠 `readBalanced` 找到配对的花括号闭合。语句在**块扫描阶段**收集，编译后提升到组件函数体的前部，位于渲染返回之前。

首 token 之后是作用域名：`@body` 被接受并剥掉，其他任何 `@名字` 产生 `unsupported_scope` 诊断并丢弃整条语句。没有 `@` 前缀的语句作为普适语句接受。`own`（作用域白名单是本项目自定）

同一行里出现多个 `{@…}` 时只取第一个，其余部分作为其后的文本。`single`

### 1.5 半成品截断规则 `tri`

编译器的输入可能是流式生成到一半的文档，下列规则保证「未完成」不等于「出错」。

| 情况 | 行为 | 诊断 |
| --- | --- | --- |
| 标签没闭合 | 元素照常生成 | `unclosed_tag`，带 `tag` 与 `autoClosed: true` |
| 语句没闭合 | 该块不进函数体 | `dropped_incomplete`，`construct: "statement"`，`text` 为前 40 字 |
| 行文里 `$` 加左花括号没闭合 | 该处起的剩余文本全部丢弃 | `dropped_incomplete`，`construct: "interpolation"` |
| 标签头正写到一半 | 回退到最后一个完整构造 | `dropped_incomplete`，带 `at`（`lastGood` 位置） |
| 独占一行的公式没闭合 | 不生成 `math` 节点 | `dropped_incomplete`，`construct: "math"` |
| 标签正文内的 `\(…\)` / `\[…\]` 公式没闭合 | 不生成 `math` 节点，截断该处文本 | `dropped_incomplete`，`construct: "math"` |
| 围栏代码块没闭合 | 视为延续到文档末尾 | 无 |
| Markdown 行文里的行内公式没闭合 | 降级为纯文本 | 无 |
| 游离的闭合标签 | 不产生节点 | `stray_close_tag`，带 `tag` |
| 标签正文里出现语句 | 丢弃该语句 | `statement_in_markup`，带 `text` |

几条容易误判的细节：

- `unclosed_tag` 是**逐层**记录的，仍留在栈上的每个元素各记一条，不合并。
- `$` 加左花括号的不完整插值丢的不是整行，而是该位置到文档末尾的全部内容。实测 `A price of ${amount` 之后的一切都不会出现在结果里。
- 行内公式截断不保留反斜杠：`Half a formula \(\frac{a}{b}` 这类输入降级成常量 `"Half a formula (\rac{a}{b}…"`，`\f` 被当作普通转义吃掉了反斜杠。
- 围栏代码块没有收尾围栏时整份余下文本都是代码，`codeblock` 仍会生成。

### 1.6 转义 `tri`

行文中的反斜杠按 `scan.js` 的 `ESCAPABLE` 白名单判断（CommonMark 标点集，外加 `=` 与 `/`）。命中白名单时输出该标点本身并前进两个字符；未命中时输出一个反斜杠并前进两个字符。

因此 `\lambda` 变成 `ambda`，`\frac` 变成 `rac`。这正是 LaTeX 命令必须走定界符的原因，见 `latex.md`。`tri`

---

## 二、降级层：Markdown 块到组件 `tri`

`scanDocument` 按行切块，`lowerDocument` 把块映射成组件。

| DIL 块 | 生成的组件 | 说明 |
| --- | --- | --- |
| 一到六级标题 | `<title size=…>` | 字号依次为 `2xl` / `lg` / `md` / `sm` / `sm` / `xs`（`HEADING_SIZE`） |
| 段落 | `<text>` | 块内多行以单个空格连接 |
| 无序或有序列表 | `<list ordered=…>` 加若干 `<item>` | 有序判定看列表标记里是否含数字；缩进且非空的续行并入上一项 |
| 引用 | `<quote>` | 连续引用行以单个空格连接 |
| 围栏代码块 | `<codeblock language=…>` | 围栏后到行尾的文本是 `language`，为空则不设该属性 |
| 分隔线（三个以上 `-`、`*`、`_`） | `<divider>` | |
| 以标签开头的连续行 | 该标签本身 | 按 `markupState` 收集到深度归零且无未完成构造为止 |
| 独占一行的公式 | `math` 节点（`display: true`） | 见 `latex.md` |
| 语句行 | 提升的语句 | 见第三节 |

`#` 与标题文字之间必须有空白，`#nospace` 是普通段落。`single`

`scanDocument` 的块判定顺序是围栏、标题、分隔线、引用、公式、语句、列表、标签、段落。段落收集时遇到上述任一起始行、空行或围栏即停止。`tri`

标题、列表项、引用内容都调用 `parseInline`，因此都支持行内 LaTeX 与行内 Markdown。`single`

---

## 三、表达式层

### 3.1 语句只接受 `@body` 作用域 `own`

语句首 token 为 `@名字` 时只有 `body` 被接受，其他作用域记 `unsupported_scope` 并丢弃。`compileDil` 与 `compileComposite` 使用同一套规则。

### 3.2 状态调用自动注入 `{ key: 变量名 }` `single`

`withStateKey` 匹配 `const` / `let` / `var` 后接绑定名、等号、`DIL.useState(` 或 `DIL.useReducer(` 的语句，并给该调用补一个末位实参。key 的取法：

| 绑定形态 | key |
| --- | --- |
| 标识符 `seats` | `"seats"` |
| 数组解构 `[seats, setSeats]` | `"seats"`（第一项） |
| 对象解构 `{ seats }` | 不注入 |
| 数组解构首项不是简单标识符 | 不注入 |

**只在调用参数只有一个时注入。** `splitTopLevel` 数出多于一个顶层参数时原样保留，不重复追加（写成 `DIL.useState(8, { key: "seats" })` 会被识别为已有 key，不再追加）。没有绑定声明的调用同样不注入。

实测产物：`const [seats, setSeats] = DIL.useState(8, { key: "seats" });`

### 3.3 派生声明用 `__dilSafe` 包裹 `own`

`withSafeInitializer` 决定一条语句是否包一层 `__dilSafe(() => (…), undefined)`：

| 语句形态 | 处理 |
| --- | --- |
| 含 `DIL.use` 且后接大写字母 | 原样保留，状态与 hook 不包裹 |
| `const` / `let` / `var` 后接名字、等号、初始化式 | 初始化式不是字面量时包裹；是字面量时原样保留 |
| 以 `function` / `class` / `for` / `while` / `if` / `switch` / `try` / 注释开头 | 原样保留 |
| 以 `return` 开头 | 丢弃并记 `dropped_return` |
| 其他可执行语句，括号平衡 | 包成 `__dilSafe(() => (…), undefined);` |
| 其他可执行语句，括号不平衡 | 原样保留 |

`__dilSafe` 在同一函数作用域内就地声明：抛错时取 `failureValue`，不中断整次渲染。

字面量判定用 `isLiteralExpression`（即 `parseLiteral`）：只认数组、对象、字符串、数字、`true` / `false` / `null`，不认任何自由标识符、调用或成员访问。因此 `const n = 8` 原样保留，`const t = seats * 12` 被包裹。`single`

### 3.4 `return` 被丢弃并记诊断 `own`

返回语句在组件函数里会占住渲染结果的返回位置，编译器丢弃它并记 `dropped_return`，语句计数相应减一。

---

## 四、宿主约定层

### 4.1 目录校验 `tri`

字面量属性逐个对照 `catalog/entries.js` 的属性描述符，检查分两条通道：

- `validateProps` 处理字面量属性：目录里没有该属性名记 `unknown_prop`；类型不符记 `invalid_literal`，带 `expected`、`got`。两者都丢弃该属性，其余属性照常编译。
- `emitNode` 处理表达式属性：不做类型校验，但属性名仍要校验。已知组件上出现目录里没有的表达式属性，记 `unknown_prop` 并丢弃。

`expected` 是 `describeExpected` 的文案（如 `"a string"`、`"one of: xs, sm, md, lg, xl, 2xl, 3xl"`），`got` 是 `describeLiteral` 给出的类型名。

token 型属性（`padding`、`gap`、`size`、`radius`、`weight`）只校验名字是否落在 `scaleTable` 里：`padding={3}` 合法，`gap="lg"` 不合法（`space` 表里没有 `lg`）。数值属性只校验是不是有限数字，上下界 `min` / `max` 不参与编译期校验。`single`

### 4.2 未知组件保留给宿主画占位 `own`

`validateProps` 在组件名不存在时直接返回全部属性、不产生诊断，`emitNode` 把未知组件原样发出。宿主拿到该调用后自行决定占位形态。

后果有两条必须知道：

- **不存在 `unknown_component` 诊断码。** 目录里查不到组件时不报任何诊断，属性也不校验。占位块本身即是信号。
- 未知组件的属性不进入任何校验分支，字面量与表达式一律保留。

### 4.3 token 只有名字没有值 `own`

编译产物里保留的是 token 名（`{ size: "2xl" }`、`{ padding: 3 }`），从不写入像素值。`catalog/tokens.js` 里的 `SPACE` / `RADIUS` / `SIZE` / `WEIGHT` 是宿主实现的默认参照，编译器只借用其键集合做合法性判断。`single`

---

## 五、与原生 DIL 的关系

### 照抄的部分

- 四种记号的形态：行文、标签、表达式、语句行；
- 半成品截断的四条主线：标签自动闭合、语句丢弃、不完整插值丢弃、正在输入的标签回退；
- Markdown 块到组件的映射表与标题字号层级；
- 目录校验的两类丢弃：未知属性、类型不符；
- 状态调用自动注入 key、派生值安全包裹的思路。

### 本项目扩展的部分

- `{@body}` 的作用域白名单，以及 `unsupported_scope`、`dropped_return` 两个诊断码；
- spread 属性与 `__dilSafe` 包裹；
- 常量表：文本抽进 `__dilConstants`，流式增长时变的是数据而不是程序；
- 复合组件编译（`compileComposite`）与常量内联模式；
- 未知组件画占位而不报错；
- 行文里的 `$` 插值前缀。

### 尚未实现的

- 块级 Markdown 的嵌套列表、表格、图片、任务列表。`scanDocument` 只识别标题、段落、列表、引用、围栏、分隔线、公式、语句、标签九类；
- 行内强调的嵌套与交叉：`parseInline` 闭合时取第一个同名标记，不处理嵌套；
- 标签正文中的行内 Markdown；
- `\[…\]` 之外的块级公式定界符（用成对美元符号包裹的写法）；
- 属性表达式的编译期语法检查：表达式原样进入代码，错误留到运行时的 `__dilSafe` 兜住；
- 数值属性的上下界校验（`min` / `max` 只在目录里声明，编译器不检查）。
