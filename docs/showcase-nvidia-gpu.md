# NVIDIA GPU 进化史：从图形处理器到 AI 超级计算机

2006—2026 · GPU Architecture · CUDA · AI Infrastructure

这篇回答同时作为一次智能 UI 的综合展示。我会把图文布局、时间线、数据图表、数学公式、交互式计算器、架构示意图、可切换内容、折叠说明、代码等能力融入技术讲解。

复现说明：本文是基于上文公开可见内容，使用 HTML、CSS、SVG、MathML 和 JavaScript 独立制作的参考实现，而非原始内部标记或 token 流。历史回答中的规格数据按原文保留，未在本文件中重新验证；动态检索的产品照片改为离线示意图，来源链接采用官方技术入口。文件可离线运行。

## 01 / 全局概览

```dil
<grid columns={2} gap={3}>
  <card padding={4}><stat label="架构演进跨度" value="20" unit="年" help="Tesla → Rubin" size="lg"/></card>
  <card padding={4}><stat label="旗舰 GPU 晶体管数量" value="3360" unit="亿" help="Rubin GPU" size="lg"/></card>
  <card padding={4}><stat label="单 GPU 显存带宽" value="22" unit="TB/s" help="Rubin · HBM4" size="lg"/></card>
  <card padding={4}><stat label="单 GPU NVLink 带宽" value="3.6" unit="TB/s" help="第六代 NVLink · 双向合计" size="lg"/></card>
</grid>
```

> ## TL;DR
>
> NVIDIA 的 GPU 进化史，本质上是一部**计算瓶颈不断迁移的历史**。
>
> 最早解决通用并行计算的问题，随后解决功耗、显存带宽、矩阵乘法、低精度计算、多卡通信，最后演变为整个数据中心的软硬件协同设计。

```dil
<card title="不同阶段的核心优化对象" padding={4} gap={2}>
  <progress value={22} max={100} label="2006—2014 通用并行计算 · 可编程性、线程调度、能效" showValue/>
  <progress value={43} max={100} label="2016—2018 深度学习计算 · HBM、Tensor Core、NVLink" tone="brand" showValue/>
  <progress value={63} max={100} label="2020—2022 大模型训练 · 混合精度、Transformer Engine" tone="success" showValue/>
  <progress value={83} max={100} label="2024—2025 大规模生成式 AI · FP4、Chiplet、机架级互联" tone="warn" showValue/>
  <progress value={100} max={100} label="2026 持续推理与 Agentic AI · HBM4、长上下文、系统级能效" tone="info" showValue/>
  <caption tone="muted">条形长度仅表示演进阶段，不代表性能数值。</caption>
</card>
```

## 02 / GPU 架构演进时间线

```dil
<card title="GPU 架构演进时间线" padding={4} gap={2}>
  <timeline numbered connector items={[
    {title:"2006 · Tesla", time:"GPU 从图形处理走向通用计算", body:"统一着色器架构，随后推出 CUDA，使开发者能够使用通用编程模型调用 GPU 的并行计算资源。"},
    {title:"2010 · Fermi", time:"GPU 成为科学计算加速器", body:"引入更完善的 Cache 层次、ECC、双精度计算等能力，满足 HPC 对精度、可靠性和可编程性的要求。"},
    {title:"2012 · Kepler", time:"解决并行计算的效率问题", body:"更关注每瓦性能，通过 Hyper-Q 和 Dynamic Parallelism 等技术改善任务并发与调度。"},
    {title:"2014 · Maxwell", time:"进一步优化 SM 能效", body:"重构 SM 内部资源分配、指令调度和时钟门控机制，而不只是增加 CUDA Core。"},
    {title:"2016 · Pascal / P100", time:"突破显存与多卡通信瓶颈", body:"引入 HBM2、NVLink 和高速 FP16 运算，面向快速增长的深度学习需求。"},
    {title:"2017 · Volta / V100", time:"矩阵乘法成为专用硬件指令", body:"首次引入 Tensor Core，GPU 不再仅依靠通用 CUDA Core 执行神经网络的矩阵运算。"},
    {title:"2018 · Turing / T4", time:"AI 推理与实时光线追踪", body:"引入 RT Core，并进一步增强低精度 Tensor Core 运算能力。"},
    {title:"2020 · Ampere / A100", time:"大规模模型训练与云计算", body:"引入 TF32、BF16、2:4 结构化稀疏、MIG，以及更加成熟的异步数据搬运机制。"},
    {title:"2022 · Hopper / H100", time:"针对 Transformer 深度优化", body:"引入 FP8 Transformer Engine、TMA、异步矩阵乘法和 Thread Block Cluster。"},
    {title:"2022 · Ada Lovelace / L4、L40", time:"推理、图形渲染与视频处理分支", body:"与 Hopper 并行发展，更关注能效、实时渲染和低成本推理。"},
    {title:"2024 · Blackwell / B200", time:"突破单颗 Die 的规模限制", body:"双 Die GPU、FP4 Tensor Core、第五代 NVLink，进一步转向机架级计算。"},
    {title:"2025 · Blackwell Ultra / B300", time:"面向推理时计算扩展", body:"增加显存容量及低精度计算能力，以满足推理模型、更长上下文和更高并发。"},
    {title:"2026 · Rubin", time:"数据中心成为一个计算单元", body:"HBM4、第六代 NVLink、第三代 Transformer Engine，以及面向持续推理的系统级协同设计。"}
  ]}/>
  <pill size="sm" tone="brand">新一代架构</pill>
</card>
```

