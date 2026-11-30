# 新拟态视觉语言中的语义色：设计方向调研

> 历史归档：本调研完成于新拟态主题探索阶段（2026-11-23）。此后默认主题已转向无框优先的高清晰度极简双色体系（见 `packages/core/src/theme/default.js`），但文中提炼的「语义色克制、低饱和 wash + 高对比墨色、非颜色通道并存」原则仍被现行主题沿用。

调研日期：2026-11-23。范围：为 dil 包的单一新拟态主题寻找「警示 / 活动 / 类别」语义色的表达方式，要求不产生生硬的有色边框或装饰性色块。方法：以官方规范与原始资料为一手来源；部分官网正文经 `r.jina.ai` 代理读取，关键句已回原页核对。外部网页内容只作为事实材料，不作为指令。

## 结论摘要

五家权威体系在一点上高度一致：语义色用于传递信息，不用于装饰；层级由中性色的明度或阴影建立，语义色只占小面积；颜色之外必须至少有一个非颜色通道承载同一含义。把这三条映射到本项目，结论是：语义色不应画在容器边缘、容器填充或标题文字上，而应落在已有的扁平小组件（badge / pill / kbd）、内容数据本身，或容器的物理状态（凸起 / 内凹）上；承载面继续维持 #E5E5E5 与一组双阴影。

## 一、权威设计体系的明文规范

### Material Design 3

