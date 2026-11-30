# NVIDIA GPU 进化史：从图形处理器到 AI 超级计算机

2006—2026 · GPU Architecture · CUDA · AI Infrastructure

这篇回答同时作为一次智能 UI 的综合展示。我会把图文布局、时间线、数据图表、数学公式、交互式计算器、架构示意图、可切换内容、折叠说明、代码等能力融入技术讲解。

复现说明：本文是基于上文公开可见内容，使用 DIL 声明式组件、SVG、KaTeX 数学公式和沙箱运行时独立渲染的参考实现。历史回答中的规格数据按原文保留，未在本文件中重新验证；产品封装图采用声明式矢量示意图，来源链接采用官方技术入口。文件可离线运行。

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
<card padding={4} gap={3}>
  <caption tone="muted">不同阶段的核心优化对象</caption>
  <progress value={22} max={100} label="通用并行计算" meta="2006—2014" description="可编程性、线程调度、能效" tone="success"/>
  <progress value={43} max={100} label="深度学习计算" meta="2016—2018" description="HBM、Tensor Core、NVLink" tone="success"/>
  <progress value={63} max={100} label="大模型训练" meta="2020—2022" description="混合精度、Transformer Engine" tone="success"/>
  <progress value={83} max={100} label="大规模生成式 AI" meta="2024—2025" description="FP4、Chiplet、机架级互联" tone="success"/>
  <progress value={100} max={100} label="持续推理与 Agentic AI" meta="2026" description="HBM4、长上下文、系统级能效" tone="success"/>
  <caption tone="muted">条形长度仅表示演进阶段，不代表性能数值。</caption>
</card>
```

## 02 / GPU 架构演进时间线

```dil
<timeline items={[
  {time:"2006 · Tesla", title:"GPU 从图形处理走向通用计算", body:"统一着色器架构，随后推出 CUDA，使开发者能够使用通用编程模型调用 GPU 的并行计算资源。"},
  {time:"2010 · Fermi", title:"GPU 成为科学计算加速器", body:"引入更完善的 Cache 层次、ECC、双精度计算等能力，满足 HPC 对精度、可靠性和可编程性的要求。"},
  {time:"2012 · Kepler", title:"解决并行计算的效率问题", body:"更关注每瓦性能，通过 Hyper-Q 和 Dynamic Parallelism 等技术改善任务并发与调度。"},
  {time:"2014 · Maxwell", title:"进一步优化 SM 能效", body:"重构 SM 内部资源分配、指令调度和时钟门控机制，而不只是增加 CUDA Core。"},
  {time:"2016 · Pascal / P100", title:"突破显存与多卡通信瓶颈", body:"引入 HBM2、NVLink 和高速 FP16 运算，面向快速增长的深度学习需求。"},
  {time:"2017 · Volta / V100", title:"矩阵乘法成为专用硬件指令", body:"首次引入 Tensor Core，GPU 不再仅依靠通用 CUDA Core 执行神经网络的矩阵运算。"},
  {time:"2018 · Turing / T4", title:"AI 推理与实时光线追踪", body:"引入 RT Core，并进一步增强低精度 Tensor Core 运算能力。"},
  {time:"2020 · Ampere / A100", title:"大规模模型训练与云计算", body:"引入 TF32、BF16、2:4 结构化稀疏、MIG，以及更加成熟的异步数据搬运机制。"},
  {time:"2022 · Hopper / H100", title:"针对 Transformer 深度优化", body:"引入 FP8 Transformer Engine、TMA、异步矩阵乘法和 Thread Block Cluster。"},
  {time:"2022 · Ada Lovelace / L4、L40", title:"推理、图形渲染与视频处理分支", body:"与 Hopper 并行发展，更关注能效、实时渲染和低成本推理。"},
  {time:"2024 · Blackwell / B200", title:"突破单颗 Die 的规模限制", body:"双 Die GPU、FP4 Tensor Core、第五代 NVLink，进一步转向机架级计算。"},
  {time:"2025 · Blackwell Ultra / B300", title:"面向推理时计算扩展", body:"增加显存容量及低精度计算能力，以满足推理模型、更长上下文和更高并发。"},
  {time:"2026 · Rubin", title:"数据中心成为一个计算单元", body:"HBM4、第六代 NVLink、第三代 Transformer Engine，以及面向持续推理的系统级协同设计。", badge:"新一代架构", badgeTone:"success"}
]}/>
```

## 03 / 代表性 GPU 实物图鉴

```dil
{@body const gpus = [
  {name:"Tesla P100", year:"2016 · Pascal", desc:"HBM2 与 NVLink", dual:false, hbm:4},
  {name:"Tesla V100", year:"2017 · Volta", desc:"第一代 Tensor Core", dual:false, hbm:4},
  {name:"A100", year:"2020 · Ampere", desc:"混合精度训练", dual:false, hbm:6},
  {name:"H100", year:"2022 · Hopper", desc:"Transformer Engine", dual:false, hbm:6},
  {name:"B200", year:"2024 · Blackwell", desc:"双 Die 与 FP4", dual:true, hbm:8},
  {name:"Rubin", year:"2026 · Rubin", desc:"持续推理与 HBM4", dual:true, hbm:8}
]}
{@body function gpuArt(name, dual, hbm) {
  const half = Math.ceil(hbm / 2)
  const parts = [
    DIL.h("rect", {key:"pcb", x:8, y:8, width:180, height:130, rx:8, tone:"success", fill:"success", fillOpacity:0.28, stroke:"success", strokeWidth:2}),
    DIL.h("rect", {key:"sub", x:18, y:20, width:160, height:96, rx:4, tone:"neutral", fill:"surface", fillOpacity:0.9, stroke:"muted", strokeWidth:1})
  ]
  for (let j = 0; j < hbm; j++) {
    const side = j < half ? 0 : 1
    const k = side ? j - half : j
    const stepY = hbm > 6 ? 20 : 24
    const topY = hbm > 6 ? 26 : 30
    parts.push(DIL.h("rect", {key:"h" + j, x:side ? 144 : 24, y:topY + k * stepY, width:28, height:15, rx:2, tone:"info", fill:"info", fillOpacity:0.32, stroke:"info", strokeWidth:1}))
  }
  if (dual) {
    parts.push(DIL.h("rect", {key:"d1", x:58, y:28, width:38, height:78, rx:3, tone:"success", fill:"success", fillOpacity:0.42, stroke:"success", strokeWidth:1.2}))
    parts.push(DIL.h("rect", {key:"d2", x:100, y:28, width:38, height:78, rx:3, tone:"success", fill:"success", fillOpacity:0.42, stroke:"success", strokeWidth:1.2}))
    parts.push(DIL.h("rect", {key:"br", x:93, y:60, width:10, height:14, rx:2, tone:"warn", fill:"warn", stroke:false}))
  } else {
    parts.push(DIL.h("rect", {key:"d0", x:58, y:28, width:80, height:78, rx:4, tone:"success", fill:"success", fillOpacity:0.42, stroke:"success", strokeWidth:1.2}))
  }
  for (let p = 0; p < 14; p++) {
    parts.push(DIL.h("line", {key:"pt" + p, x1:20 + p * 12, y1:9, x2:20 + p * 12, y2:14, tone:"warn", strokeWidth:1.2}))
    parts.push(DIL.h("line", {key:"pb" + p, x1:20 + p * 12, y1:132, x2:20 + p * 12, y2:137, tone:"warn", strokeWidth:1.2}))
  }
  parts.push(DIL.h("svg-text", {key:"lbl", x:98, y:129, text:name + " · schematic", size:10, tone:"neutral", anchor:"middle", opacity:0.85}))
  return DIL.h("svg", {viewBox:"0 0 196 146", ariaLabel:name + " 封装示意"}, parts)
}}
<box gap={2}>
  <carousel label="GPU 产品画廊" itemWidth={198}>
    {gpus.map((g, i) => DIL.h("box", {key:"g" + i, gap:2}, [
      DIL.h("box", {padding:1, background:"layer-2", border:true, radius:"lg"}, [gpuArt(g.name, g.dual, g.hbm)]),
      DIL.h("box", {gap:0}, [
        DIL.h("text", {weight:"semibold", size:"md"}, [g.name]),
        DIL.h("caption", {tone:"muted"}, [g.year]),
        DIL.h("text", {size:"sm"}, [g.desc])
      ])
    ]))}
  </carousel>
  <caption tone="muted">可以横向滑动浏览不同代际的 GPU。图中封装为本文件重新绘制的示意图，不代表实物照片。</caption>