## 03 / 代表性 GPU 实物图鉴

```dil
<box gap={3}>
  <carousel label="GPU 产品画廊" items={[
    {title:"Tesla P100", body:"HBM2 与 NVLink", caption:"2016 · Pascal", tone:"muted"},
    {title:"Tesla V100", body:"第一代 Tensor Core", caption:"2017 · Volta", tone:"brand"},
    {title:"A100", body:"混合精度训练", caption:"2020 · Ampere", tone:"success"},
    {title:"H100", body:"Transformer Engine", caption:"2022 · Hopper", tone:"info"},
    {title:"B200", body:"双 Die 与 FP4", caption:"2024 · Blackwell", tone:"warn"},
    {title:"Rubin", body:"持续推理与 HBM4", caption:"2026 · Rubin", tone:"brand"}
  ]}/>
  <caption tone="muted">可以横向滑动浏览不同代际的 GPU。图中封装为本文件重新绘制的示意图，不代表实物照片。</caption>
</box>
```

## 04 / 用数据观察架构演进

```dil
<card title="晶体管数量变化" padding={4} gap={2}>
  <chart type="bar" height={180} legend categories={["P100","V100","A100","H100","B200","Rubin"]}
    series={[{name:"晶体管（亿）", data:[153,211,542,800,2080,3360], tone:"brand"}]}/>
</card>
```

```dil
<card title="显存带宽变化" padding={4} gap={2}>
  <chart type="line" height={180} area symbols legend categories={["P100","V100","A100","H100","H200","B200","B300","Rubin"]}
    series={[{name:"显存带宽（TB/s）", data:[0.72,0.9,2.039,3.35,4.8,8,8,22], tone:"info"}]}/>
</card>
```

```dil
<statRow items={[
  {label:"P100 → Rubin 晶体管增长", value:"22.0", unit:"×", tone:"success"},
  {label:"P100 → Rubin 显存带宽增长", value:"30.6", unit:"×", tone:"success"}
]} columns={2}/>
```

采用代表性高性能配置及架构公布的最高规格，并非所有 SKU 均能达到对应指标。数值沿用上一条回答。

```dil
<card title="GPU 详细规格对照表" padding={4} gap={2}>
  <table striped compact size="13px" cellPadding={{top:'10px',right:8,bottom:'10px',left:8}} nowrap
    columns={["GPU","显存类型",{label:"显存容量",align:"num"},{label:"带宽",align:"num"},{label:"NVLink",align:"num"}]}
    rows={[
      ["P100","HBM2","16 GB","0.72 TB/s","160 GB/s"],
      ["V100","HBM2","32 GB","0.9 TB/s","300 GB/s"],
      ["A100","HBM2e","80 GB","2.039 TB/s","600 GB/s"],
      ["H100","HBM3","80 GB","3.35 TB/s","900 GB/s"],
      ["H200","HBM3e","141 GB","4.8 TB/s","900 GB/s"],
      ["B200","HBM3e","180 GB","8 TB/s","1.8 TB/s"],
      ["B300","HBM3e","288 GB","8 TB/s","1.8 TB/s"],
      ["Rubin","HBM4","最高 288 GB","22 TB/s","3.6 TB/s"]
    ]}/>
</card>
```

