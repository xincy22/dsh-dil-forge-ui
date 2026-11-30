# DIL 统一泳道图、多轨流水线与时序生命线示例

通过 `<board>` + `<lane>` + `<node>` + `<edge>` 一套声明式语法，无需手算坐标即可渲染跨泳道流程、多轨时间轴流水线与时序生命线。

## 1. 横向推理泳道（`direction="right"`）

```dil
<board direction="right" fit>
  <lane id="host" title="CPU / Host" subtitle="调度与编解码">
    <node id="prep" title="Tokenize"><caption tone="muted">分词 · 组批</caption></node>
    <node id="post" title="Detokenize"><caption tone="muted">流式输出</caption></node>
  </lane>
  <lane id="gpu" title="GPU / Compute" subtitle="Tensor Core" tone="brand">
    <node id="prefill" title="Prefill 预填充" tone="brand" accent><caption tone="muted">并行构建 KV Cache</caption></node>
    <node id="decode" title="Decode 自回归" tone="success" accent><caption tone="muted">逐 Token 生成</caption></node>
  </lane>
  <edge from="prep" to="prefill" label="Prompt"/>
  <edge from="prefill" to="decode" label="KV"/>
  <edge from="decode" to="post" label="Tokens"/>
</board>
```

## 2. 多轨硬件流水线（`layout="timeline"`）

```dil
<board layout="timeline" ticks={["t0","t1","t2","t3","t4","t5"]}
  regions={[{start:2, end:4, label:"计算与通信并行掩盖区间", tone:"warn"}]} fit>
  <lane id="compute" title="Compute 轨" subtitle="Tensor Core" tone="brand">
    <node id="f1" start={0} end={1.4} title="Forward L1" tone="brand"/>
    <node id="f2" start={1.5} end={3} title="Forward L2" tone="brand"/>
    <node id="b2" start={3.1} end={4.9} title="Backward L2" tone="info"/>
  </lane>
  <lane id="h2d" title="H2D 搬运轨" subtitle="DMA Copy" tone="success">
    <node id="w2" start={0.2} end={1.3} title="预取权重 L2" tone="success"/>
    <node id="w3" start={1.7} end={2.9} title="预取权重 L3" tone="success"/>
    <node id="ov" start={2.2} end={3.6} title="激活卸载" tone="muted"/>
  </lane>
  <lane id="comm" title="NCCL 通信轨" subtitle="NVLink" tone="warn">
    <node id="ar" start={2} end={4} title="AllReduce 梯度同步" tone="warn"/>
  </lane>
</board>
```

## 3. 时序生命线（`layout="sequence"`）

```dil
<board layout="sequence" fit>
  <lane id="client" title="Client"/>
  <lane id="gw" title="API Gateway" tone="brand"/>
  <lane id="gpu" title="GPU Worker" tone="success"/>
  <edge from="client" to="gw" label="1. POST /chat/completions"/>
  <edge from="gw" to="gw" label="鉴权 · 限流"/>
  <edge from="gw" to="gpu" label="2. 路由至空闲 NVL72 实例"/>
  <edge from="gpu" to="gw" dash="dashed" label="3. SSE Token 流（Prefill + Decode）"/>
  <edge from="gw" to="client" dash="dashed" label="4. 增量推送前端渲染"/>
</board>
```
