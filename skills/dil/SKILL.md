---
name: dil
description: Write interactive visual answers with native Markdown prose and embedded ```dil fences using structured DIL components, charts, calculators, timelines, swimlanes, multi-track pipelines, sequence diagrams, and board topologies.
whenToUse: Use whenever an answer benefits from inline charts, interactive parameter simulators, rich timelines, carousels, structured comparisons, swimlanes, multi-track pipelines, sequence diagrams, or tree/branching board diagrams embedded seamlessly in Markdown prose.
---

# DIL 自由布局与组件体系指南

DIL 采用 **「原生 Markdown 承载线性正文 + 独立 ```` ```dil ```` 围栏承载结构化视觉与交互组件」** 的无边界融合排版模式。

## 一、7 大类组件全景地图（先选层，再选组件，不要手拼复杂 SVG）

| 层级 | 职责 | 核心规范组件（优先使用） | 典型使用时机 |
| --- | --- | --- | --- |
| **1. 布局骨架** | 搭结构、分栏、渐进披露 | `card`, `box`, `row`, `grid`, `columns`, `tabs`+`tab`, `reveal`, `carousel`, `scroll`, `popover`, `divider`, `spacer` | 决定每个围栏的外框与内部排布 |
| **2. 数据可视化** | 图表、指标、比例、表格、演进 | `stat`, `chart`（含 `yLog`）, `sparkline`, `progress`, `table`, `kv`, `timeline`, `steps`, `badge`, `pill`, `codeblock`, `json` | 趋势/对数图、环形占比、位宽条、时间线、规格表、代码对比 |
| **3. 交互控件** | 绑定 `{@body}` 局部状态实时联动 | `segmented`, `radio`, `select`, `checkbox`, `switch`, `rating`, `slider`, `stepper`, `input`, `textarea`, `button`, `actions`, `form`, `option`, `field` | 模拟器、计算器、参数调节器、多场景切换 |
| **4. 拓扑、泳道与时序图** | 流程图、泳道图、多轨流水线、时序生命线、异形骨架 | **首选 `board` + `lane` + `node` + `edge`**；极简纯线条底图骨架才用 `svg` | 流程/分支/横纵泳道用 `board`；多轨时间/流水线用 `layout="timeline"`；时序调用链用 `layout="sequence"` |
| **5. 媒体与图标** | 内置矢量图标与图集 | `icon`, `image`, `gallery`, `avatar` | 39 个内置线条图标、图鉴与头像 |
| **6. 卡片内文本/公式** | 卡片/节点内的短文案、提示、清单与动态公式 | `title`, `text`, `caption`, `label`, `bold`, `italic`, `code`, `link`, `kbd`, `quote`, `callout`, `list`+`item`, `math` | 仅用于组件内部；章节标题与长段落留在围栏外 Markdown |
| **7. 复合模板** | 开箱即用高频组合 | `statRow`, `choiceCard`, `pricingCard`, `productCard` | 一行多指标、选项决策卡、方案对比卡 |

> 去重分工速查（避免重叠混用）：
> - 横向布局：等宽多列用 `grid`，左右非对称双栏用 `columns`（窄栏自动上下堆叠），单行标题栏/徽章/控件条才用 `row`；
> - 列表与条目：普通无序/有序列表留给原生 Markdown，图标+说明分隔行统一用 `<kv layout="row" divided>`，`<list>` 仅用于带勾核查清单 `variant="checklist"`；
> - 阶段与步骤：历史演进/多阶段富内容拆解用 `<timeline>`，带完成态进度追踪才用 `<steps>`。

## 二、可靠自由布局的 6 条铁律