NVLink 为单 GPU 双向聚合带宽。B200 采用 HGX 产品规格，Rubin 采用架构最高规格。

## 05 / 关键架构跃迁背后的设计动机

下面不再简单罗列硬件参数，而是从 workload 出发，分析为什么 NVIDIA 必须进行这些架构升级。

### 第一次跃迁：Pascal → Volta

```dil
<card title="从通用浮点运算到专用矩阵运算" padding={4} gap={2}>
  <svg viewBox="0 0 320 120" width={320} height={120} ariaLabel="V100 单 Die 示意图">
    <rect x={10} y={12} width={300} height={96} rx={12} tone="info"/>
    <rect x={40} y={34} width={120} height={52} rx={6} tone="brand" fill/>
    <rect x={172} y={34} width={36} height={52} rx={4} tone="success" fill/>
    <rect x={216} y={34} width={36} height={52} rx={4} tone="success" fill/>
    <svg-text x={100} y={64} text="V100" tone="neutral" size="md" anchor="middle"/>
    <svg-text x={216} y={100} text="HBM2" tone="muted" size="xs" anchor="middle"/>
  </svg>
  <caption tone="muted">V100 单 Die GPU · 示意图。</caption>
</card>
```

Pascal 已经支持高速 FP16，但深度学习中大量计算实际上都是矩阵乘加。如果仍然通过通用指令实现，就会产生大量指令调度、寄存器访问和数据搬运开销。

神经网络的核心运算可以抽象为：

\[D = AB + C\]

传统 CUDA Core 主要执行标量 FMA，而 Tensor Core 将矩阵块的乘加作为专用硬件操作。

```dil
<card title="Tensor Core 矩阵乘加示意" padding={4} gap={2}>
  <svg viewBox="0 0 320 120" width={320} height={120} ariaLabel="矩阵乘加示意">
    <rect x={10} y={12} width={300} height={96} rx={12} tone="info"/>
    <rect x={26} y={34} width={70} height={52} rx={6} tone="brand" fill/>
    <rect x={125} y={34} width={70} height={52} rx={6} tone="success" fill/>
    <circle cx={250} cy={60} r={26} tone="warn"/>
    <line x1={96} y1={60} x2={125} y2={60} tone="muted" strokeWidth={2} dash="dashed"/>
    <line x1={195} y1={60} x2={224} y2={60} tone="muted" strokeWidth={2} dash="dashed"/>
    <svg-text x={61} y={64} text="A" tone="neutral" size="md" anchor="middle"/>
    <svg-text x={160} y={64} text="B" tone="neutral" size="md" anchor="middle"/>
    <svg-text x={250} y={64} text="D" tone="neutral" size="md" anchor="middle"/>
  </svg>
  <caption tone="muted">简化的矩阵计算示意图，不代表具体物理电路布局。</caption>
  <text>这就是 Volta 的根本设计动机：发现通用计算中的高频计算模式，并将其硬件专用化。</text>
</card>
```

### 第二次跃迁：Volta → Ampere

V100 已经拥有 Tensor Core，但混合精度训练仍然需要软件解决数值范围、精度损失和训练稳定性问题。

Ampere 引入 TF32 和 BF16，实际上是在解决 AI 算法的数值特性与硬件计算效率之间的矛盾。

```dil
<card title="浮点格式的位宽对比" padding={4} gap={2}>
  <row gap={2}>
    <pill size="sm" tone="error">符号位</pill>
    <pill size="sm" tone="info">指数位</pill>
    <pill size="sm" tone="success">尾数位</pill>
  </row>
  <table striped compact size="13px" cellPadding={{top:'10px',right:8,bottom:'10px',left:8}} nowrap
    columns={["浮点格式","符号位","指数位","尾数位","合计"]}
    rows={[
      ["FP32","1","8","23","32 bits"],
      ["TF32","1","8","10","19 bits"],
      ["FP16","1","5","10","16 bits"],
      ["BF16","1","8","7","16 bits"],
      ["FP8 E4M3","1","4","3","8 bits"],
      ["FP8 E5M2","1","5","2","8 bits"],
      ["FP4 E2M1","1","2","1","4 bits"]
    ]}/>
  <caption tone="muted">TF32 是 Tensor Core 的计算格式，通常仍以 FP32 存储。FP4 实际量化方案还需要额外的缩放因子。</caption>
</card>
```