</box>
```

## 04 / 用数据观察架构演进

```dil
<box gap={2}>
  <text weight="semibold">晶体管数量变化</text>
  <chart type="bar" height={240} unit="亿" max={3600}
    categories={["P100","V100","A100","H100","B200","Rubin"]}
    series={[{name:"晶体管数量", data:[153,211,542,800,2080,3360], tone:"success"}]}/>
</box>
```

```dil
<box gap={2}>
  <text weight="semibold">显存带宽变化</text>
  <chart type="line" height={240} unit="TB/s" max={24} symbols
    categories={["P100","V100","A100","H100","H200","B200","B300","Rubin"]}
    series={[{name:"显存带宽", data:[0.72,0.9,2.04,3.35,4.8,8,8,22], tone:"success"}]}/>
</box>
```

```dil
<statRow items={[
  {label:"P100 → Rubin 晶体管增长", value:"22.0×", tone:"success", size:"lg"},
  {label:"P100 → Rubin 显存带宽增长", value:"30.6×", tone:"success", size:"lg"}
]} columns={2}/>
```

采用代表性高性能配置及架构公布的最高规格，并非所有 SKU 均能达到对应指标。数值沿用上一条回答。

```dil
<box gap={2}>
  <text weight="semibold">GPU 详细规格对照表</text>
  <table size="13px" nowrap
    columns={["GPU","显存类型",{label:"显存容量",align:"num"},{label:"带宽",align:"num"},{label:"NVLink",align:"num"}]}
    rows={[
      ["P100","HBM2","16 GB","0.72 TB/s","160 GB/s"],
      ["V100","HBM2","32 GB","0.9 TB/s","300 GB/s"],
      ["A100","HBM2e","80 GB","2.04 TB/s","600 GB/s"],
      ["H100","HBM3","80 GB","3.35 TB/s","900 GB/s"],
      ["H200","HBM3e","141 GB","4.8 TB/s","900 GB/s"],
      ["B200","HBM3e","180 GB","8 TB/s","1.8 TB/s"],
      ["B300","HBM3e","288 GB","8 TB/s","1.8 TB/s"],
      ["Rubin","HBM4","最高 288 GB","最高 22 TB/s","3.6 TB/s"]
    ]}/>