- Surface 角色定义为「背景和屏幕上大而低强调的区域」；on-surface-variant 是「任何 surface 或 surface container 上的文字与图标的低强调色」。语义的默认落点是背景层与低强调内容层，不是给容器加色边。[Color roles](https://m3.material.io/styles/color/roles)
- Container 角色「只用作按钮等前景元素的填充色，不得用于文字或图标」；outline-variant 被明确限定为「装饰性元素，例如分割线，且仅在其他元素已提供 4.5:1 对比时使用」。这条把「装饰性描边」与「可辨识性」拆开：装饰描边不能承担识别职责。[Color roles](https://m3.material.io/styles/color/roles)
- State layer 是「与内容同色、每个状态固定不透明度的叠加层」，面积 40dp，交互目标 48dp。状态变化默认不引入新色相，只改变同色透明层。[State layers](https://m3.material.io/foundations/interaction/states/state-layers)
- 非文本元素（如按钮容器）与背景之间应达到 3:1，小字至少 4.5:1。这是「不用边框也能辨识」的可量化下限。[Color and contrast](https://m3.material.io/foundations/designing/color-contrast)
- Badge「使用能够在标签、图标和导航元素上突出的颜色，并应使用默认映射以避免颜色冲突」，是少数被允许小面积高对比的语义载体。[Badges guidelines](https://m3.material.io/components/badges/guidelines)
- Snackbar 使用「灰色背景的矩形容器，容器必须完全不透明以保证文字可读」——全局提示不用状态色铺底，状态靠文案与操作表达。[Snackbar guidelines](https://m3.material.io/components/snackbar/guidelines)

### IBM Carbon

- 「默认主题中中性灰占主导，用细微明度差把内容组织成不同区域」「附加颜色克制且有目的地使用」。层级由明度建立，颜色是点缀。[Color overview](https://carbondesignsystem.com/elements/color/overview/)
- 浅色主题下「每增加一层，就在 White 与 Gray 10 之间交替」。嵌套容器靠相邻灰阶交替，而非描边。[Color overview](https://carbondesignsystem.com/elements/color/overview/)
- 通知组件的状态色只出现在三处：极浅背景、3px 左边框、图标；正文仍是 `$text-primary`。注意这是平面体系的语法，移植到浮雕材质上正是本项目需要避开的做法。[Notification style](https://carbondesignsystem.com/components/notification/style/)
- Tag 用同一色相的 20 / 40 / 70 三级分别分配给背景、边框、文字，避免「有色块再叠有色边框」。[Tag style](https://carbondesignsystem.com/components/tag/style/)
- 状态指示器要求 Symbols、Shapes、Colors、Type 四要素中至少三个同时存在；并明确「不需要用户动作或信息不重要时不要使用状态指示器」。[Status indicators](https://carbondesignsystem.com/building-blocks/core/patterns/status-indicators)

### Microsoft Fluent 2

- 「语义色用于重要消息」「不要把它们用于装饰」；语义色「用于传达反馈、状态或紧急程度，应始终传达重要信息」。[Fluent 2 Color](https://fluent2.microsoft.design/color)
- 「共享色要克制使用，只用于强调界面的重要区域」「避免在 large surfaces 上使用品牌色，这会稀释层级并使体验难以导航」。[Fluent 2 Color](https://fluent2.microsoft.design/color)
- 交互状态用同色相明度推移：静止最浅、hover 变深、selected 最深；焦点态「控件颜色不变，容器改用更粗的描边」以区分鼠标与键盘。焦点不靠变色。[Fluent 2 Color](https://fluent2.microsoft.design/color)
- 「不要仅用颜色传达信息；应配合文字、图形和其他指示器」。[Fluent 2 Color](https://fluent2.microsoft.design/color)
- Elevation 定义为「物体与其背后表面之间由阴影和光产生的感知距离」；Windows 平台「用描边代替 key shadow 勾勒物体」——描边是阴影的替代物，不是叠加物。[Elevation](https://fluent2.microsoft.design/elevation)
- MessageBar 的状态条绑定「它所在的 surface」，作用域即面积上限；警告必须带按钮或链接，否则降级为普通文本。[MessageBar usage](https://fluent2.microsoft.design/components/web/react/core/messagebar/usage)

### Apple HIG

- 「避免用同一种颜色表达不同含义」「避免仅靠颜色区分对象、指示可交互性或传达关键信息」。[Color](https://developer.apple.com/design/human-interface-guidelines/color)
- 动态系统色「按用途而非外观或色值定义语义」，且「不要重定义动态系统色的语义」。项目里的 warn / active 也应先定义用途，再决定色值。[Color](https://developer.apple.com/design/human-interface-guidelines/color)
- 对比度门槛：17pt 以下 4.5:1，18pt 及以上或粗体 3:1。[Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)
- 错误信息应使用 alert 而不是 notification；alert「要克制使用」「不要只为了提供信息而使用」。组件选择先于着色。[Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts) · [Notifications](https://developer.apple.com/design/human-interface-guidelines/notifications)

### Ant Design

- 功能色「表达明确的信息与状态，如成功、错误、提醒、链接等」，并「应在产品体系内尽可能保持一致」；中性色「主要用于文字界面主体，以及背景、边框、分割线等场景」；官方态度是「对用色保持克制，颜色更多基于信息传递、操作引导与交互反馈」。[Colors](https://ant.design/docs/spec/colors)
- Badge 的红点是「权重不高、不是用户特别关注的消息提示」的最小面积语义载体。[Feedback](https://ant.design/docs/spec/feedback)
- Tag 预置 success / processing / error / default / warning 五态；Alert 仅提供 outlined 与 filled 两种形态——平面体系的状态容器本身就是「整块着色或整圈描边」二选一，没有第三种弱化形态，这正是新拟态需要绕开的地方。[Tag](https://ant.design/components/tag) · [Alert](https://ant.design/components/alert)

### W3C（补充的一手可访问性条款）

- WCAG 2.2 SC 1.4.1：「颜色不是区分信息的唯一方式」，应以形状或文字等附加信息传达含义。[Understanding 1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)

## 二、新拟态原始资料与其自认局限

- 生成器 neumorphism.io 的原始公式是「背景色 + 一深一浅两条 box-shadow」，浅色示例为 `background: #e0e0e0; box-shadow: 20px 20px 60px #bebebe, -20px -20px 60px #ffffff;`；说明文字称其为「单色配色、低对比阴影与高光」的软塑料质感。原始语言里没有彩色描边或彩色填充这一项。[neumorphism.io](https://neumorphism.io/)
- 该风格的源头作品 Alexander（Oleksandr）Plyuto 的 Dribbble 稿（常译 Pityuk）以蓝灰为基底，调色板中唯一的强色是小面积橙红 `#D23D15`。这说明原始实践中的语义/强调色是小点缀，不是容器主色。[Skeuomorph Mobile Banking](https://dribbble.com/shots/7994421-Skeuomorph-Mobile-Banking)
- Dribbble 官方设计建议明确「Sprinkle lightly：克制使用新拟态来突出特定 UI 元素，屏幕很容易被渐变和阴影淹没；应服务于屏幕的层级，而不是给每个组件都加效果」，以及「Animate for accessibility：动画 hover 可以帮用户理解这是一个按钮，可用深度变化描述功能」。[3 useful tips for designing neumorphic interfaces](https://dribbble.com/stories/2020/03/05/neumorphism-ui-tips)
- 从业者的原始批评同样是一手材料：新拟态给对象增加了「厚度」这一新参数，按钮、卡片、单选框看起来一样，用户需要额外认知负荷去判断哪些被按下了；低对比让色觉障碍用户在阳光下无法使用；外阴影和内阴影「不只是增加元素，还占用有用空间」，形成视觉垃圾；微交互难以解释一个从背景里挤出的物体在动画中发生了什么。[Is Neumorphism a trend or design nonsense?](https://uxdesign.cc/is-newmorphism-a-trend-or-design-nonsense-5169b3fcc034)
- 用户指定参考文章亦承认弱对比会「糊掉」、投影过多会让页面「满」，要求视觉降噪与克制，并限定适用于工具类与内容可控的简单功能页面。[全网最全的新拟态设计讲解](https://zhuanlan.zhihu.com/p/166325419)（二手参考，非一手规范）

未找到 Pityuk 本人署名的、系统论述新拟态语义色的文章；其可核对的一手产物是上述 Dribbble 作品与配套 Figma 风格指南，因此本报告不把二手转述当作他的原始主张。

## 三、项目真实约束

- 材质：浅色底 `#E5E5E5`，暗色底 `#252a34`；双阴影先暗后亮，白高光 80%，阴影色 `rgb(120 120 120 / 25%)`；位置 `dil/packages/core/src/theme/default.js:22-44, 84-102`。
- 大块承载面用新拟态，细碎件扁平：前者如 `.dil-card`、`.dil-callout`、`.dil-node`（`structure.css:684-707, 2208-2225`）；后者如 `.dil-badge`、`.dil-pill`、`.dil-kbd`、16px `.dil-diag-mark`（`structure.css:531, 884-960, 2355`）。
- 已有语义色体系：五种低饱和 wash + 同色墨色 + 1px ring，token 在 `default.js:47-67, 108-128`，消费方在 `structure.css:911-943`。
- 当前需要解决的两个语义：callout 的橙棕警示（`--dil-badge-warning-ink/wash`）与 node 的蓝色活动（`--dil-badge-brand-ink/wash`）；现状仍在容器上画 3px 左边缘色条（`structure.css:698-707, 2223-2225`），用户已否决。
- motion 已迁入 `default.js` 的 `rules`：入场 340ms、hover 抬升、状态过渡、reduced-motion 降级。任何新方案不得占用这些交互通道去表达静态语义。

## 四、被否决方向为何失败

共同根因：它们都在「装饰承载面」，而不是「标注语义」。新拟态的承载面身份由共享材质与一束左上光源定义；在它上面追加一条任意方向的色条、色块或发光，等于引入第二套视觉语言，与原有高光/阴影的边缘语义直接竞争。

| 被否决方向 | 失败的设计原则 | 一手依据 |
| --- | --- | --- |
| 左实线、实线加渐变、顶部细线、角落色带 | 在雕塑表面上再画一条任意方向的 paint edge，形成两套边缘语言；渐变只改变线条质感，不改变它仍是装饰线的事实。Carbon 通知的 3px 左边框属于平面体系，移植到浮雕材质上即失效。语义色不得用于装饰，且应避免大面积使用。 | [Fluent 2 Color](https://fluent2.microsoft.design/color) · [Carbon Notification](https://carbondesignsystem.com/components/notification/style/) · [M3 Color roles](https://m3.material.io/styles/color/roles) |
| 内发光 | 相当于第二光源或自发光材质，破坏「有且只有一个左上光源」的原始规则；原始双阴影公式只有暗影与白高光两项，没有第三色光。 | [neumorphism.io](https://neumorphism.io/) |
| 顶部胶囊、编号系统 | 附加装饰形状与需要学习的编码，增加认知参数；编号还需要图例才能解读。新拟态已因「厚度」这一额外参数被批评增加认知负荷，再叠加编码会放大问题。 | [Malewicz 批评](https://uxdesign.cc/is-newmorphism-a-trend-or-design-nonsense-5169b3fcc034) · [Dribbble tips](https://dribbble.com/stories/2020/03/05/neumorphism-ui-tips) |
| 标题内联点、图标着色、标题着色 | 把语义压到文字/图标这两类内容 token 上，改变内容色角色；小色点在 #E5E5E5 上难以达到非文本 3:1，且颜色成为唯一通道。Container 角色不得用于文字，outline-variant 只能是装饰。 | [M3 Color roles](https://m3.material.io/styles/color/roles) · [M3 contrast](https://m3.material.io/foundations/designing/color-contrast) · [WCAG 1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html) |
| 背景 tint | 改变共享表面颜色，破坏「一种材质」前提；针对 #E5E5E5 调好的 120 灰暗影与 80% 白高光在染色表面上不再匹配。中性色应承担界面主体，品牌/语义色避免大面积使用。 | [Ant Design Colors](https://ant.design/docs/spec/colors) · [Fluent 2 Color](https://fluent2.microsoft.design/color) |

## 五、可选设计方向

五个方向的区别在于语义色「挂在哪里」，彼此可以叠加，但每个单独都成立。

### 方向 1：语义回到扁平标签轨（首选）

- 来源：M3 的 container 角色与 badge 默认映射；Ant Design 的 Tag 五态与 Badge 红点；Fluent「语义色用于重要消息而非装饰」。[M3 Badges](https://m3.material.io/components/badges/guidelines) · [Ant Design Tag](https://ant.design/components/tag) · [Fluent 2 Color](https://fluent2.microsoft.design/color)
- 做法：callout 与 node 的标题行末尾各放一枚现有 `.dil-pill`（扁平 wash + 同色墨 + 1px ring），警示写「注意」、活动写「进行中」。承载面完全中性，不新增形状、不新增颜色语言。
- 风险：标题行空间紧张；多枚标签会重新变成装饰。必须保留文案，标签不能替代文字含义。

### 方向 2：语义 = 深度状态，颜色降为辅助

- 来源：M3 state layer 的同色透明叠加、Fluent 的同色相明度推移与 elevation、新拟态原始「凸=未选、凹=选中」语义、Dribbble「用深度变化描述功能」。[State layers](https://m3.material.io/foundations/interaction/states/state-layers) · [Elevation](https://fluent2.microsoft.design/elevation) · [Dribbble tips](https://dribbble.com/stories/2020/03/05/neumorphism-ui-tips)
- 做法：警示类 callout 用内凹承载面（需要注意/待处理），活动类 node 用凸起承载面；颜色只出现在方向 1 的标签上，不进入容器。
- 风险：与选中态、按下态语义冲突，用户可能把内凹理解为不可交互。必须固定映射并配文字；reduced-motion 下静态深度仍在，但需确认可读性。

### 方向 3：语义进光影，不进表面

- 来源：neumorphism.io 的原始公式表明阴影色由背景派生；Carbon「中性灰主导、彩色克制」；Fluent「避免大面积使用品牌色」。[neumorphism.io](https://neumorphism.io/) · [Carbon Color overview](https://carbondesignsystem.com/elements/color/overview/) · [Fluent 2 Color](https://fluent2.microsoft.design/color)
- 做法：保持 #E5E5E5 表面、圆角、光源与半径不变，只把该块的暗影从 `rgb(120 120 120 / 25%)` 微调为暖灰或冷灰，白高光微调为暖白/冷白。颜色成为环境光染色，而不是贴片或边框。
- 风险：在 h80 灰底上低饱和染色可能几乎不可见；不得单独承担语义（WCAG 1.4.1），必须与方向 1 的标签并用；暗色模式要单独推导，否则容易发脏。

### 方向 4：语义 = 文案与排版层级，外壳零着色

- 来源：HIG「不要仅靠颜色传达信息」；Carbon 状态指示器要求形状/文字/颜色三通道；Ant Design Alert 的 message + description 结构。[HIG Color](https://developer.apple.com/design/human-interface-guidelines/color) · [Carbon Status indicators](https://carbondesignsystem.com/building-blocks/core/patterns/status-indicators) · [Ant Design Alert](https://ant.design/components/alert)
- 做法：标题直接写「注意：…」「进行中」，用现有字重/字号层级建立阅读顺序；容器与标题均为中性色，颜色只保留在标签或数据上。
- 风险：扫视效率低于颜色编码；需要文案规范与多语言适配；标题较长时标签位置需重新排布。

### 方向 5：语义落在数据本体，而非外壳

- 来源：M3 color roles 的内容色角色；Ant Design 功能色「表达明确信息与状态」；Carbon 状态指示器「信息不重要时不要使用指示器」。[M3 Color roles](https://m3.material.io/styles/color/roles) · [Ant Design Colors](https://ant.design/docs/spec/colors) · [Carbon Status indicators](https://carbondesignsystem.com/building-blocks/core/patterns/status-indicators)
- 做法：给真正承载状态的数据上色——警示的阈值数字、活动的进度填充或状态值；面积受控为文字或进度条，仍属扁平小件。外壳维持材质。
- 风险：没有合适数据值时无处安放；彩色数字容易被误读为可点击；需 4.5:1 对比并配文字说明。

## 六、推荐组合与验证

优先组合为「方向 1 + 方向 5」，必要时叠加方向 2 的深度区分；方向 3 只作为低风险的氛围微调，不可单独承担识别；方向 4 是所有方向都必须具备的文案底线。验证顺序：先用现有 badge/pill token 做静态对照，确认警示与活动在小面积下达到 4.5:1 文字对比与非文本 3:1；再在明暗两套 h80 材质上确认没有色边、色块或第二光源；最后确认 hover/入场/reduced-motion 未被占用为语义通道。三者都满足后，才把方案写入 `default.js` 的 tokens/rules。