1. **模糊边界、不滥用 `<card>` 且绝不大炮打蚊子**：每个 ```` ```dil ```` 围栏有且只有一个根元素，**不要给所有组件默认套 `<card>`**，也**不要把普通的无序/有序列表塞进 DIL**：
   - **普通列表留在原生 Markdown**：普通的 `- ` / `1. ` 列表、简单要点直接用原生 Markdown 写；图标+说明分隔行统一用 `<kv layout="row" divided>`（用 `description` 写说明句，`value` 只放短数值）；`<list>` 仅限带实心绿勾的 `variant="checklist"`，绝不用 DIL 渲染普通圆点列表；
   - **无外框融入正文（默认优先）**：独立图表 `<box gap={2}><text weight="semibold">标题</text><chart .../></box>`、编号时间线 `<timeline>...</timeline>`、规格表 `<box gap={2}>...<table .../></box>`、横向轮播 `<box gap={2}><carousel>...</carousel><caption .../></box>`、裸指标对比 `<statRow .../>`、图文横排 `<row align="start" gap={4}>...</row>`、独立代码块 `<codeblock .../>` 均**不套 `<card>`**；
   - **仅在需要聚合容器时用 `<card>`**：交互式模拟器/计算器、多元素说明面板、进度汇总面板、明确的分格指标卡才使用 `<card>`。
2. **严禁手拼复杂 `<svg>`（用结构化组件或 `<board>` 替代）**：
   - **绝对不要**用 `<svg>` 手算几十个像素坐标去画时间线、多行对照表、折线/柱状图或文字密集信息图——这类图一律改用 `<timeline>`、`<table>`、`<chart>`（指数跨度开 `yLog={true}`）或 `<progress segments>`；
   - **树状分支 / 思维导图 / 流程拓扑**：优先使用 **`<board direction="down|right" curve="bezier" fit>` + `<node>` + `<edge>`**，由布局引擎自动排布节点并画平滑 SVG 枝干连线，节点内部自由嵌套任何 DIL 组件（`<badge>`/`<stat>`/`<list>`/`<kv>`/`<progress>`）；
   - **异形有机骨架（例如一棵大树的枝干、同心圆环等已有布局做不到的形状）**：在 `<board fit>` 内放一个**只画纯几何枝干线条、不放文字**的 `<svg viewBox="...">` 作为底图骨架，再用带 `x`/`y` 坐标的 `<node>` 挂载真正的 DIL 内容组件，彻底杜绝 SVG 文字错位与重叠；
   - 独立 `<svg>` 仅限极简小图示（≤10 个几何图元、无密集文字）。
3. **主轴与防挤压定律**：
   - 等宽多列一律用 `<grid columns={2|3|4} gap={3}>`（窄容器自动折列），不要用 `<row>` 硬凑等宽列；
   - 标题栏左右对齐用 `<row justify="between" align="center">`（例如标题 + `<popover variant="icon" align="end"/>`）；
   - 左右非对称双栏（例如环形图 + 图例键值、示意图 + 说明文字）优先用 `<columns ratio="1:2" gap={4}>`（窄容器自动切换为上下堆叠，不会把右侧挤扁）。
4. **语义色与间距阶梯定律**：
   - 严禁硬编码 hex 颜色（如 `#ff0000`），只用语义色：`neutral | muted | brand | success | warn | error | info`（深色色块上文字用 `on-status`）；
   - 间距只用 0–8 阶梯（常用 `padding={4}`、`gap={3}` 或 `gap={2}`）。
5. **状态单向流动定律**：
   - 所有状态与派生值写在围栏最顶部：`{@body const [x, setX] = DIL.useState(64)}` → `{@body const y = x * 2}`；
   - 围栏间完全隔离，不共享变量名。
6. **正文边界与公式定律**：
   - 章节标题（`##`/`###`）、长段落、静态公式（行内 `\(...\)`、块级 `\[...\]`）放围栏外原生 Markdown；
   - 组件内动态公式用 `<math value={expr}/>`；**`$` 永远是普通货币符号（如 `$29`），不是公式定界符**；
   - 写完围栏后调用 `dil_check`（无参数）确认零诊断。

## 三、4 种经典自由布局原型（可直接套用组合）