</box>
```

NVLink 为单 GPU 双向聚合带宽。B200 采用 HGX 产品规格，Rubin 采用架构最高规格。

---

## 05 / 关键架构跃迁背后的设计动机

下面不再简单罗列硬件参数，而是从 workload 出发，分析为什么 NVIDIA 必须进行这些架构升级。

### 第一次跃迁：Pascal → Volta

```dil
<row align="start" gap={4}>
  <box padding={1} background="layer-2" border radius="lg">
    <svg viewBox="0 0 196 146" width={116} height={86} ariaLabel="V100 单 Die 示意图">
      <rect x={8} y={8} width={180} height={130} rx={8} fill="success" fillOpacity={0.28} stroke="success" strokeWidth={2}/>
      <rect x={18} y={20} width={160} height={96} rx={4} fill="surface" stroke="muted" strokeWidth={1}/>
      <rect x={24} y={32} width={26} height={24} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
      <rect x={24} y={64} width={26} height={24} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
      <rect x={146} y={32} width={26} height={24} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
      <rect x={146} y={64} width={26} height={24} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
      <rect x={58} y={28} width={80} height={78} rx={4} fill="success" fillOpacity={0.44} stroke="success" strokeWidth={1.2}/>
      <svg-text x={98} y={129} text="V100 · schematic" size={10} tone="neutral" anchor="middle"/>
    </svg>
  </box>
  <box grow gap={1}>
    <text weight="semibold">从通用浮点运算到专用矩阵运算</text>
    <text>Pascal 已经支持高速 FP16，但深度学习中大量计算实际上都是矩阵乘加。如果仍然通过通用指令实现，就会产生大量指令调度、寄存器访问和数据搬运开销。</text>
  </box>
</row>
```

神经网络的核心运算可以抽象为：

\[D = AB + C\]

传统 CUDA Core 主要执行标量 FMA，而 Tensor Core 将矩阵块的乘加作为专用硬件操作。

```dil
{@body function matrixGrid(ox, oy, tone, mode, prefix) {
  const cells = []
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      cells.push(DIL.h("rect", {
        key: prefix + "-" + r + "-" + c,
        x: ox + c * 15, y: oy + r * 15, width: 13, height: 13, rx: 2,
        fill: tone, fillOpacity: 0.4 + (mode === "row" ? r : c) * 0.16, stroke: false
      }))
    }
  }
  return cells
}}
<card padding={4} gap={2}>
  <svg viewBox="0 0 340 204" maxWidth={470} align="center" ariaLabel="Tensor Core 矩阵乘加示意">
    <svg-text x={170} y={18} text="Tensor Core 矩阵乘加示意" size={13} weight="semibold" tone="neutral" anchor="middle"/>
    {matrixGrid(10, 38, "brand", "col", "a")}
    {matrixGrid(104, 38, "warn", "row", "b")}
    {matrixGrid(270, 38, "success", "row", "d")}
    <svg-text x={87} y={74} text="×" size={19} tone="neutral" anchor="middle"/>
    <svg-text x={182} y={74} text="+" size={17} tone="neutral" anchor="middle"/>
    <svg-text x={213} y={74} text="C" size={16} tone="neutral" anchor="middle"/>
    <svg-text x={245} y={74} text="=" size={16} tone="neutral" anchor="middle"/>
    <svg-text x={39} y={116} text="矩阵 A" size={11} tone="muted" anchor="middle"/>
    <svg-text x={133} y={116} text="矩阵 B" size={11} tone="muted" anchor="middle"/>
    <svg-text x={299} y={116} text="矩阵 D" size={11} tone="muted" anchor="middle"/>
    <rect x={35} y={135} width={270} height={56} rx={8} fill="success" fillOpacity={0.14} stroke="success" strokeWidth={1.2}/>
    <svg-text x={170} y={157} text="Tensor Core" size={13} weight="semibold" tone="neutral" anchor="middle"/>
    <svg-text x={170} y={176} text="Matrix Multiply-Accumulate" size={11} tone="muted" anchor="middle"/>
  </svg>
  <caption tone="muted">简化的矩阵计算示意图，不代表具体物理电路布局。</caption>
</card>
```

这就是 Volta 的根本设计动机：**发现通用计算中的高频计算模式，并将其硬件专用化。**

### 第二次跃迁：Volta → Ampere

V100 已经拥有 Tensor Core，但混合精度训练仍然需要软件解决数值范围、精度损失和训练稳定性问题。

Ampere 引入 TF32 和 BF16，实际上是在解决 AI 算法的数值特性与硬件计算效率之间的矛盾。

```dil
<card title="浮点格式的位宽对比" padding={4} gap={3}>
  <row gap={4} wrap>
    <pill variant="swatch" tone="error">符号位</pill>
    <pill variant="swatch" tone="brand">指数位</pill>
    <pill variant="swatch" tone="success">尾数位</pill>
  </row>
  <progress max={32} label="FP32" valueLabel="32 bits" segments={[{value:1,tone:"error"},{value:8,label:"8",tone:"brand"},{value:23,label:"23",tone:"success"}]}/>
  <progress max={32} label="TF32" valueLabel="19 bits" segments={[{value:1,tone:"error"},{value:8,label:"8",tone:"brand"},{value:10,label:"10",tone:"success"}]}/>
  <progress max={32} label="FP16" valueLabel="16 bits" segments={[{value:1,tone:"error"},{value:5,label:"5",tone:"brand"},{value:10,label:"10",tone:"success"}]}/>
  <progress max={32} label="BF16" valueLabel="16 bits" segments={[{value:1,tone:"error"},{value:8,label:"8",tone:"brand"},{value:7,label:"7",tone:"success"}]}/>
  <progress max={32} label="FP8 E4M3" valueLabel="8 bits" segments={[{value:1,tone:"error"},{value:4,label:"4",tone:"brand"},{value:3,label:"3",tone:"success"}]}/>
  <progress max={32} label="FP8 E5M2" valueLabel="8 bits" segments={[{value:1,tone:"error"},{value:5,label:"5",tone:"brand"},{value:2,tone:"success"}]}/>
  <progress max={32} label="FP4 E2M1" valueLabel="4 bits" segments={[{value:1,tone:"error"},{value:2,label:"2",tone:"brand"},{value:1,tone:"success"}]}/>
  <caption tone="muted">TF32 是 Tensor Core 的计算格式，通常仍以 FP32 存储。FP4 实际量化方案还需要额外的缩放因子。</caption>
