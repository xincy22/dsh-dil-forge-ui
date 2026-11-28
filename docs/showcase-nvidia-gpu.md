# NVIDIA GPU 进化史：从图形处理器到 AI 超级计算机

2006—2026 · GPU Architecture · CUDA · AI Infrastructure

这篇回答同时作为一次智能 UI 的综合展示。我会把图文布局、时间线、数据图表、数学公式、交互式计算器、架构示意图、可切换内容、折叠说明、代码等能力融入技术讲解。

复现说明：本文是基于上文公开可见内容独立制作的复现实现，历史规格按原文保留，未在本文件中重新验证；动态检索的产品照片改为离线示意图，来源链接采用官方技术入口。文件可离线运行。以下 DIL 围栏各自独立成卡，正文仍由 Markdown 承载。

## 01 / 全局概览

架构演进跨度 20 年（Tesla → Rubin）；旗舰 GPU 晶体管数量 3360 亿（Rubin GPU）；单 GPU 显存带宽 22 TB/s（Rubin · HBM4）；单 GPU NVLink 带宽 3.6 TB/s（第六代 NVLink · 双向合计）。

> **TL;DR**：NVIDIA 的 GPU 进化史，本质上是一部**计算瓶颈不断迁移的历史**。最早解决通用并行计算的问题，随后解决功耗、显存带宽、矩阵乘法、低精度计算、多卡通信，最后演变为整个数据中心的软硬件协同设计。

不同阶段的核心优化对象如下；条形长度仅表示演进阶段，不代表性能数值。

```dil
<card title="不同阶段的核心优化对象" padding={4} gap={2}>
  <progress value={22} max={100} label="2006—2014 通用并行计算 · 可编程性、线程调度、能效" showValue/>
  <progress value={43} max={100} label="2016—2018 深度学习计算 · HBM、Tensor Core、NVLink" tone="brand" showValue/>
  <progress value={63} max={100} label="2020—2022 大模型训练 · 混合精度、Transformer Engine" tone="success" showValue/>
  <progress value={83} max={100} label="2024—2025 大规模生成式 AI · FP4、Chiplet、机架级互联" tone="warn" showValue/>
  <progress value={100} max={100} label="2026 持续推理与 Agentic AI · HBM4、长上下文、系统级能效" tone="info" showValue/>
</card>
```

## 02 / GPU 架构演进时间线

13 个架构节点按年份展开，关键转折落在 Tesla、Pascal、Volta、Ampere、Hopper、Blackwell 与 Rubin。

```dil
<card title="GPU 架构演进时间线" padding={4} gap={2}>
  <timeline items={[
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
    {title:"2026 · Rubin", time:"数据中心成为一个计算单元 · 新一代架构", body:"HBM4、第六代 NVLink、第三代 Transformer Engine，以及面向持续推理的系统级协同设计。"}
  ]}/>
</card>
```

## 03 / 代表性 GPU 实物图鉴

可以横向滑动浏览不同代际的 GPU。图中封装为重新绘制的示意图，不代表实物照片。

```dil
<card title="代表性 GPU 实物图鉴" padding={4} gap={2}>
  <carousel label="GPU 产品画廊" items={[
    {title:"Tesla P100", body:"HBM2 与 NVLink", caption:"2016 · Pascal", tone:"muted"},
    {title:"Tesla V100", body:"第一代 Tensor Core", caption:"2017 · Volta", tone:"brand"},
    {title:"A100", body:"混合精度训练", caption:"2020 · Ampere", tone:"success"},
    {title:"H100", body:"Transformer Engine", caption:"2022 · Hopper", tone:"info"},
    {title:"B200", body:"双 Die 与 FP4", caption:"2024 · Blackwell", tone:"warn"},
    {title:"Rubin", body:"持续推理与 HBM4", caption:"2026 · Rubin", tone:"brand"}
  ]}/>
</card>
```

## 04 / 用数据观察架构演进

晶体管数量从 P100 的 153 亿增长到 Rubin 的 3360 亿；显存带宽从 0.72 TB/s 增长到 22 TB/s，分别约 22.0× 与 30.6×。采用代表性高性能配置及架构公布的最高规格，并非所有 SKU 均能达到对应指标。NVLink 为单 GPU 双向聚合带宽，B200 采用 HGX 产品规格，Rubin 采用架构最高规格。

