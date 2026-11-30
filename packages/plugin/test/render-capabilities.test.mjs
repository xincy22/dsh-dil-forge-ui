/**
 * Regression & capability tests for enhanced DIL rendering:
 * verbatim multi-line codeblock, full-axis/annotated charts, real SVG icons,
 * child-capable carousel, interactive tabs, separated slider marks, clean
 * popover, pill washes, overflow/segmented progress, timeline badges, row kv.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { compileDil } from 'dil-core'
import { installWorkerGlobals } from './worker-harness.mjs'
import { createSandbox } from '../src/sandbox.js'
import { decodeBatch, renderBatch } from 'dil-core/render'

const H = (type, props, ...children) => ({
  type,
  props: props === null || props === undefined ? {} : props,
  children: children.flat(Infinity),
})

async function paint(source) {
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const { RUNNER_SOURCE } = await import('../src/generated/runner-source.js')
    const compiled = compileDil(source)
    assert.deepEqual(compiled.diagnostics, [], 'unexpected diagnostics: ' + JSON.stringify(compiled.diagnostics))
    const batches = []
    const channel = createSandbox({ source: RUNNER_SOURCE, onMessage: (m) => { batches.push(m) } })
    assert.ok(channel !== null)
    channel.post({ t: 'program', code: compiled.code, constants: compiled.constants })
    await new Promise((resolve) => setTimeout(resolve, 25))
    const batch = batches.find((m) => m.firstRender === true)
    assert.ok(batch)
    const nodes = new Map()
    decodeBatch(batch, nodes)
    return renderBatch({ ops: [], strings: [] }, { h: H, nodes }).element
  } finally {
    dispose()
  }
}

function find(nodes, predicate, out = []) {
  if (Array.isArray(nodes)) { for (const node of nodes) find(node, predicate, out); return out }
  if (nodes === null || nodes === undefined || typeof nodes !== 'object') return out
  if (predicate(nodes)) out.push(nodes)
  find(nodes.children, predicate, out)
  return out
}

function textAll(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textAll).join('')
  if (node === null || node === undefined || typeof node !== 'object') return ''
  return textAll(node.children)
}

test('codeblock preserves newlines, angle brackets and braces verbatim', async () => {
  const src = [
    '<codeblock language="cpp" copy highlight>',
    '#include <mma.h>',
    'using namespace nvcuda;',
    'for (int k = 0; k < K; ++k) {',
    '    acc = fmaf(a, b, acc);',
    '}',
    '</codeblock>',
  ].join('\n')
  const painted = await paint(src)
  const code = find(painted, (n) => n.type === 'code')[0]
  assert.ok(code)
  const full = textAll(code)
  assert.ok(full.includes('\n'), 'newlines were collapsed')
  assert.ok(full.includes('#include <mma.h>'), 'angle brackets were eaten')
  assert.ok(full.includes('k < K'), 'less-than operator was eaten')
  const keywords = find(code, (n) => String(n.props.className || '').includes('dil-code-keyword')).map(textAll)
  assert.ok(keywords.includes('#include'), '#include should highlight as keyword in C++')
  assert.ok(keywords.includes('using'))
})

test('chart renders axes, ticks, categories, data labels, numeric annotations and donut center', async () => {
  const bar = await paint(
    '<chart type="bar" unit="亿" labels legend categories={["P100","Rubin"]} series={[{name:"晶体管", data:[153,3360], tone:"brand"}]}/>',
  )
  const texts = find(bar, (n) => n.type === 'text').map(textAll)
  assert.ok(texts.some((t) => t.includes('亿')), 'missing unit')
  assert.ok(texts.includes('P100') && texts.includes('Rubin'), 'missing categories')
  assert.ok(texts.includes('153') && texts.includes('3360'), 'missing value labels')
  assert.ok(find(bar, (n) => String(n.props.className || '').includes('dil-chart-swatch')).length === 1)

  const roof = await paint(
    '<chart type="line" xType="numeric" xMin={0} xMax={400} max={989.4} xLabel="Intensity" '
    + 'series={[{name:"Roof", data:[[0,0],[295.3,989.4],[400,989.4]], tone:"success"}]} '
    + 'annotations={[{type:"region",x1:295.3,x2:400,tone:"success"},{type:"line",x:295.3,dashed:true},{type:"point",x:64,y:214.4,tone:"warn",dropLine:true}]}/>',
  )
  assert.ok(find(roof, (n) => String(n.props.className || '').includes('dil-chart-region')).length === 1)
  assert.ok(find(roof, (n) => String(n.props.className || '').includes('dil-chart-marker')).length === 1)
  assert.ok(find(roof, (n) => String(n.props.className || '').includes('dil-chart-refline')).length >= 2)

  const donut = await paint(
    '<chart type="donut" centerLabel="112.9" centerSub="GB" legend series={[{name:"权重", data:[70], tone:"info"},{name:"KV", data:[42.9], tone:"success"}]}/>',
  )
  const arcs = find(donut, (n) => String(n.props.className || '').includes('dil-chart-arc'))
  assert.equal(arcs.length, 2)
  assert.match(String(arcs[0].props.transform || ''), /rotate\(-90/)
  assert.equal(arcs[0].props.style.stroke, 'var(--dil-accent-info, var(--dil-badge-info))')
  assert.equal(arcs[1].props.style.stroke, 'var(--dil-accent-success, var(--dil-badge-success))')
  const donutTexts = find(donut, (n) => n.type === 'text').map(textAll)
  assert.ok(donutTexts.includes('112.9') && donutTexts.includes('GB'))
})

test('slider marks render as separate span elements for both boolean and array', async () => {
  const two = await paint('<slider min={1} max={400} value={64} marks/>')
  const marksWrap = find(two, (n) => String(n.props.className || '').includes('dil-slider-marks'))[0]
  assert.ok(marksWrap)
  assert.equal(marksWrap.children.filter((c) => c && c.type === 'span').length, 2)

  const five = await paint('<slider min={1} max={400} value={64} marks={[1,100,200,300,400]}/>')
  const marksFive = find(five, (n) => String(n.props.className || '').includes('dil-slider-marks'))[0]
  assert.deepEqual(marksFive.children.map(textAll), ['1', '100', '200', '300', '400'])
})

test('tabs render interactive tab buttons and switch active panel', async () => {
  const painted = await paint(
    '{@body const [tab, setTab] = DIL.useState("b")}\n'
    + '<tabs value={tab} onChange={setTab} variant="segmented"><tab id="a" label="A"><text>one</text></tab><tab id="b" label="B"><text>two</text></tab></tabs>',
  )
  const buttons = find(painted, (n) => n.type === 'button' && n.props.role === 'tab')
  assert.equal(buttons.length, 2)
  assert.equal(buttons[0].props['aria-selected'], false)
  assert.equal(buttons[1].props['aria-selected'], true)
  assert.equal(textAll(find(painted, (n) => n.props.role === 'tabpanel')[0]), 'two')
})

test('popover avoids outer tone fill and supports icon variant and right alignment', async () => {
  const painted = await paint('<popover label="i" title="Info" body="Detail" variant="icon" align="end" tone="info"/>')
  const details = find(painted, (n) => n.type === 'details')[0]
  assert.ok(details)
  assert.doesNotMatch(details.props.className, /dil-fill-/)
  assert.match(details.props.className, /dil-popover-end/)
  const summary = find(details, (n) => n.type === 'summary')[0]
  assert.match(summary.props.className, /dil-popover-icon/)
})

test('progress preserves overflow percentage and renders proportional segments', async () => {
  const over = await paint('<progress value={141.2} max={100} label="VRAM" tone="error" showValue/>')
  assert.equal(textAll(find(over, (n) => String(n.props.className || '').includes('dil-progress-value'))[0]), '141.2%')
  const bar = find(over, (n) => String(n.props.className || '').includes('dil-progress-bar'))[0]
  assert.equal(bar.props.style.width, '100.00%')

  const seg = await paint('<progress max={32} label="FP32" valueLabel="32 bits" segments={[{value:1,tone:"error"},{value:8,label:"8",tone:"info"},{value:23,label:"23",tone:"success"}]}/>')
  const segs = find(seg, (n) => /\bdil-progress-segment\b/.test(String(n.props.className || '')))
  assert.equal(segs.length, 3)
  assert.equal(textAll(segs[1]), '8')
})

test('icon renders inline svg, carousel accepts child slides, timeline renders item badges and kv supports row layout', async () => {
  const painted = await paint([
    '<box>',
    '  <icon name="cpu" size="lg" tone="brand"/>',
    '  <carousel label="cards"><box><text>slide 1</text></box><box><text>slide 2</text></box></carousel>',
    '  <timeline numbered connector items={[{time:"2026",title:"Rubin",badge:"新一代架构",badgeTone:"success"}]}/>',
    '  <kv layout="row" divided items={[{label:"计算层",description:"Tensor Core",icon:"cpu"}]}/>',
    '  <pill size="sm" tone="success">标签</pill>',
    '</box>',
  ].join('\n'))
  assert.ok(find(painted, (n) => n.type === 'svg' && String(n.props.className || '').includes('dil-icon-svg')).length >= 2)
  assert.equal(find(painted, (n) => String(n.props.className || '').includes('dil-carousel-slide')).length, 2)
  const pills = find(painted, (n) => String(n.props.className || '').includes('dil-pill'))
  assert.equal(pills.length, 2)
  assert.match(pills[0].props.className, /dil-badge-tone-success/)
  assert.ok(find(painted, (n) => String(n.props.className || '').includes('dil-kv-horizontal')).length === 1)
})

test('SVG numeric string attributes coerce cleanly without diagnostics and fillOpacity resolves tone fill', async () => {
  const doc = [
    '<svg viewBox="0 0 720 120">',
    '  <line x1="0" y1="24" x2="700" y2="24" tone="neutral" strokeWidth="2"/>',
    '  <circle cx="170" cy="24" r="4" tone="brand" fillOpacity="1"/>',
    '  <rect x="150" y="46" width="140" height="58" rx="8" tone="brand" fillOpacity="0.10" stroke="brand" strokeWidth="1"/>',
    '  <svg-text x="220" y="66" text="Kepler" size="11" anchor="middle"/>',
    '</svg>',
  ].join('\n')
  const compiled = compileDil(doc)
  assert.deepEqual(compiled.diagnostics, [])
  const painted = await paint(doc)
  const rect = find(painted, (n) => n.type === 'rect')[0]
  assert.equal(rect.props.x, 150)
  assert.equal(rect.props.width, 140)
  assert.equal(rect.props.style.fill, 'var(--dil-accent-brand)')
  const circle = find(painted, (n) => n.type === 'circle')[0]
  assert.equal(circle.props.cx, 170)
  assert.equal(circle.props.r, 4)
  assert.equal(circle.props.style.fill, 'var(--dil-accent-brand)')
  const text = find(painted, (n) => n.type === 'text')[0]
  assert.equal(text.props.x, 220)
  assert.equal(text.props.style.fontSize, '11px')
})

test('chart supports yLog logarithmic axis and progress clamps segment sum to 100%', async () => {
  const logDoc = '<chart type="line" height={220} unit="GB/s" smooth={true} yLog={true} categories={["P100","A100","Rubin"]} series={[{name:"BW", data:[732,2039,19200], tone:"brand"}]}/>'
  assert.deepEqual(compileDil(logDoc).diagnostics, [])
  const logChart = await paint(logDoc)
  const tickTexts = find(logChart, (n) => n.type === 'text' && String(n.props.className || '').includes('dil-chart-tick')).map(textAll)
  assert.ok(tickTexts.some((t) => t.includes('1000')) && tickTexts.some((t) => t.includes('10000')))

  const segDoc = '<progress size="lg" max={576} label="GPU" segments={[{value:4,label:"DGX-1",tone:"muted"},{value:72,label:"GB200 NVL72",tone:"brand"},{value:576,label:"NVL576",tone:"error"}]}/>'
  const painted = await paint(segDoc)
  const segs = find(painted, (n) => /\bdil-progress-segment\b/.test(String(n.props.className || '')))
  const totalPct = segs.reduce((sum, s) => sum + parseFloat(s.props.style.width), 0)
  assert.ok(totalPct <= 100.1, 'segment widths must not overflow 100%: ' + totalPct)
  assert.equal(textAll(segs[0]), '', 'tiny sliver must not crush inline label text')
  assert.equal(textAll(segs[2]), 'NVL576', 'wide segment keeps inline label')
  assert.equal(find(painted, (n) => String(n.props.className || '').split(/\s+/).includes('dil-progress-legend')).length, 1, 'auto legend renders when a segment label cannot fit inline')
})

test('board mounts a direct svg child as a skeleton backdrop behind pinned DIL nodes', async () => {
  const doc = [
    '<board fit padding={3}>',
    '  <svg viewBox="0 0 700 320">',
    '    <path d="M350 280 C350 200 350 180 350 130" stroke="muted" strokeWidth={6} fill="none"/>',
    '  </svg>',
    '  <node id="root" x={245} y={215} width={210} title="Root">',
    '    <badge tone="brand">DIL Node</badge>',
    '  </node>',
    '</board>',
  ].join('\n')
  assert.deepEqual(compileDil(doc).diagnostics, [])
  const painted = await paint(doc)
  const canvas = find(painted, (n) => String(n.props.className || '').includes('dil-board-canvas'))[0]
  assert.ok(canvas.props.style.width >= 700 && canvas.props.style.height >= 320)
  const backdrop = find(painted, (n) => String(n.props.className || '').includes('dil-board-backdrop'))[0]
  assert.ok(backdrop, 'missing dil-board-backdrop layer')
  assert.ok(find(backdrop, (n) => n.type === 'svg').length === 1)
  assert.ok(textAll(painted).includes('DIL Node'))
})

test('timeline defaults to numbered rail with date alias and rich nested DIL stage children', async () => {
  const compactDoc = '<timeline items={[{date:"2016 · Pascal", title:"HBM2", body:"732 GB/s"}]}/>'
  assert.deepEqual(compileDil(compactDoc).diagnostics, [])
  const compact = await paint(compactDoc)
  const root = find(compact, (n) => String(n.props.className || '').split(/\s+/).includes('dil-timeline'))[0]
  assert.ok(root.props.className.includes('dil-timeline-numbered'), 'numbered rail enabled by default')
  assert.ok(root.props.className.includes('dil-timeline-connector'), 'vertical rail enabled by default')
  assert.ok(textAll(compact).includes('2016 · Pascal'), 'date fallback renders as time stamp')

  const richDoc = [
    '<timeline>',
    '  <item time="2017 · Volta" title="Tensor Core" badge="12x" badgeTone="brand">',
    '    首次引入 <bold>Tensor Core</bold> 并支持 \\(4\\times 4\\) 矩阵乘加。',
    '    <statRow items={[{label:"FP16", value:"125", unit:"TFLOPS"}]}/>',
    '  </item>',
    '</timeline>',
  ].join('\n')
  assert.deepEqual(compileDil(richDoc).diagnostics, [])
  const rich = await paint(richDoc)
  assert.equal(find(rich, (n) => String(n.props.className || '').includes('dil-timeline-content')).length, 1)
  assert.equal(find(rich, (n) => String(n.props.className || '').includes('dil-timeline-note')).length, 1, 'inline text+bold+math grouped into one flowing paragraph')
  assert.equal(find(rich, (n) => String(n.props.className || '').split(/\s+/).includes('dil-stat')).length, 1, 'nested DIL component renders inside timeline stage')
  assert.ok(textAll(rich).includes('Tensor Core') && textAll(rich).includes('125'))
})

test('board direction down branching renders centered non-negative nodes with padding inset', async () => {
  const doc = [
    '<board direction="down" fit>',
    '  <node id="pascal" title="Pascal (2016)"><text>HBM2</text></node>',
    '  <node id="volta" title="Volta (2017 · 数据中心)"><text>Tensor Core</text></node>',
    '  <node id="turing" title="Turing (2018 · 图形与推理)"><text>RT Core</text></node>',
    '  <node id="ampere" title="Ampere (2020)"><text>TF32 + MIG</text></node>',
    '  <edge from="pascal" to="volta"/>',
    '  <edge from="pascal" to="turing"/>',
    '  <edge from="volta" to="ampere"/>',
    '  <edge from="turing" to="ampere"/>',
    '</board>',
  ].join('\n')
  assert.deepEqual(compileDil(doc).diagnostics, [])
  const painted = await paint(doc)
  const inners = find(painted, (n) => String(n.props.className || '').includes('dil-board-node-inner'))
  assert.equal(inners.length, 4)
  for (const inner of inners) {
    assert.ok(parseFloat(inner.props.style.left) >= 16, 'node left must include padding inset and never be negative: ' + inner.props.style.left)
    assert.ok(parseFloat(inner.props.style.top) >= 16, 'node top must include padding inset: ' + inner.props.style.top)
  }
})

test('kv layout row promotes icon/long-prose value items to layer copy so labels never crush vertically', async () => {
  const doc = [
    '<kv layout="row" divided items={[',
    '  {icon:"layers", label:"Scale-Up 域边界", value:"Tensor Parallelism (TP) 每次前向/反向均触发 AllReduce，必须严格限制在单机 NVLink / NVSwitch 或 NVL72 域内。"},',
    '  {icon:"sliders", label:"nvidia-smi topo -m", value:"优先保证同任务 GPU 位于 NV# 或 PIX 路径。"}',
    ']}/>',
  ].join('\n')
  assert.deepEqual(compileDil(doc).diagnostics, [])
  const painted = await paint(doc)
  assert.equal(find(painted, (n) => String(n.props.className || '').includes('dil-kv-layer')).length, 2, 'long icon-led rows promote to stacked layer copy')
  assert.equal(find(painted, (n) => String(n.props.className || '').includes('dil-kv-desc')).length, 2)

  const shortDoc = '<kv layout="row" divided items={[{label:"年份", value:"2006-2012"},{label:"显存", value:"70.0 GB", swatch:"brand"}]}/>'
  const shortPainted = await paint(shortDoc)
  assert.equal(find(shortPainted, (n) => String(n.props.className || '').includes('dil-kv-layer')).length, 0, 'short metric pairs keep side-by-side horizontal layout')
})

test('board supports horizontal/vertical swimlanes, timeline multi-track, sequence lifelines, and edge labels', async () => {
  const swimDoc = [
    '<board direction="right" fit>',
    '  <lane id="host" title="CPU / Host" subtitle="调度">',
    '    <node id="prep" title="Tokenize"/>',
    '    <node id="post" title="Detokenize"/>',
    '  </lane>',
    '  <lane id="gpu" title="GPU" tone="brand">',
    '    <node id="prefill" title="Prefill"/>',
    '  </lane>',
    '  <edge from="prep" to="prefill" label="H2D"/>',
    '  <edge from="prefill" to="post" label="D2H"/>',
    '</board>',
  ].join('\n')
  assert.deepEqual(compileDil(swimDoc).diagnostics, [])
  const swim = await paint(swimDoc)
  assert.equal(find(swim, (n) => String(n.props.className || '').split(/\s+/).includes('dil-lane')).length, 2)
  assert.equal(find(swim, (n) => String(n.props.className || '').split(/\s+/).includes('dil-edge-label')).length, 2)
  assert.ok(textAll(swim).includes('H2D') && textAll(swim).includes('CPU / Host'))

  const tlDoc = [
    '<board layout="timeline" ticks={["t0","t1","t2","t3","t4"]} regions={[{start:1, end:3, label:"并行掩盖", tone:"warn"}]} fit>',
    '  <lane id="c" title="Compute" tone="brand">',
    '    <node id="f1" start={0} end={2} title="Forward"/>',
    '    <node id="b1" start={1.5} end={3.5} title="Backward"/>',
    '  </lane>',
    '  <lane id="n" title="NCCL" tone="warn">',
    '    <node id="ar" start={1} end={3} title="AllReduce"/>',
    '  </lane>',
    '</board>',
  ].join('\n')
  assert.deepEqual(compileDil(tlDoc).diagnostics, [])
  const tl = await paint(tlDoc)
  assert.equal(find(tl, (n) => String(n.props.className || '').split(/\s+/).includes('dil-board-bar')).length, 3)
  assert.equal(find(tl, (n) => String(n.props.className || '').split(/\s+/).includes('dil-board-tick')).length, 5)
  assert.equal(find(tl, (n) => String(n.props.className || '').split(/\s+/).includes('dil-board-region')).length, 1)
  assert.ok(textAll(tl).includes('并行掩盖'))

  const seqDoc = [
    '<board layout="sequence" fit>',
    '  <lane id="c" title="Client"/>',
    '  <lane id="g" title="Gateway" tone="brand"/>',
    '  <lane id="w" title="GPU Worker" tone="success"/>',
    '  <edge from="c" to="g" label="POST /chat"/>',
    '  <edge from="g" to="w" label="Dispatch"/>',
    '  <edge from="w" to="g" dash="dashed" label="SSE"/>',
    '</board>',
  ].join('\n')
  assert.deepEqual(compileDil(seqDoc).diagnostics, [])
  const seq = await paint(seqDoc)
  assert.equal(find(seq, (n) => String(n.props.className || '').split(/\s+/).includes('dil-seq-actor')).length, 3)
  assert.equal(find(seq, (n) => String(n.props.className || '').split(/\s+/).includes('dil-seq-lifeline')).length, 3)
  assert.equal(find(seq, (n) => String(n.props.className || '').split(/\s+/).includes('dil-edge-label')).length, 3)
  assert.ok(textAll(seq).includes('POST /chat') && textAll(seq).includes('GPU Worker'))
})