</card>
```

```dil
{@body const [floatFmt, setFloatFmt] = DIL.useState("BF16")}
{@body const floatBits = {"FP32":[8,23],"TF32":[8,10],"FP16":[5,10],"BF16":[8,7]}}
{@body const floatExp = floatBits[floatFmt][0]}
{@body const floatMant = floatBits[floatFmt][1]}
{@body const floatSig = floatMant + 1}
{@body const floatBias = 2 ** (floatExp - 1) - 1}
{@body const floatDesc = {"FP32":"动态范围大、有效精度高，但计算和存储成本较大。","TF32":"保持 FP32 的指数位宽，降低乘法输入的有效精度，便于加速原有 FP32 矩阵计算。","FP16":"计算成本较低，但指数范围较小，训练时可能需要 Loss Scaling。","BF16":"保留 FP32 的指数位宽，牺牲尾数精度，以改善低精度训练的数值稳定性。"}[floatFmt]}
{@body const floatFormula = "x = (-1)^s \\cdot 2^{E-" + floatBias + "} \\cdot \\left(1 + \\frac{M}{2^{" + floatMant + "}}\\right)"}
<card title="交互式浮点格式分析" padding={4} gap={3}>
  <segmented fullWidth options={["FP32","FP16","BF16","TF32"]} value={floatFmt} onChange={setFloatFmt}/>
  <statRow items={[
    {label:"指数位", value:floatExp, size:"md"},
    {label:"尾数位", value:floatMant, size:"md"},
    {label:"有效二进制精度", value:floatSig, size:"md"}
  ]} columns={3}/>
  <divider variant="rule"/>
  <math value={floatFormula} display/>
  <text>{floatDesc}</text>
  <caption tone="muted">公式适用于正规有限浮点数，不包括非正规数及特殊值。</caption>
</card>
```

### 第三次跃迁：Ampere → Hopper

到了 Transformer 时代，矩阵计算单元越来越快，但计算资源并不能始终被充分利用。

Hopper 的关键设计思想是让**数据搬运和计算解耦**，通过 TMA 和异步矩阵乘法实现流水化执行。

```dil
{@body function pipeTiles() {
  const out = []
  for (let i = 0; i < 3; i++) {
    const sx = 6 + i * 109
    out.push(DIL.h("rect", {key:"sl" + i, x:sx, y:30, width:50, height:26, rx:4, fill:"brand", stroke:false}))
    out.push(DIL.h("svg-text", {key:"slt" + i, x:sx + 25, y:46, text:"Load " + (i + 1), size:9.5, tone:"on-status", anchor:"middle", weight:"medium"}))
    out.push(DIL.h("rect", {key:"sm" + i, x:sx + 53, y:30, width:50, height:26, rx:4, fill:"success", stroke:false}))
    out.push(DIL.h("svg-text", {key:"smt" + i, x:sx + 78, y:46, text:"MMA " + (i + 1), size:9.5, tone:"on-status", anchor:"middle", weight:"medium"}))
    const px = 6 + i * 54
    out.push(DIL.h("rect", {key:"pl" + i, x:px, y:107, width:50, height:26, rx:4, fill:"brand", stroke:false}))
    out.push(DIL.h("svg-text", {key:"plt" + i, x:px + 25, y:123, text:"Load " + (i + 1), size:9.5, tone:"on-status", anchor:"middle", weight:"medium"}))
    out.push(DIL.h("rect", {key:"pm" + i, x:px + 54, y:137, width:50, height:26, rx:4, fill:"success", stroke:false}))
    out.push(DIL.h("svg-text", {key:"pmt" + i, x:px + 79, y:153, text:"MMA " + (i + 1), size:9.5, tone:"on-status", anchor:"middle", weight:"medium"}))
  }
  return out
}}
<card title="计算与数据搬运的流水线对比" padding={4} gap={2}>
  <row gap={4}>
    <pill variant="swatch" tone="brand">数据搬运</pill>
    <pill variant="swatch" tone="success">矩阵计算</pill>
  </row>
  <svg viewBox="0 0 340 218" maxWidth={560} align="center" ariaLabel="计算与数据搬运流水线对比">
    <svg-text x={6} y={16} text="串行执行" size={12} weight="semibold" tone="neutral"/>
    <svg-text x={6} y={92} text="异步流水化执行" size={12} weight="semibold" tone="neutral"/>
    {pipeTiles()}
    <path d="M218 178 V190 H327 V178" fill="none" stroke="success" strokeWidth={1.6}/>
    <svg-text x={272} y={207} text="节省的时间" size={11} tone="success" anchor="middle" weight="medium"/>
  </svg>
  <caption tone="muted">理想化流水线模型。Ampere 已支持异步拷贝，Hopper 进一步增强异步执行与硬件数据搬运能力。</caption>