```dil
{@body const [floatFmt, setFloatFmt] = DIL.useState("BF16")}
{@body const floatBits = {"FP32":[8,23],"TF32":[8,10],"FP16":[5,10],"BF16":[8,7]}}
{@body const floatExp = floatBits[floatFmt][0]}
{@body const floatMant = floatBits[floatFmt][1]}
{@body const floatSig = floatMant + 1}
{@body const floatDesc = {"FP32":"动态范围大、有效精度高，但计算和存储成本较大。","TF32":"保持 FP32 的指数位宽，降低乘法输入的有效精度，便于加速原有 FP32 矩阵计算。","FP16":"计算成本较低，但指数范围较小，训练时可能需要 Loss Scaling。","BF16":"保留 FP32 的指数位宽，牺牲尾数精度，以改善低精度训练的数值稳定性。"}[floatFmt]}
{@body const floatFormula = "x = (−1)^s · 2^(E−" + (2**(floatExp-1)-1) + ") · (1 + M/2^" + floatMant + ")"}
<card title="交互式浮点格式分析" padding={4} gap={3}>
  <segmented options={["FP32","FP16","BF16","TF32"]} value={floatFmt} onChange={setFloatFmt}/>
  <statRow items={[
    {label:"指数位", value:floatExp, tone:"info"},
    {label:"尾数位", value:floatMant, tone:"brand"},
    {label:"有效二进制精度", value:floatSig, tone:"success"}
  ]} columns={3}/>
  <divider variant="rule"/>
  <math value={floatFormula} display/>
  <text>{floatDesc}</text>
  <caption tone="muted">公式适用于正规有限浮点数，不包括非正规数及特殊值。</caption>
</card>
```

### 第三次跃迁：Ampere → Hopper

到了 Transformer 时代，矩阵计算单元越来越快，但计算资源并不能始终被充分利用。

Hopper 的关键设计思想是让数据搬运和计算解耦，通过 TMA 和异步矩阵乘法实现流水化执行。

```dil
<card title="计算与数据搬运的流水线对比" padding={4} gap={2}>
  <row gap={2}>
    <pill size="sm" tone="info">数据搬运</pill>
    <pill size="sm" tone="success">矩阵计算</pill>
  </row>
  <svg viewBox="0 0 320 110" width={320} height={110} ariaLabel="计算与搬运流水线">
    <rect x={10} y={10} width={300} height={90} rx={12} tone="info"/>
    <rect x={24} y={30} width={60} height={18} rx={3} tone="brand" fill/>
    <rect x={88} y={30} width={60} height={18} rx={3} tone="success" fill/>
    <rect x={152} y={30} width={60} height={18} rx={3} tone="brand" fill/>
    <rect x={216} y={30} width={60} height={18} rx={3} tone="success" fill/>
    <rect x={24} y={58} width={126} height={18} rx={3} tone="brand" fill/>
    <rect x={154} y={58} width={122} height={18} rx={3} tone="success" fill/>
    <svg-text x={54} y={26} text="数据搬运" tone="brand" size="xs"/>
    <svg-text x={118} y={26} text="矩阵计算" tone="success" size="xs"/>
  </svg>
  <caption tone="muted">理想化流水线模型。Ampere 已支持异步拷贝，Hopper 进一步增强异步执行与硬件数据搬运能力。</caption>
</card>
```

设每个 Tile 的数据搬运时间为 \(T_m\)，计算时间为 \(T_c\)，处理 N 个 Tile。

完全串行：

\[T_\mathrm{serial\} = N(T_m + T_c)\]

理想流水线：

\[T_\mathrm{pipeline\} = T_m + T_c + (N-1)\max(T_m, T_c)\]

当两个阶段耗时接近且 N 足够大时，流水化的理论加速比趋近于 2。

这也是为什么 Hopper 上的高性能 Kernel 经常采用 Warp Specialization、Producer-Consumer 和多级 Pipeline 等设计。

### 第四次跃迁：Hopper → Blackwell → Rubin