```dil
<card title="晶体管与显存带宽" padding={4} gap={3}>
  <chart type="bar" height={180} legend categories={["P100","V100","A100","H100","B200","Rubin"]}
    series={[{name:"晶体管（亿）", data:[153,211,542,800,2080,3360], tone:"brand"}]}/>
  <chart type="line" height={180} area symbols legend categories={["P100","V100","A100","H100","H200","B200","B300","Rubin"]}
    series={[{name:"显存带宽（TB/s）", data:[0.72,0.9,2.039,3.35,4.8,8,8,22], tone:"info"}]}/>
  <statRow items={[
    {label:"P100 → Rubin 晶体管增长", value:"22.0", unit:"×", tone:"success"},
    {label:"P100 → Rubin 显存带宽增长", value:"30.6", unit:"×", tone:"success"}
  ]} columns={2}/>
  <table striped compact caption="GPU 详细规格对照表"
    columns={["GPU","显存类型","显存容量","带宽","NVLink"]}
    rows={[
      ["P100","HBM2","16 GB","0.72 TB/s","153 GB/s"],
      ["V100","HBM2","32 GB","0.9 TB/s","211 GB/s"],
      ["A100","HBM2e","80 GB","2.039 TB/s","542 GB/s"],
      ["H100","HBM3","80 GB","3.35 TB/s","900 GB/s"],
      ["H200","HBM3e","141 GB","4.8 TB/s","—"],
      ["B200","HBM3e","180 GB","8 TB/s","2080 GB/s"],
      ["B300","HBM3e","288 GB","8 TB/s","—"],
      ["Rubin","HBM4","最高 288 GB","22 TB/s","3360 GB/s"]
    ]}/>
</card>
```

## 05 / 关键架构跃迁背后的设计动机

下面不再简单罗列硬件参数，而是从 workload 出发，分析为什么 NVIDIA 必须进行这些架构升级。

**第一次跃迁：Pascal → Volta — 从通用浮点运算到专用矩阵运算。** Pascal 已支持高速 FP16，但深度学习中大量计算实际上都是矩阵乘加；若仍用通用指令实现，就会产生大量指令调度、寄存器访问和数据搬运开销。神经网络的核心运算可抽象为 \(D = AB + C\)。传统 CUDA Core 主要执行标量 FMA，而 Tensor Core 将矩阵块的乘加作为专用硬件操作。示意图不代表具体物理电路布局。

**第二次跃迁：Volta → Ampere。** V100 已有 Tensor Core，但混合精度训练仍需软件解决数值范围、精度损失和训练稳定性问题。Ampere 引入 TF32 与 BF16，解决 AI 算法数值特性与硬件效率之间的矛盾。浮点格式位宽为 FP32(8/23)、TF32(8/10)、FP16(5/10)、BF16(8/7)、FP8 E4M3(4/3)、FP8 E5M2(5/2)、FP4 E2M1(2/1)；TF32 通常以 FP32 存储，FP4 实际量化还需缩放因子。

有效二进制精度由尾数位决定：\(\text{significant} = \text{mantissa} + 1\)。公式适用于正规有限浮点数，不包括非正规数及特殊值。

```dil
{@body const [fmt, setFmt] = DIL.useState("BF16")}
{@body const bits = {"FP32":[8,23],"TF32":[8,10],"FP16":[5,10],"BF16":[8,7],"FP8 E4M3":[4,3],"FP8 E5M2":[5,2],"FP4 E2M1":[2,1]}}
{@body const exp = bits[fmt][0]}
{@body const mant = bits[fmt][1]}
{@body const sig = mant + 1}
<card title="矩阵乘加与浮点格式" padding={4} gap={3}>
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
  <segmented options={["FP32","TF32","FP16","BF16","FP8 E4M3","FP8 E5M2","FP4 E2M1"]} value={fmt} onChange={setFmt}/>
  <text>当前格式 {fmt}：符号 1 位，指数 {exp} 位，尾数 {mant} 位，有效二进制精度 \({sig}\) 位。</text>
  <chart type="donut" height={160} legend series={[{name:"位宽分布", data:[1,exp,mant], tone:"info"}]}/>
  <svg viewBox="0 0 320 120" width={320} height={120} ariaLabel="Blackwell 双 Die 示意">
    <rect x={10} y={12} width={300} height={96} rx={12} tone="info"/>
    <rect x={42} y={34} width={90} height={56} rx={5} tone="success" fill/>
    <rect x={186} y={34} width={90} height={56} rx={5} tone="success" fill/>
    <line x1={132} y1={62} x2={186} y2={62} tone="warn" strokeWidth={3}/>
    <svg-text x={160} y={52} text="NV-HBI 10 TB/s" tone="warn" size="xs" anchor="middle"/>
  </svg>
  <caption tone="muted">Blackwell 双 Die 封装逻辑示意，非实际物理布局。</caption>
  <board direction="right" spacing={44} height={170} bordered fit>
    <node id="compute" title="计算层" icon="activity" accent tone="brand" width={140}>
      <text size="xs">Tensor Core · Transformer Engine</text>
    </node>
    <node id="memory" title="存储层" icon="sparkle" accent tone="info" width={140}>
      <text size="xs">HBM4 · KV Cache · 长上下文</text>
    </node>
    <node id="network" title="通信层" icon="settings" accent tone="success" width={140}>
      <text size="xs">NVLink 6 · NVSwitch · Scale-up/out</text>
    </node>
    <node id="system" title="系统层" icon="check" accent tone="warn" width={140}>
      <text size="xs">Vera CPU · 网络 · 供电 · 液冷</text>
    </node>
    <edge from="compute" to="memory" arrow="end"/>
    <edge from="memory" to="network" arrow="end"/>
    <edge from="network" to="system" arrow="end"/>
  </board>
</card>
```