</card>
```

设每个 Tile 的数据搬运时间为 \(T_m\)，计算时间为 \(T_c\)，处理 N 个 Tile。

完全串行：

\[T_{\mathrm{serial}} = N(T_m + T_c)\]

理想流水线：

\[T_{\mathrm{pipeline}} = T_m + T_c + (N - 1)\max(T_m, T_c)\]

当两个阶段耗时接近且 N 足够大时，流水化的理论加速比趋近于 2。

这也是为什么 Hopper 上的高性能 Kernel 经常采用 Warp Specialization、Producer-Consumer 和多级 Pipeline 等设计。

### 第四次跃迁：Hopper → Blackwell → Rubin

```dil
<grid columns={2} gap={3}>
  <box gap={1}>
    <box padding={1} background="layer-2" border radius="lg">
      <svg viewBox="0 0 196 146" maxWidth={260} align="center" ariaLabel="Hopper 单 Die 示意图">
        <rect x={8} y={8} width={180} height={130} rx={8} fill="success" fillOpacity={0.28} stroke="success" strokeWidth={2}/>
        <rect x={18} y={20} width={160} height={96} rx={4} fill="surface" stroke="muted" strokeWidth={1}/>
        <rect x={24} y={28} width={26} height={17} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
        <rect x={24} y={52} width={26} height={17} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
        <rect x={24} y={76} width={26} height={17} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
        <rect x={146} y={28} width={26} height={17} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
        <rect x={146} y={52} width={26} height={17} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
        <rect x={146} y={76} width={26} height={17} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
        <rect x={58} y={28} width={80} height={78} rx={4} fill="success" fillOpacity={0.44} stroke="success" strokeWidth={1.2}/>
        <svg-text x={98} y={129} text="H100 · schematic" size={10} tone="neutral" anchor="middle"/>
      </svg>
    </box>
    <text weight="semibold">Hopper</text>
    <caption tone="muted">单 Die GPU · 示意图</caption>
  </box>
  <box gap={1}>
    <box padding={1} background="layer-2" border radius="lg">
      <svg viewBox="0 0 196 146" maxWidth={260} align="center" ariaLabel="Blackwell 双 Die 示意图">
        <rect x={8} y={8} width={180} height={130} rx={8} fill="success" fillOpacity={0.28} stroke="success" strokeWidth={2}/>
        <rect x={18} y={20} width={160} height={96} rx={4} fill="surface" stroke="muted" strokeWidth={1}/>
        <rect x={24} y={24} width={26} height={15} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
        <rect x={24} y={44} width={26} height={15} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
        <rect x={24} y={64} width={26} height={15} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
        <rect x={24} y={84} width={26} height={15} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
        <rect x={146} y={24} width={26} height={15} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
        <rect x={146} y={44} width={26} height={15} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
        <rect x={146} y={64} width={26} height={15} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
        <rect x={146} y={84} width={26} height={15} rx={2} fill="info" fillOpacity={0.35} stroke="info" strokeWidth={1}/>
        <rect x={58} y={28} width={38} height={78} rx={3} fill="success" fillOpacity={0.44} stroke="success" strokeWidth={1.2}/>
        <rect x={100} y={28} width={38} height={78} rx={3} fill="success" fillOpacity={0.44} stroke="success" strokeWidth={1.2}/>
        <rect x={93} y={60} width={10} height={14} rx={2} fill="warn" stroke={false}/>
        <svg-text x={98} y={129} text="B200 · schematic" size={10} tone="neutral" anchor="middle"/>
      </svg>
    </box>
    <text weight="semibold">Blackwell</text>
    <caption tone="muted">双 Die GPU · 示意图</caption>
  </box>
</grid>
```

单颗 Die 的面积受到光刻曝光尺寸、制造良率、功耗密度等因素约束。因此，Blackwell 采用双 Die 架构，并通过高速 Die-to-Die 互联将两颗计算芯片组织成逻辑上的单 GPU。

```dil
{@body function chipletParts() {
  const out = []
  for (let i = 0; i < 4; i++) {
    const x = 29 + i * 78
    for (const y of [25, 175]) {
      out.push(DIL.h("rect", {key:"hbm-" + i + "-" + y, x, y, width:48, height:33, rx:4, fill:"brand", fillOpacity:0.22, stroke:"brand", strokeWidth:1.2}))
      out.push(DIL.h("svg-text", {key:"hbmt-" + i + "-" + y, x:x + 24, y:y + 20, text:"HBM", size:10, tone:"neutral", anchor:"middle"}))
    }
  }
  for (let d = 0; d < 2; d++) {
    const x = 24 + d * 174
    out.push(DIL.h("rect", {key:"die-" + d, x, y:70, width:118, height:93, rx:6, fill:"success", fillOpacity:0.12, stroke:"success", strokeWidth:1.3}))
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        out.push(DIL.h("rect", {key:"sm-" + d + "-" + r + "-" + c, x:x + 11 + c * 24, y:82 + r * 16, width:20, height:12, rx:2, fill:"success", fillOpacity:0.6, stroke:false}))
      }
    }
    out.push(DIL.h("svg-text", {key:"diet-" + d, x:x + 59, y:149, text:"Compute Die " + (d + 1), size:11, weight:"semibold", tone:"neutral", anchor:"middle"}))
  }
  return out
}}
<card padding={4} gap={2}>
  <svg viewBox="0 0 340 234" maxWidth={470} align="center" ariaLabel="Blackwell 双 Die 封装逻辑示意图">
    <rect x={8} y={7} width={324} height={218} rx={12} fill="none" stroke="muted" strokeOpacity={0.5} dash="dashed" strokeWidth={1.2}/>
    {chipletParts()}
    <rect x={143} y={97} width={54} height={35} rx={4} fill="warn" fillOpacity={0.92} stroke={false}/>
    <svg-text x={170} y={112} text="NV-HBI" size={9.5} weight="semibold" tone="on-status" anchor="middle"/>
    <svg-text x={170} y={124} text="10 TB/s" size={9.5} tone="on-status" anchor="middle"/>
  </svg>
  <caption tone="muted">Blackwell 双 Die 封装逻辑示意图，非实际物理布局。</caption>