```dil
<grid columns={2} gap={3}>
  <card padding={4}>
    <svg viewBox="0 0 200 120" width={200} height={120} ariaLabel="Hopper 单 Die 示意图">
      <rect x={10} y={12} width={180} height={96} rx={12} tone="info"/>
      <rect x={56} y={30} width={88} height={60} rx={5} tone="brand" fill/>
      <rect x={24} y={40} width={22} height={14} rx={2} tone="success" fill/>
      <rect x={154} y={40} width={22} height={14} rx={2} tone="success" fill/>
      <svg-text x={100} y={64} text="H100" tone="neutral" size="sm" anchor="middle"/>
    </svg>
    <text weight="bold">Hopper</text>
    <caption tone="muted">单 Die GPU · 示意图</caption>
  </card>
  <card padding={4}>
    <svg viewBox="0 0 200 120" width={200} height={120} ariaLabel="Blackwell 双 Die 示意图">
      <rect x={10} y={12} width={180} height={96} rx={12} tone="info"/>
      <rect x={36} y={30} width={52} height={60} rx={5} tone="success" fill/>
      <rect x={112} y={30} width={52} height={60} rx={5} tone="success" fill/>
      <line x1={88} y1={60} x2={112} y2={60} tone="warn" strokeWidth={3}/>
      <svg-text x={100} y={100} text="NV-HBI" tone="warn" size="xs" anchor="middle"/>
    </svg>
    <text weight="bold">Blackwell</text>
    <caption tone="muted">双 Die GPU · 示意图</caption>
  </card>
</grid>
```

单颗 Die 的面积受到光刻曝光尺寸、制造良率、功耗密度等因素约束。因此，Blackwell 采用双 Die 架构，并通过高速 Die-to-Die 互联将两颗计算芯片组织成逻辑上的单 GPU。

```dil
<card title="Blackwell 双 Die 封装" padding={4} gap={2}>
  <svg viewBox="0 0 320 130" width={320} height={130} ariaLabel="Blackwell 双 Die 封装示意">
    <rect x={10} y={12} width={300} height={106} rx={12} tone="info"/>
    <rect x={42} y={34} width={100} height={62} rx={6} tone="success" fill/>
    <rect x={178} y={34} width={100} height={62} rx={6} tone="success" fill/>
    <rect x={144} y={56} width={32} height={18} rx={3} tone="warn" fill/>
    <svg-text x={160} y={68} text="NV-HBI" tone="neutral" size="xs" anchor="middle"/>
    <svg-text x={160} y={112} text="10 TB/s" tone="warn" size="xs" anchor="middle"/>
  </svg>
  <caption tone="muted">Blackwell 双 Die 封装逻辑示意图，非实际物理布局。</caption>
</card>
```

而 Rubin 的设计重心进一步转向了系统整体：

```dil
<card title="系统层的四个层次" padding={4} gap={2}>
  <kv items={[
    {label:"计算层", value:"Tensor Core、Transformer Engine"},
    {label:"存储层", value:"HBM4、KV Cache、长上下文"},
    {label:"通信层", value:"NVLink 6、NVSwitch、Scale-up / Scale-out"},
    {label:"系统层", value:"Vera CPU、网络、供电、液冷与调度"}
  ]}/>
</card>
```

优化对象已经不再是一张 GPU 卡，而是整个 AI Workload 的端到端执行过程。

## 06 / 交互式 Roofline 性能分析

GPU 的理论计算性能并不等于 Kernel 的实际性能。Roofline Model 可以帮助我们理解硬件瓶颈：