**第三次跃迁：Ampere → Hopper。** 矩阵单元越来越快，但计算资源未必持续满载。Hopper 让数据搬运与计算解耦，通过 TMA 和异步矩阵乘法实现流水化执行。设每 Tile 的搬运时间 \(T_m\)、计算时间 \(T_c\)，处理 N 个 Tile：完全串行 \(T_{serial}=N(T_m+T_c)\)，理想流水线 \(T_{pipeline}=T_m+T_c+(N-1)\max(T_m,T_c)\)。两阶段耗时接近且 N 足够大时，理论加速比趋近于 2。Ampere 已支持异步拷贝，Hopper 进一步增强异步执行与硬件数据搬运能力；这也是 Warp Specialization、Producer-Consumer 与多级 Pipeline 的常见动机。

**第四次跃迁：Hopper → Blackwell → Rubin。** 单颗 Die 受曝光尺寸、制造良率与功耗密度约束；Blackwell 采用双 Die，通过 NV-HBI（10 TB/s）把两颗芯片组织成逻辑单 GPU。Rubin 的优化对象不再是一张卡，而是整个 AI Workload 的端到端执行：计算层（Tensor Core、Transformer Engine）、存储层（HBM4、KV Cache、长上下文）、通信层（NVLink 6、NVSwitch、Scale-up/Scale-out）、系统层（Vera CPU、网络、供电、液冷与调度）。

## 06 / 交互式 Roofline 性能分析

GPU 的理论算力不等于 Kernel 的实际性能。Roofline Model 用 \(I=FLOPs/Bytes\) 与 \(P_{attainable}=\min(P_{peak},B_{mem}I)\) 解释瓶颈。三款可选 GPU：V100(125 TFLOPS / 0.9 TB/s)、A100(312 / 2.039)、H100(989.4 / 3.35)。选择 GPU 会切换峰值与带宽，拖动算术强度可观察瓶颈从 Memory-bound 转向 Compute-bound。

```dil
{@body const [roofGpu, setRoofGpu] = DIL.useState("H100")}
{@body const [intensity, setIntensity] = DIL.useState(64)}
{@body const peak = roofGpu === "V100" ? 125 : roofGpu === "A100" ? 312 : 989.4}
{@body const bw = roofGpu === "V100" ? 0.9 : roofGpu === "A100" ? 2.039 : 3.35}
{@body const ridge = peak / bw}
{@body const perf = Math.min(peak, bw * intensity)}
{@body const bound = intensity < ridge ? "Memory-bound" : "Compute-bound"}
{@body const xs = [1,8,32,64,128,256,intensity].sort((a,b) => a-b)}
<card title="Roofline Simulator" padding={4} gap={3}>
  <segmented options={["V100","A100","H100"]} value={roofGpu} onChange={setRoofGpu}/>
  <slider min={1} max={400} value={intensity} onChange={setIntensity} label="Arithmetic Intensity" unit=" FLOP/Byte"/>
  <statRow items={[
    {label:"理论可达算力", value: perf.toFixed(1), unit:" TFLOPS", tone:"brand"},
    {label:"峰值算力利用上限", value: (perf / peak * 100).toFixed(1), unit:"%", tone:"success"},
    {label:"Roofline 转折点", value: ridge.toFixed(1), unit:" FLOP/Byte", tone:"info"}
  ]} columns={3}/>
  <chart type="line" height={170} legend categories={xs}
    series={[
      {name:"带宽屋顶", data: xs.map(x => Math.min(peak, bw * x)), tone:"info"},
      {name:"算力天花板", data: xs.map(() => peak), tone:"success"}
    ]}/>
  <chart type="scatter" height={140} series={[{name:"当前工作点", data:[perf], tone:"warn"}]}/>
  <text>当前瓶颈：{bound}。转折点 {ridge.toFixed(1)} 左侧为带宽受限区，右侧为计算受限区。</text>
  <button label="重置参数" variant="secondary" onClick={() => { setRoofGpu("H100"); setIntensity(64); }}/>
  <popover label="模型假设" title="口径说明" body="采用不计结构化稀疏的 FP16 Tensor Core 峰值算力；仅考虑 HBM 带宽与计算吞吐，不考虑 Cache、通信及指令调度开销。" tone="info"/>
</card>
```