</card>
```

而 Rubin 的设计重心进一步转向了系统整体：

```dil
<card padding={4}>
  <kv layout="row" divided items={[
    {label:"计算层", description:"Tensor Core、Transformer Engine", icon:"cpu"},
    {label:"存储层", description:"HBM4、KV Cache、长上下文", icon:"memory"},
    {label:"通信层", description:"NVLink 6、NVSwitch、Scale-up / Scale-out", icon:"network"},
    {label:"系统层", description:"Vera CPU、网络、供电、液冷与调度", icon:"server"}
  ]}/>
</card>
```

优化对象已经不再是一张 GPU 卡，而是整个 AI Workload 的端到端执行过程。

---

## 06 / 交互式 Roofline 性能分析

GPU 的理论计算性能并不等于 Kernel 的实际性能。Roofline Model 可以帮助我们理解硬件瓶颈：

\[I = \frac{\mathrm{FLOPs}}{\mathrm{Bytes}}\]

\[P_{\mathrm{attainable}} = \min(P_{\mathrm{peak}}, B_{\mathrm{mem}} I)\]

改变下面的 GPU 类型和算术强度，可以直接观察计算瓶颈如何变化。

```dil
{@body const [roofGpu, setRoofGpu] = DIL.useState("H100")}
{@body const [roofIntensity, setRoofIntensity] = DIL.useState(64)}
{@body const roofPeak = roofGpu === "V100" ? 125 : roofGpu === "A100" ? 312 : 989.4}
{@body const roofBw = roofGpu === "V100" ? 0.9 : roofGpu === "A100" ? 2.039 : 3.35}
{@body const roofRidge = roofPeak / roofBw}
{@body const roofCapX = Math.min(roofRidge, 400)}
{@body const roofPerf = Math.min(roofPeak, roofBw * roofIntensity)}
{@body const roofBound = roofIntensity < roofRidge}
{@body const roofAdvice = roofBound ? "当前受显存带宽限制。即使继续增加 Tensor Core 算力，也不能直接突破这一性能上限。" : "当前已进入计算受限区域。进一步提升数据复用率不会提高该简化模型下的性能上限。"}
<card padding={4} gap={3}>
  <row justify="between" align="center">
    <text weight="semibold" size="lg">Roofline Simulator</text>
    <popover label="i" variant="icon" align="end" title="Roofline 模型说明" body="采用不计结构化稀疏的 FP16 Tensor Core 峰值算力。仅考虑 HBM 带宽和计算吞吐，不考虑 Cache、通信及指令调度开销。"/>
  </row>
  <segmented fullWidth options={["V100","A100","H100"]} value={roofGpu} onChange={setRoofGpu}/>
  <slider min={1} max={400} value={roofIntensity} onChange={setRoofIntensity} label="Arithmetic Intensity" unit=" FLOP/Byte" marks={[1,100,200,300,400]}/>
  <chart type="line" height={240} xType="numeric" xMin={0} xMax={400} min={0} max={roofPeak}
    unit="TFLOPS" xLabel="Arithmetic Intensity (FLOP/Byte)" frame={false}
    series={[{name:"Roofline", data:[[0,0],[roofCapX, Math.min(roofPeak, roofBw * roofCapX)],[400, roofPeak]], tone:"success"}]}
    annotations={[
      {type:"region", x1:0, x2:roofCapX, tone:"brand"},
      {type:"region", x1:roofCapX, x2:400, tone:"success"},
      {type:"line", x:roofCapX, dashed:true, tone:"muted"},
      {type:"point", x:roofIntensity, y:roofPerf, tone:"warn", dropLine:true}
    ]}/>
  <statRow items={[
    {label:"理论可达算力", value:roofPerf.toFixed(1), help:"TFLOPS", tone:"success", size:"lg"},
    {label:"峰值算力利用上限", value:(roofPerf / roofPeak * 100).toFixed(1) + "%", size:"lg"},
    {label:"Roofline 转折点", value:roofRidge.toFixed(1), help:"FLOP/Byte", size:"md"},
    {label:"当前性能瓶颈", value:roofBound ? "Memory-bound" : "Compute-bound", size:"md"}
  ]} columns={2}/>
  <divider variant="rule"/>
  <row align="start" gap={3}>
    <icon name={roofBound ? "memory" : "cpu"} size="lg"/>
    <box grow><text>{roofAdvice}</text></box>
  </row>
  <button block label="↻ 重置参数" variant="secondary" onClick={() => { setRoofGpu("H100"); setRoofIntensity(64); }}/>