### 原型 A：交互式模拟器 / 计算器（头栏 + 控件 + 图表/结果 + 说明）
```dil
{@body const [gpu, setGpu] = DIL.useState("H100")}
{@body const [ai, setAi] = DIL.useState(64)}
{@body const peak = gpu === "V100" ? 125 : gpu === "A100" ? 312 : 989.4}
{@body const bw = gpu === "V100" ? 0.9 : gpu === "A100" ? 2.039 : 3.35}
{@body const ridge = peak / bw}
{@body const perf = Math.min(peak, bw * ai)}
<card padding={4} gap={3}>
  <row justify="between" align="center">
    <text weight="semibold" size="lg">Roofline Simulator</text>
    <popover label="i" variant="icon" align="end" title="模型说明" body="基于 FP16 峰值算力与 HBM 带宽。"/>
  </row>
  <segmented fullWidth options={["V100","A100","H100"]} value={gpu} onChange={setGpu}/>
  <slider min={1} max={400} value={ai} onChange={setAi} label="Arithmetic Intensity" unit=" FLOP/Byte" marks={[1,100,200,300,400]}/>
  <chart type="line" height={240} xType="numeric" xMin={0} xMax={400} min={0} max={peak} unit="TFLOPS" frame={false}
    series={[{name:"Roofline", data:[[0,0],[Math.min(ridge,400),peak],[400,peak]], tone:"success"}]}
    annotations={[{type:"region", x1:0, x2:Math.min(ridge,400), tone:"brand"},{type:"region", x1:Math.min(ridge,400), x2:400, tone:"success"},{type:"line", x:Math.min(ridge,400), dashed:true, tone:"muted"},{type:"point", x:ai, y:perf, tone:"warn", dropLine:true}]}/>
  <statRow items={[{label:"可达算力", value:perf.toFixed(1), help:"TFLOPS", tone:"success", size:"lg"},{label:"利用率", value:(perf/peak*100).toFixed(1), unit:"%", size:"lg"}]}/>
</card>
```

### 原型 B：左图右表 / 环形占比 + 键值清单
```dil
<card padding={4} gap={3}>
  <row align="center" gap={4}>
    <chart type="donut" height={124} frame={false} centerLabel="112.9" centerSub="GB"
      series={[{name:"模型权重", data:[70], tone:"brand"},{name:"KV Cache", data:[42.9], tone:"success"}]}/>
    <box grow>
      <kv layout="row" divided items={[
        {label:"模型权重", value:"70.0 GB", swatch:"brand"},
        {label:"KV Cache", value:"42.9 GB", swatch:"success"},
        {label:"目标容量", value:"80 GB"}
      ]}/>
    </box>
  </row>
  <progress size="lg" value={141.2} max={100} label="显存需求 / 容量" tone="error" showValue/>
</card>
```

### 原型 C：多视图代码对比（分段 Tabs + 原样高亮代码块）
```dil
{@body const [tab, setTab] = DIL.useState("a")}
<card padding={4} gap={3}>
  <tabs variant="segmented" value={tab} onChange={setTab}>
    <tab id="a" label="方案 A">
      <codeblock language="cpp" filename="kernel.cu" copy highlight>
// 缩进与 < > 符号原样保留
float acc = 0.0f;
for (int k = 0; k < K; ++k) {
    acc += A[k] * B[k];
}
      </codeblock>
    </tab>
    <tab id="b" label="方案 B"><text size="sm">对比说明</text></tab>
  </tabs>
</card>
```