当前 GPU 与算术强度由围栏内状态决定；算力增长速度可能快于带宽增长，越新的 GPU 越需要精心设计的数据复用策略。

## 07 / 交互式大模型显存计算器

权重占用 \(M_{weight}=N_{param}\cdot b/8\)，标准 GQA 的 KV Cache 占用 \(M_{KV}=2BLS h_{kv} d_h s\)。其中 B 是 Batch Size，L 是模型层数，S 是序列长度，s 是每个 KV 元素的字节数。模型参数量、精度（默认 FP8）、Batch Size、上下文长度、是否计入 KV Cache 与目标 GPU 全部参与计算。假设 80 层、8 个 KV Head、Head Dimension 为 128；忽略量化元数据、激活、Workspace、显存碎片及其他运行时开销，仅用于理论估算。

```dil
{@body const [params, setParams] = DIL.useState(70)}
{@body const [precision, setPrecision] = DIL.useState("FP8")}
{@body const [batch, setBatch] = DIL.useState(4)}
{@body const [ctx, setCtx] = DIL.useState(32768)}
{@body const [includeKV, setIncludeKV] = DIL.useState(true)}
{@body const [gpu, setGpu] = DIL.useState("H100 · 80 GB")}
{@body const bits = precision === "FP4" ? 4 : precision === "FP8" ? 8 : 16}
{@body const cap = gpu === "A100 · 80 GB" ? 80 : gpu === "H100 · 80 GB" ? 80 : gpu === "H200 · 141 GB" ? 141 : gpu === "B200 · 180 GB" ? 180 : gpu === "B300 · 288 GB" ? 288 : 288}
{@body const weight = params * bits / 8}
{@body const kv = includeKV ? 2 * batch * 80 * ctx * 8 * 128 * 2 / 1e9 : 0}
{@body const total = weight + kv}
{@body const ratio = total / cap * 100}
{@body const over = total > cap}
<card title="LLM Memory Estimator" padding={4} gap={3}>
  <slider min={7} max={500} value={params} onChange={setParams} label="模型参数量（十亿）"/>
  <segmented options={["BF16","FP8","FP4"]} value={precision} onChange={setPrecision}/>
  <stepper value={batch} min={1} max={64} onChange={setBatch} label="Batch Size"/>
  <select options={[4096,8192,32768,65536,131072]} value={ctx} onChange={setCtx} label="Context Length"/>
  <checkbox checked={includeKV} onChange={setIncludeKV} label="计入 BF16 KV Cache"/>
  <select options={["A100 · 80 GB","H100 · 80 GB","H200 · 141 GB","B200 · 180 GB","B300 · 288 GB","Rubin · 288 GB"]} value={gpu} onChange={setGpu} label="目标 GPU"/>
  <progress value={ratio} max={100} label="单卡显存需求 / 容量" tone={over ? "error" : "warn"} showValue/>
  <chart type="donut" height={160} legend series={[{name:"显存分配", data:[weight,Math.max(kv,0.001)], tone:"info"}]}/>
  <text tone={over ? "error" : "success"}>{over ? "超出单卡容量：需要更多显存或降低批量 / 精度" : "在单卡容量内"}</text>
  <text>权重 {weight.toFixed(1)} GB · KV {kv.toFixed(1)} GB · 合计 {total.toFixed(1)} GB · 容量 {cap} GB</text>
</card>
```

随着权重从 BF16 压缩至 FP8、FP4，KV Cache 在长上下文推理中的占比可能越来越大；H200、B300 等升级版本即使不换核心架构，增加显存容量依然很有价值。