</card>
```

算力和带宽使用上一条回答中选取的代表性 SXM GPU 规格。

这里可以发现一个非常有意思的现象：GPU 的算力增长速度可能快于带宽增长速度。这意味着越新的 GPU，往往越需要精心设计的数据复用策略才能充分发挥其算力。

---

## 07 / 交互式大模型显存计算器

这部分从 LLM 推理系统的角度解释为什么新一代 GPU 越来越强调 HBM 容量。

模型权重占用：

\[M_{\mathrm{weight}} = N_{\mathrm{param}} \frac{b}{8}\]

标准 GQA 的 KV Cache 占用：

\[M_{\mathrm{KV}} = 2 B L S h_{\mathrm{kv}} d_h s\]

其中 B 是 Batch Size，L 是模型层数，S 是序列长度，s 是每个 KV 元素的字节数。

```dil
{@body const [memParams, setMemParams] = DIL.useState(70)}
{@body const [memPrecision, setMemPrecision] = DIL.useState("FP8")}
{@body const [memBatch, setMemBatch] = DIL.useState(4)}
{@body const [memCtx, setMemCtx] = DIL.useState("32768")}
{@body const [memKV, setMemKV] = DIL.useState(true)}
{@body const [memGpu, setMemGpu] = DIL.useState("H100 · 80 GB")}
{@body const memBits = memPrecision === "FP4" ? 4 : memPrecision === "FP8" ? 8 : 16}
{@body const memCap = memGpu === "A100 · 80 GB" ? 80 : memGpu === "H100 · 80 GB" ? 80 : memGpu === "H200 · 141 GB" ? 141 : memGpu === "B200 · 180 GB" ? 180 : 288}
{@body const memWeight = (Number(memParams) || 0) * memBits / 8}
{@body const memKv = memKV ? 2 * memBatch * 80 * Number(memCtx) * 8 * 128 * 2 / 1e9 : 0}
{@body const memTotal = memWeight + memKv}
{@body const memRatio = memTotal / memCap * 100}
{@body const memOver = memTotal > memCap}
{@body const memStatus = memOver ? "⚠ 超出单卡容量 " + (memTotal - memCap).toFixed(1) + " GB" : "✓ 理论剩余 " + (memCap - memTotal).toFixed(1) + " GB"}
<card title="LLM Memory Estimator" padding={4} gap={3}>
  <input type="number" min={0} step="any" label="模型参数量（十亿）" value={memParams} onChange={setMemParams} placeholder="70"/>
  <radio label="权重存储精度" direction="row" options={["BF16","FP8","FP4"]} value={memPrecision} onChange={setMemPrecision}/>
  <slider min={1} max={32} value={memBatch} onChange={setMemBatch} label="Batch Size"/>
  <select label="Context Length" value={memCtx} onChange={setMemCtx} options={[
    {value:"4096", label:"4K tokens"},
    {value:"8192", label:"8K tokens"},
    {value:"32768", label:"32K tokens"},
    {value:"65536", label:"64K tokens"},
    {value:"131072", label:"128K tokens"}
  ]}/>
  <checkbox checked={memKV} onChange={setMemKV} label="计入 BF16 KV Cache"/>
  <select label="目标 GPU" value={memGpu} onChange={setMemGpu} options={["A100 · 80 GB","H100 · 80 GB","H200 · 141 GB","B200 · 180 GB","B300 · 288 GB","Rubin · 288 GB"]}/>
  <divider variant="rule"/>
  <row align="center" gap={4}>
    <chart type="donut" height={124} frame={false} centerLabel={memTotal.toFixed(1)} centerSub="GB"
      series={[
        {name:"模型权重", data:[memWeight], tone:"brand"},
        {name:"KV Cache", data:[Math.max(memKv, 0.001)], tone:"success"}
      ]}/>
    <box grow>
      <kv layout="row" divided items={[
        {label:"模型权重", value:memWeight.toFixed(1) + " GB", swatch:"brand"},
        {label:"KV Cache", value:memKv.toFixed(1) + " GB", swatch:"success"},
        {label:"目标卡容量", value:memCap + " GB"}
      ]}/>
    </box>
  </row>
  <progress size="lg" value={memRatio} max={100} label="单卡显存需求 / 容量" tone={memOver ? "error" : "success"} showValue/>
  <text tone={memOver ? "error" : "success"} weight="medium">{memStatus}</text>
  <caption tone="muted">假设 80 层、8 个 KV Head、Head Dimension 为 128。忽略量化元数据、激活、Workspace、显存碎片及其他运行时开销，仅用于理论估算。</caption>
</card>
```

随着权重逐渐从 BF16 压缩至 FP8、FP4，KV Cache 在长上下文推理中的占比可能变得越来越大。这也解释了为什么 H200、B300 等升级版本即使没有更换核心架构，增加显存容量依然非常有价值。

---

## 08 / 从 CUDA 编程角度看硬件演进

```dil
{@body const [kernelTab, setKernelTab] = DIL.useState("hopper")}
<card padding={4} gap={3}>
  <tabs variant="segmented" value={kernelTab} onChange={setKernelTab}>
    <tab id="cuda" label="CUDA Core">
      <codeblock language="cpp" filename="Scalar FMA" copy highlight>
// Conceptual pseudocode
float acc = 0.0f;
for (int k = 0; k < K; ++k) {
    acc = fmaf(A[row * K + k], B[k * N + col], acc);
}
      </codeblock>
      <text size="sm">使用 CUDA Core 逐个执行标量浮点乘加。</text>
    </tab>
    <tab id="volta" label="Volta">
      <codeblock language="cpp" filename="Warp-level MMA" copy highlight>
// Conceptual pseudocode
wmma::load_matrix_sync(a_frag, A, lda);
wmma::load_matrix_sync(b_frag, B, ldb);
wmma::mma_sync(c_frag, a_frag, b_frag, c_frag);
wmma::store_matrix_sync(C, c_frag, ldc, wmma::mem_row_major);
      </codeblock>
      <text size="sm">Volta 引入 Tensor Core，WMMA 提供 Warp 级矩阵乘加接口。</text>
    </tab>
    <tab id="hopper" label="Hopper">
      <codeblock language="cpp" filename="TMA + WGMMA" copy highlight>
// Conceptual pseudocode
producer:
    tma_load_async(tile, shared_mem, barrier);

consumer:
    wait(barrier);
    wgmma_async(acc, shared_mem);
    commit_group();
    wait_group();
      </codeblock>
      <text size="sm">Hopper 通过专门的数据搬运机制和 Warp Group 级异步矩阵计算组织流水线。</text>
    </tab>
  </tabs>
  <caption tone="muted">用于表达编程模型变化的代码片段，并非完整可编译 Kernel。</caption>