\[I = \frac{\mathrm{FLOPs\}}{\mathrm{Bytes\}\]

\[P_\mathrm{attainable\} = \min(P_\mathrm{peak\}, B_\mathrm{mem\} I)\]

改变下面的 GPU 类型和算术强度，可以直接观察计算瓶颈如何变化。

```dil
{@body const [roofGpu, setRoofGpu] = DIL.useState("H100")}
{@body const [roofIntensity, setRoofIntensity] = DIL.useState(64)}
{@body const roofPeak = roofGpu === "V100" ? 125 : roofGpu === "A100" ? 312 : 989.4}
{@body const roofBw = roofGpu === "V100" ? 0.9 : roofGpu === "A100" ? 2.039 : 3.35}
{@body const roofRidge = roofPeak / roofBw}
{@body const roofPerf = Math.min(roofPeak, roofBw * roofIntensity)}
{@body const roofBound = roofIntensity < roofRidge ? "Memory-bound" : "Compute-bound"}
{@body const roofAdvice = roofIntensity < roofRidge ? "当前受显存带宽限制。即使继续增加 Tensor Core 算力，也不能直接突破这一性能上限。" : "当前已进入计算受限区域。进一步提升数据复用率不会提高该简化模型下的性能上限。"}
<card title="Roofline Simulator" padding={4} gap={3}>
  <segmented options={["V100","A100","H100"]} value={roofGpu} onChange={setRoofGpu}/>
  <slider min={1} max={400} value={roofIntensity} onChange={setRoofIntensity} label="Arithmetic Intensity" unit=" FLOP/Byte" marks/>
  <statRow items={[
    {label:"理论可达算力", value:roofPerf.toFixed(1), unit:" TFLOPS", tone:"brand"},
    {label:"峰值算力利用上限", value:(roofPerf / roofPeak * 100).toFixed(1), unit:"%", tone:"success"},
    {label:"Roofline 转折点", value:roofRidge.toFixed(1), unit:" FLOP/Byte", tone:"info"},
    {label:"当前性能瓶颈", value:roofBound, tone:"warn"}
  ]} columns={2}/>
  <chart type="line" height={170} legend categories={[1,8,32,64,128,256,400]}
    series={[
      {name:"带宽屋顶", data:[1,8,32,64,128,256,400].map(x => Math.min(roofPeak, roofBw * x)), tone:"info"},
      {name:"算力天花板", data:[1,8,32,64,128,256,400].map(() => roofPeak), tone:"success"}
    ]}/>
  <chart type="scatter" height={140} series={[{name:"当前工作点", data:[roofPerf], tone:"warn"}]}/>
  <divider variant="rule"/>
  <text>{roofAdvice}</text>
  <button label="↻ 重置参数" variant="secondary" onClick={() => { setRoofGpu("H100"); setRoofIntensity(64); }}/>
  <popover label="模型假设" title="口径说明" body="采用不计结构化稀疏的 FP16 Tensor Core 峰值算力；仅考虑 HBM 带宽与计算吞吐，不考虑 Cache、通信及指令调度开销。" tone="info"/>
</card>
```

算力和带宽使用上一条回答中选取的代表性 SXM GPU 规格。

这里可以发现一个非常有意思的现象：GPU 的算力增长速度可能快于带宽增长速度。这意味着越新的 GPU，往往越需要精心设计的数据复用策略才能充分发挥其算力。

## 07 / 交互式大模型显存计算器

这部分从 LLM 推理系统的角度解释为什么新一代 GPU 越来越强调 HBM 容量。

模型权重占用：

\[M_\mathrm{weight\} = \frac{N_\mathrm{param\} \cdot b}{8}\]

标准 GQA 的 KV Cache 占用：

\[M_\mathrm{KV\} = 2BLS h_\mathrm{kv\} d_h s\]

其中 B 是 Batch Size，L 是模型层数，S 是序列长度，s 是每个 KV 元素的字节数。

```dil
{@body const [memParams, setMemParams] = DIL.useState(70)}
{@body const [memPrecision, setMemPrecision] = DIL.useState("FP8")}
{@body const [memBatch, setMemBatch] = DIL.useState(4)}
{@body const [memCtx, setMemCtx] = DIL.useState(32768)}
{@body const [memKV, setMemKV] = DIL.useState(true)}
{@body const [memGpu, setMemGpu] = DIL.useState("H100 · 80 GB")}
{@body const memBits = memPrecision === "FP4" ? 4 : memPrecision === "FP8" ? 8 : 16}
{@body const memCap = memGpu === "A100 · 80 GB" ? 80 : memGpu === "H100 · 80 GB" ? 80 : memGpu === "H200 · 141 GB" ? 141 : memGpu === "B200 · 180 GB" ? 180 : memGpu === "B300 · 288 GB" ? 288 : 288}
{@body const memWeight = memParams * memBits / 8}
{@body const memKv = memKV ? 2 * memBatch * 80 * memCtx * 8 * 128 * 2 / 1e9 : 0}
{@body const memTotal = memWeight + memKv}
{@body const memRatio = memTotal / memCap * 100}
{@body const memOver = memTotal > memCap}
{@body const memStatus = memOver ? "⚠ 超出单卡容量 " + (memTotal - memCap).toFixed(1) + " GB" : "✓ 理论剩余 " + (memCap - memTotal).toFixed(1) + " GB"}
<card title="LLM Memory Estimator" padding={4} gap={3}>
  <input label="模型参数量（十亿）" value={memParams} onChange={setMemParams} placeholder="70"/>
  <radio options={["BF16","FP8","FP4"]} value={memPrecision} onChange={setMemPrecision}/>
  <slider min={1} max={32} value={memBatch} onChange={setMemBatch} label="Batch Size" marks/>
  <select options={[4096,8192,32768,65536,131072]} value={memCtx} onChange={setMemCtx} label="Context Length"/>
  <checkbox checked={memKV} onChange={setMemKV} label="计入 BF16 KV Cache"/>
  <select options={["A100 · 80 GB","H100 · 80 GB","H200 · 141 GB","B200 · 180 GB","B300 · 288 GB","Rubin · 288 GB"]} value={memGpu} onChange={setMemGpu} label="目标 GPU"/>
  <divider variant="rule"/>
  <box css="position:relative;display:inline-block;align-self:center">
    <chart type="donut" height={160} legend series={[{name:"模型权重", data:[memWeight], tone:"info"},{name:"KV Cache", data:[Math.max(memKv,0.001)], tone:"success"}]}/>
    <box css="position:absolute;left:0;right:0;top:42%;text-align:center;font-weight:600">{memTotal.toFixed(1)} GB</box>
  </box>
  <kv items={[
    {label:"模型权重", value:memWeight.toFixed(1) + " GB"},
    {label:"KV Cache", value:memKv.toFixed(1) + " GB"},
    {label:"目标卡容量", value:memCap + " GB"}
  ]}/>
  <progress value={memRatio} max={100} label="单卡显存需求 / 容量" tone={memOver ? "error" : "success"} showValue/>
  <text tone={memOver ? "error" : "success"}>{memStatus}</text>
  <caption tone="muted">假设 80 层、8 个 KV Head、Head Dimension 为 128。忽略量化元数据、激活、Workspace、显存碎片及其他运行时开销，仅用于理论估算。</caption>
</card>
```

随着权重从 BF16 压缩至 FP8、FP4，KV Cache 在长上下文推理中的占比可能越来越大。这也解释了为什么 H200、B300 等升级版本即使没有更换核心架构，增加显存容量依然非常有价值。

## 08 / 从 CUDA 编程角度看硬件演进

```dil
{@body const [kernelTab, setKernelTab] = DIL.useState("cuda")}
<card title="CUDA 编程模型演进" padding={4} gap={3}>
  <tabs value={kernelTab} onChange={setKernelTab}>
    <tab id="cuda" label="CUDA Core">
      <codeblock language="cpp" copy highlight>
float acc = 0.0f;
for (int k = 0; k != K; ++k)
    acc = fmaf(A[row*K+k], B[k*N+col], acc);
      </codeblock>
      <caption tone="muted">使用 CUDA Core 逐个执行标量浮点乘加。</caption>
    </tab>
    <tab id="volta" label="Volta">
      <codeblock language="cpp" copy highlight>
wmma::load_matrix_sync(a_frag, A, lda);
wmma::load_matrix_sync(b_frag, B, ldb);
wmma::mma_sync(c_frag, a_frag, b_frag, c_frag);
wmma::store_matrix_sync(C, c_frag, ldc, wmma::mem_row_major);
      </codeblock>
      <caption tone="muted">Volta 引入 Tensor Core，WMMA 提供 Warp 级矩阵乘加接口。</caption>
    </tab>
    <tab id="hopper" label="Hopper">
      <codeblock language="cpp" copy highlight>
producer:
    tma_load_async(tile, shared_mem, barrier);
consumer:
    wait(barrier);
    wgmma_async(acc, shared_mem);
    commit_group();
    wait_group();
      </codeblock>
      <caption tone="muted">Hopper 通过专门的数据搬运机制和 Warp Group 级异步矩阵计算组织流水线。</caption>
    </tab>
  </tabs>
  <caption tone="muted">用于表达编程模型变化的代码片段，并非完整可编译 Kernel。</caption>
</card>
```

此外，也可以展示普通的带语法高亮的代码块：

```dil
<codeblock language="cpp" highlight>
#include "mma.h"
using namespace nvcuda;
// matrix_a 16x16x16 half row_major
// matrix_b 16x16x16 half col_major
// accumulator 16x16x16 float
wmma::fragment a;
wmma::fragment b;
wmma::fragment c;
wmma::fill_fragment(c, 0.0f);
</codeblock>
```

## 09 / GPU 未来演进的技术路线

```dil
<card title="从 Workload 到系统协同" padding={4} gap={3}>
  <card padding={3} title="AI Workload 变化">
    <caption tone="muted">模型规模、推理长度、并发数量增长</caption>
  </card>
  <text align="center" tone="muted">↓</text>
  <grid columns={3} gap={2}>
    <card padding={3}><text weight="bold">计算瓶颈</text><caption tone="muted">FLOPS</caption></card>
    <card padding={3}><text weight="bold">存储瓶颈</text><caption tone="muted">Bandwidth</caption></card>
    <card padding={3}><text weight="bold">通信瓶颈</text><caption tone="muted">Latency</caption></card>
  </grid>
  <text align="center" tone="muted">↓</text>
  <grid columns={3} gap={2}>
    <card padding={3}><text weight="bold">低精度计算</text><caption tone="muted">FP8 / FP4</caption></card>
    <card padding={3}><text weight="bold">存储扩展</text><caption tone="muted">HBM4 / Cache</caption></card>
    <card padding={3}><text weight="bold">高速互联</text><caption tone="muted">NVLink / NIC</caption></card>
  </grid>
  <text align="center" tone="muted">↓</text>
  <card padding={3} title="Hardware-Software Co-design">
    <caption tone="muted">算法、算子、编译器、芯片、系统共同优化</caption>
  </card>
</card>
```

## 10 / 官方技术资料

```dil
<card title="官方技术资料" padding={4} gap={2}>
  <list>
    <item><link href="https://developer.nvidia.com/blog/?s=Inside%20Pascal">Inside Pascal ↗</link><caption tone="muted">HBM2、NVLink、混合精度计算</caption></item>
    <item><link href="https://developer.nvidia.com/blog/?s=NVIDIA%20Ampere%20Architecture%20In-Depth">NVIDIA Ampere Architecture In-Depth ↗</link><caption tone="muted">TF32、BF16、MIG、Sparse Tensor Core</caption></item>
    <item><link href="https://developer.nvidia.com/blog/?s=NVIDIA%20Hopper%20Architecture%20In-Depth">NVIDIA Hopper Architecture In-Depth ↗</link><caption tone="muted">FP8、TMA、异步执行、Thread Block Cluster</caption></item>
    <item><link href="https://developer.nvidia.com/blog/?s=Inside%20NVIDIA%20Blackwell%20Ultra">Inside NVIDIA Blackwell Ultra ↗</link><caption tone="muted">双 Die、NVFP4、机架级扩展</caption></item>
    <item><link href="https://developer.nvidia.com/blog/?s=Inside%20NVIDIA%20Rubin%20GPU%20Architecture">Inside NVIDIA Rubin GPU Architecture ↗</link><caption tone="muted">HBM4、Agentic AI、持续推理</caption></item>
  </list>
</card>
```

官方链接使用 NVIDIA Developer 的技术博客检索入口，可联网后查找对应资料。

## 本次智能 UI 能力展示汇总

从用户可见的能力来看，智能 UI 不仅仅支持 Markdown 排版，还可以构建具有一定交互能力的技术讲义。

```dil
<card title="本次已展示的内容" padding={4} gap={3}>
  <progress value={14} max={14} label="14/14" tone="success" showValue/>
  <list>
    <item>富文本与层级排版 ✓</item>
    <item>指标卡片与多列布局 ✓</item>
    <item>图片与横向轮播 ✓</item>
    <item>时间线 ✓</item>
    <item>结构化数据表格 ✓</item>
    <item>柱状图、折线图、环形图 ✓</item>
    <item>自定义矢量示意图 ✓</item>
    <item>数学公式及动态公式 ✓</item>
    <item>选项卡与下拉选择 ✓</item>
    <item>滑动条与数值输入 ✓</item>
    <item>单选框与复选框 ✓</item>
    <item>动态计算与状态联动 ✓</item>
    <item>代码展示与复制按钮 ✓</item>
    <item>弹出说明、图标及来源链接 ✓</item>
  </list>
</card>
```

除此之外，部分场景还支持地图、视频、交互式小应用、独立写作编辑区域，以及天气、金融、体育等专用信息展示。

对于 AI Infra 这种技术性较强的学习内容，最有价值的并不是卡片式排版，而是公式、架构图、代码和可操作的仿真实验能够出现在同一篇讲解中，并且动态联动。这比传统静态 Markdown 技术讲义有更大的学习价值。