## 08 / 从 CUDA 编程角度看硬件演进

三段代码分别对应标量 FMA、Warp-level MMA 与 TMA + WGMMA，说明编程模型如何从通用指令走向专用异步流水线；最后附一段带类型参数的 WMMA 片段。

```cpp
// Scalar FMA: one multiply-add per instruction
float acc = 0.0f;
for (int k = 0; k < K; ++k)
  acc += a[k] * b[k];
```

```cpp
#include <mma.h>
using namespace nvcuda;
wmma::fragment<wmma::matrix_a, 16, 16, 16, half, wmma::row_major> a;
wmma::fragment<wmma::matrix_b, 16, 16, 16, half, wmma::col_major> b;
wmma::fragment<wmma::accumulator, 16, 16, 16, float> c;
wmma::fill_fragment(c, 0.0f);
wmma::mma_sync(c, a, b, c);
```

```cpp
// TMA loads a tile, then WGMMA computes it asynchronously
cuda::memcpy_async(tile, global, shape, pipeline);
pipeline.commit();
wgmma.mma_async(accum, tile_a, tile_b);
pipeline.wait();
```

代码片段用于表达编程模型变化，并非完整可编译 Kernel。

## 09 / GPU 未来演进的技术路线

AI Workload 的模型规模、推理长度与并发数量增长，引出 FLOPS、Bandwidth、Latency 三类瓶颈；对策是低精度、HBM4/Cache 与 NVLink/NIC；最终汇合为 Hardware-Software Co-design——算法、算子、编译器、芯片、系统共同优化。

```dil
<card title="从 Workload 到系统协同" padding={4} gap={3}>
  <board direction="right" spacing={56} height={250} bordered fit>
    <node id="workload" title="AI Workload 变化" icon="sparkle" accent tone="brand" width={190}>
      <text size="sm">模型规模、推理长度、并发数量增长</text>
    </node>
    <node id="bottleneck" title="三类瓶颈" icon="activity" accent tone="info" width={190}>
      <text size="sm">FLOPS · Bandwidth · Latency</text>
    </node>
    <node id="response" title="三项对策" icon="settings" accent tone="success" width={190}>
      <text size="sm">低精度 · HBM4/Cache · NVLink/NIC</text>
    </node>
    <node id="codesign" title="Hardware-Software Co-design" icon="check" accent tone="warn" width={190}>
      <text size="sm">算法、算子、编译器、芯片、系统共同优化</text>
    </node>
    <edge from="workload" to="bottleneck" label="导致" arrow="end"/>
    <edge from="bottleneck" to="response" label="需要" arrow="end"/>
    <edge from="response" to="codesign" label="汇合" arrow="end"/>
  </board>
</card>
```

## 10 / 官方技术资料

1. [NVIDIA Developer Blog — AI](https://developer.nvidia.com/blog/category/ai/)：架构与 CUDA 官方技术文章。
2. [CUDA Zone](https://developer.nvidia.com/cuda-zone)：CUDA 开发资源与工具入口。
3. [CUDA Documentation](https://docs.nvidia.com/cuda/)：编程指南与 API 文档。
4. [NVIDIA Blackwell Architecture](https://developer.nvidia.com/nvidia-blackwell-architecture)：Blackwell 架构资料。
5. [NVIDIA Data Center Blog](https://developer.nvidia.com/blog/category/data-center/)：数据中心与网络技术资料。

## 本次智能 UI 能力展示汇总

从用户可见的能力来看，智能 UI 不仅仅支持 Markdown 排版，还可以构建具有一定交互能力的技术讲义。

1. 富文本与层级排版 ✓
2. 指标卡片与多列布局 ✓
3. 图片与横向轮播 ✓
4. 时间线 ✓
5. 结构化数据表格 ✓
6. 柱状图、折线图、环形图 ✓
7. 自定义矢量示意图 ✓
8. 数学公式及动态公式 ✓
9. 选项卡与下拉选择 ✓
10. 滑动条与数值输入 ✓
11. 单选框与复选框 ✓
12. 动态计算与状态联动 ✓
13. 代码展示与复制按钮 ✓
14. 弹出说明、图标及来源链接 ✓

14 / 14 能力已展示。对于 AI Infra 这种技术性较强的学习内容，最有价值的并不是卡片式排版，而是公式、架构图、代码和可操作的仿真实验能够出现在同一篇讲解中，并且动态联动。这比传统静态 Markdown 技术讲义有更大的学习价值。

> 内容为公开资料复现；规格沿用参考值，未逐项重新验证。
