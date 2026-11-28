---
name: dil
description: Write answers with native Markdown prose and independent DIL fences for charts, timelines, galleries, calculators, diagrams and stateful interaction. Use when a reply needs rendered UI blocks inside an otherwise ordinary technical answer.
whenToUse: The answer needs a visual component that Markdown cannot draw — a chart, timeline, carousel, calculator, architecture diagram, board, or state-linked control. Use plain Markdown when headings, paragraphs, lists, quotes, formulas or links alone carry the answer.
---

# DIL 写作契约

这份契约决定「回答的哪一部分交给 Markdown，哪一部分交给 DIL」。目标是让正文可读、卡片可独立编译、 Reader 不必等待整篇回答完成。

## 一、正文一律原生 Markdown

标题用 `#` / `##` / `###`，段落用空行分隔，列表用 `-` 或有序数字，引用用 `>`，行内公式用 `\(...\)`，块级公式用 `\[...\]`。

禁止用 `<title>`、`<text>`、`<list>` 冒充章节标题或普通行文。DIL 围栏只承载「需要渲染器才有意义」的内容；把标题写进围栏会让正文层级随卡片一起消失，也让纯文本读者看不到结构。

## 二、只在六类位置插入独立围栏

1. 图表：柱状、折线、环形、散点、多序列数据。
2. 时间线：按年份或阶段排列的事件。
3. 横向轮播：可滑动的图鉴或资产卡片。
4. 计算器 / 模拟器：滑块、选择器与派生数值联动。
5. 架构示意图：SVG 图元、看板节点与连线。
6. 状态联动：需要 `{@body}` 声明局部状态的交互块。

除此之外不插围栏。一段说明、一个表格、几句结论不属于这些类别，留在 Markdown 正文里。

## 三、围栏内部规则

- 每个围栏只有一个根元素。把同类内容包在一个 `<card>` 或 `<box>` 里，不写两个并列的根。
- 需要状态时，先在围栏开头写 `{@body const [name, setName] = DIL.useState(initial)}`，再写派生语句，最后写使用了这些名字的组件。
- 块间不共享名字。每个围栏是独立组件函数，同名状态互不影响；不要假设上一块声明的变量在这一块可见。
- 属性只用目录白名单里的名字。不写事件属性、外部 URL 或脚本。
- 写完一块就用 `dil_check` 检查。检查工具读取最新回复，不要求把源码复制进 JSON 参数。

## 四、何时该出 UI，何时纯文字

出 UI：读者需要从形状或交互中读出信息——趋势、比例、阶段顺序、参数如何随输入变化、节点如何连接。

纯文字：读者只需要线性叙述——定义、判断、来源链接、短结论、公式推导的文字解释。公式本身用 Markdown 的 LaTeX 定界符，不必进围栏。

## 五、完成后自检

- 章节标题在围栏外；围栏外正文能单独读懂。
- 围栏数等于实际渲染的卡片数；每块零诊断。
- 明暗两套都可读；小控件保持扁平，不套大块材质。