### 原型 D：统一泳道图 / 多轨流水线 / 时序生命线（零手算坐标）
只需用 `<board>` + `<lane>` + `<node>` + `<edge>`，按 `layout` 和 `direction` 切换全部 4 种形态：
1. **横向/纵向流程泳道**（`direction="right"` 横向分带，`direction="down"` 纵向 BPMN 分栏）：
```dil
<board direction="right" fit>
  <lane id="host" title="CPU / Host" subtitle="调度与编解码">
    <node id="prep" title="Tokenize"><caption tone="muted">切分 · 组批</caption></node>
    <node id="post" title="Detokenize"><caption tone="muted">流式输出</caption></node>
  </lane>
  <lane id="gpu" title="GPU / Compute" subtitle="Tensor Core" tone="brand">
    <node id="prefill" title="Prefill 预填充" tone="brand" accent><caption tone="muted">并行算 KV Cache</caption></node>
    <node id="decode" title="Decode 自回归" tone="success" accent><caption tone="muted">逐 Token 生成</caption></node>
  </lane>
  <edge from="prep" to="prefill"/>
  <edge from="prefill" to="decode"/>
  <edge from="decode" to="post"/>
</board>
```
2. **时间轴 / 硬件流水线多轨泳道**（`layout="timeline"`，同轨重叠区间自动叠行）：
```dil
<board layout="timeline" ticks={["t0","t1","t2","t3","t4","t5"]}
  regions={[{start:2, end:4, label:"计算与通信并行掩盖区间", tone:"warn"}]} fit>
  <lane id="compute" title="Compute 轨" tone="brand">
    <node id="f1" start={0} end={1.4} title="Forward L1"/>
    <node id="f2" start={1.5} end={3} title="Forward L2"/>
    <node id="b2" start={3.1} end={4.9} title="Backward L2"/>
  </lane>
  <lane id="h2d" title="H2D 搬运轨" tone="success">
    <node id="w2" start={0.2} end={1.3} title="预取权重 L2"/>
    <node id="w3" start={1.7} end={2.9} title="预取权重 L3"/>
  </lane>
  <lane id="comm" title="NCCL 通信轨" tone="warn">
    <node id="ar" start={2} end={4} title="AllReduce 梯度同步"/>
  </lane>
</board>
```
3. **时序生命线**（`layout="sequence"`，`<lane>` 定义参与者，`<edge>` 按时间顺序画消息与虚线响应）：
```dil
<board layout="sequence" fit>
  <lane id="client" title="Client"/>
  <lane id="gw" title="API Gateway" tone="brand"/>
  <lane id="gpu" title="GPU Worker" tone="success"/>
  <edge from="client" to="gw" label="1. POST /chat/completions"/>
  <edge from="gw" to="gpu" label="2. 路由至空闲 NVL72 实例"/>
  <edge from="gpu" to="gw" dash="dashed" label="3. SSE Token 流（Prefill + Decode）"/>
  <edge from="gw" to="client" dash="dashed" label="4. 增量推送前端渲染"/>
</board>
```
4. **异形有机骨架（SVG 画纯线条骨架 + 固定坐标 `<node>` 填 DIL 内容）**：在 `<board fit>` 内放无文字 `<svg viewBox="...">` 作为底图，再配带 `x`/`y` 的 `<node>`。
- **自动树/流程拓扑（无需手算坐标）**：`<board direction="down" curve="bezier" fit>` + `<node id="..." title="...">普通 DIL 组件</node>` + `<edge from="..." to="..." label="..." arrow="end"/>`
- **多段比例条**：`<progress size="lg" max={32} label="FP32" valueLabel="32 bits" segments={[{value:1,tone:"error"},{value:8,label:"8",tone:"brand"},{value:23,label:"23",tone:"success"}]}/>`（仅用于「整体切分占比」如位宽、预算构成；若对比跨数量级的独立演进值如 `4 → 576`，改用 `<chart type="bar">`）
- **编号阶段时间线（默认无外框 + 细竖轨，绝不做成简陋圆点列表）**：
  - **富内容阶段（推荐）**：每个 `<item>` 是一个完整内容区，可同时承载标题、年份、徽章、多段说明、行内公式以及嵌套 DIL 组件（`<statRow>`/`<progress>`/`<callout>`/`<codeblock>`）：
    ```dil
    <timeline>
      <item time="2017 · Volta / V100" title="矩阵乘法成为专用硬件指令" badge="Tensor Core" badgeTone="brand">
        首次引入 <bold>Tensor Core</bold>，单条指令执行 \(4\times 4\) 混合精度矩阵乘加，吞吐相对 FP32 提升 12 倍。
        <statRow items={[{label:"FP16 算力", value:"125", unit:"TFLOPS", tone:"brand"},{label:"显存带宽", value:"900", unit:"GB/s"}]}/>
      </item>
      <item time="2026 · Rubin" title="数据中心成为一个计算单元" badge="新一代架构" badgeTone="success">
        HBM4、第六代 NVLink 与第三代 Transformer Engine，面向持续推理的系统级协同设计。
      </item>
    </timeline>
    ```
  - **紧凑数组写法（仅适合 8+ 阶段短条目）**：`<timeline items={[{time:"2026 · Rubin", title:"系统级协同", badge:"新一代", badgeTone:"success", body:"..."}]}/>`（默认已开启编号 `1, 2, 3…` 与细竖轨，时间置顶，无需再包 `<card>`）
- **结构化清单（替代普通列表的唯一场景）**：`<kv layout="row" divided items={[{label:"计算层", description:"Tensor Core", icon:"cpu"}]}/>` 或 `<list variant="checklist"><item checked tone="success">核查项</item></list>`

### 内置 24×24 线条图标名（39 个）
`cpu`, `chip`, `memory`, `network`, `server`, `layers`, `zap`, `check`, `check-circle`, `check-square`, `x`, `info`, `alert`, `warning`, `search`, `sparkle`, `code`, `terminal`, `database`, `globe`, `link`, `external`, `copy`, `refresh`, `arrow-down`, `arrow-right`, `arrow-up`, `chevron-left`, `chevron-right`, `sliders`, `chart`, `clock`, `book`, `star`, `file`, `box`, `grid`, `shield`, `settings`