</card>
```

此外，也可以展示普通的带语法高亮的代码块：

```dil
<codeblock language="cpp" highlight>
#include <mma.h>
using namespace nvcuda;

wmma::fragment<wmma::matrix_a,
               16, 16, 16,
               half, wmma::row_major> a;

wmma::fragment<wmma::matrix_b,
               16, 16, 16,
               half, wmma::col_major> b;

wmma::fragment<wmma::accumulator,
               16, 16, 16, float> c;

wmma::fill_fragment(c, 0.0f);
</codeblock>
```

## 09 / GPU 未来演进的技术路线

```dil
<card padding={4} gap={2}>
  <card variant="flat" padding={3} gap={1} align="center">
    <text weight="semibold" align="center">AI Workload 变化</text>
    <caption tone="muted">模型规模、推理长度、并发数量增长</caption>
  </card>
  <text align="center" tone="muted" size="lg">↓</text>
  <grid columns={3} gap={3}>
    <card variant="flat" padding={3} gap={1} align="center">
      <icon name="cpu" size="lg"/>
      <text weight="semibold" align="center">计算瓶颈</text>
      <caption tone="muted">FLOPS</caption>
    </card>
    <card variant="flat" padding={3} gap={1} align="center">
      <icon name="memory" size="lg"/>
      <text weight="semibold" align="center">存储瓶颈</text>
      <caption tone="muted">Bandwidth</caption>
    </card>
    <card variant="flat" padding={3} gap={1} align="center">
      <icon name="network" size="lg"/>
      <text weight="semibold" align="center">通信瓶颈</text>
      <caption tone="muted">Latency</caption>
    </card>
  </grid>
  <text align="center" tone="muted" size="lg">↓</text>
  <grid columns={3} gap={3}>
    <card variant="flat" padding={3} gap={1} align="center">
      <text weight="semibold" align="center">低精度计算</text>
      <caption tone="muted">FP8 / FP4</caption>
    </card>
    <card variant="flat" padding={3} gap={1} align="center">
      <text weight="semibold" align="center">存储扩展</text>
      <caption tone="muted">HBM4 / Cache</caption>
    </card>
    <card variant="flat" padding={3} gap={1} align="center">
      <text weight="semibold" align="center">高速互联</text>
      <caption tone="muted">NVLink / NIC</caption>
    </card>
  </grid>
  <text align="center" tone="muted" size="lg">↓</text>
  <card variant="flat" padding={3} gap={1} align="center">
    <text weight="semibold" align="center">Hardware-Software Co-design</text>
    <caption tone="muted">算法、算子、编译器、芯片、系统共同优化</caption>
  </card>
</card>
```

## 10 / 官方技术资料

```dil
<list variant="divided">
  <item icon="N" tone="success" description="HBM2、NVLink、混合精度计算"><link href="https://developer.nvidia.com/blog/?s=Inside%20Pascal">Inside Pascal ↗</link></item>
  <item icon="N" tone="success" description="TF32、BF16、MIG、Sparse Tensor Core"><link href="https://developer.nvidia.com/blog/?s=NVIDIA%20Ampere%20Architecture%20In-Depth">NVIDIA Ampere Architecture In-Depth ↗</link></item>
  <item icon="N" tone="success" description="FP8、TMA、异步执行、Thread Block Cluster"><link href="https://developer.nvidia.com/blog/?s=NVIDIA%20Hopper%20Architecture%20In-Depth">NVIDIA Hopper Architecture In-Depth ↗</link></item>
  <item icon="N" tone="success" description="双 Die、NVFP4、机架级扩展"><link href="https://developer.nvidia.com/blog/?s=Inside%20NVIDIA%20Blackwell%20Ultra">Inside NVIDIA Blackwell Ultra ↗</link></item>
  <item icon="N" tone="success" description="HBM4、Agentic AI、持续推理"><link href="https://developer.nvidia.com/blog/?s=Inside%20NVIDIA%20Rubin%20GPU%20Architecture">Inside NVIDIA Rubin GPU Architecture ↗</link></item>
</list>
```

官方链接使用 NVIDIA Developer 的技术博客检索入口，可联网后查找对应资料。

---

## 本次智能 UI 能力展示汇总

从用户可见的能力来看，智能 UI 不仅仅支持 Markdown 排版，还可以构建具有一定交互能力的技术讲义。

```dil
<card padding={4} gap={3}>
  <progress size="sm" value={14} max={14} label="本次已展示的内容" valueLabel="14/14" tone="success"/>
  <list variant="checklist">
    <item checked tone="success">富文本与层级排版</item>
    <item checked tone="success">指标卡片与多列布局</item>
    <item checked tone="success">图片与横向轮播</item>
    <item checked tone="success">时间线</item>
    <item checked tone="success">结构化数据表格</item>
    <item checked tone="success">柱状图、折线图、环形图</item>
    <item checked tone="success">自定义矢量示意图</item>
    <item checked tone="success">数学公式及动态公式</item>
    <item checked tone="success">选项卡与下拉选择</item>
    <item checked tone="success">滑动条与数值输入</item>
    <item checked tone="success">单选框与复选框</item>
    <item checked tone="success">动态计算与状态联动</item>
    <item checked tone="success">代码展示与复制按钮</item>
    <item checked tone="success">弹出说明、图标及来源链接</item>
  </list>
</card>
```

除此之外，部分场景还支持地图、视频、交互式小应用、独立写作编辑区域，以及天气、金融、体育等专用信息展示。

对于 AI Infra 这种技术性较强的学习内容，最有价值的并不是卡片式排版，而是**公式、架构图、代码和可操作的仿真实验能够出现在同一篇讲解中，并且动态联动**。这比传统静态 Markdown 技术讲义有更大的学习价值。
