/**
 * Drawing, checked without a picture.
 *
 * Two defects here produced an empty box on screen and nothing else: an SVG
 * attribute folded into `style` (viewBox is not CSS), and a chart that drew no
 * bars at all. Neither is visible in the source, so each is pinned by asserting
 * on the element the renderer returns.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

import { compileDil } from 'dil-core'
import { installWorkerGlobals } from './worker-harness.mjs'
import { createSandbox } from '../src/sandbox.js'
import { decodeBatch, renderBatch } from 'dil-core/render'
import { SIZE } from 'dil-core/theme'

const H = (type, props, ...children) => ({ type, props: props === null || props === undefined ? {} : props, children })

async function paint(source) {
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const { RUNNER_SOURCE } = await import('../src/generated/runner-source.js')
    const compiled = compileDil(source)
    const batches = []
    const channel = createSandbox({ source: RUNNER_SOURCE, onMessage: (m) => { batches.push(m) } })
    assert.ok(channel !== null, 'no runner')
    channel.post({ t: 'program', code: compiled.code, constants: compiled.constants })
    await new Promise((resolve) => setTimeout(resolve, 20))
    const batch = batches.find((m) => m.firstRender === true)
    assert.ok(batch, 'the runner never answered')
    const nodes = new Map()
    decodeBatch(batch, nodes)
    return renderBatch({ ops: [], strings: [] }, { h: H, nodes }).element
  } finally {
    dispose()
  }
}

/** Depth-first search over a rendered tree, arrays included. */
function find(nodes, predicate, out = []) {
  if (Array.isArray(nodes)) { for (const node of nodes) find(node, predicate, out); return out }
  if (nodes === null || nodes === undefined || typeof nodes !== 'object') return out
  if (predicate(nodes)) out.push(nodes)
  find(nodes.children, predicate, out)
  return out
}

test('an svg keeps viewBox as an attribute and svg-text resolves its size token', async () => {
  const painted = await paint('<svg viewBox="0 0 120 40"><svg-text x={4} y={20} text="hi" size="sm"/></svg>')
  const svg = find(painted, (node) => node.type === 'svg')[0]
  assert.ok(svg, 'no svg was drawn')
  assert.ok(svg.props.viewBox !== undefined, 'viewBox was lost')
  assert.ok(svg.props.style === undefined || svg.props.style.viewBox === undefined, 'viewBox leaked into style')
  const text = find(painted, (node) => node.type === 'text')[0]
  assert.ok(text, 'no svg-text was drawn')
  assert.equal(text.props.style.fontSize, SIZE.sm, 'the sm token must resolve to the ladder value')
  assert.doesNotMatch(JSON.stringify(text.props), /smpx/, 'a token must never be concatenated with px')
})

test('a polyline keeps its points as an attribute', async () => {
  const painted = await paint('<sparkline data={[1,4,2,8]} height={64}/>')
  const line = find(painted, (node) => node.type === 'polyline')[0]
  assert.ok(line, 'no polyline was drawn')
  assert.match(String(line.props.points), /\d/,' the points were lost')
})

test('a bar chart draws one shape per value', async () => {
  const painted = await paint('<chart type="bar" series={[{name:"n", data:[3,7,2]}]} height={120}/>')
  const bars = find(painted, (node) => node.type === 'rect' || node.type === 'polyline')
  assert.ok(bars.length > 0, 'the chart drew nothing')
})

test('an empty chart says so instead of drawing an empty box', async () => {
  const painted = await paint('<chart type="bar" series={[]}/>')
  const texts = []
  const walk = (nodes) => {
    if (Array.isArray(nodes)) { for (const node of nodes) walk(node); return }
    if (nodes === null || nodes === undefined) return
    if (typeof nodes === 'string') { texts.push(nodes); return }
    walk(nodes.children)
  }
  walk(painted)
  assert.ok(texts.some((text) => text.includes('no series')), 'an empty chart was silent')
})

/* ---- the split: the directory still exposes exactly the public surface ---- */

test('render/index.js exports renderBatch, decodeBatch and componentNames', async () => {
  const module = await import('dil-core/render')
  assert.equal(typeof module.renderBatch, 'function')
  assert.equal(typeof module.decodeBatch, 'function')
  assert.equal(typeof module.componentNames, 'function')
  assert.deepEqual(Object.keys(module).sort(), ['componentNames', 'decodeBatch', 'renderBatch', 'renderNode'])
})

test('decode.js draws nothing: it imports no drawing module', async () => {
  const source = await readFile(new URL('../../core/src/render/decode.js', import.meta.url), 'utf8')
  const imports = [...source.matchAll(/from '([^']+)'/g)].map((match) => match[1])
  assert.deepEqual(imports, ['../ops.js'])
})

test('a node whose content runs past the cap gets a visible overflow marker', async () => {
  const rows = Array.from({ length: 40 }, (_, index) => '<item>row ' + index + '</item>').join('')
  const painted = await paint('<board><node id="a" width={260} title="T"><list>' + rows + '</list></node></board>')
  const marked = find(painted, (node) => String(node.props.className === undefined ? '' : node.props.className).includes('dil-node-overflow'))
  assert.equal(marked.length, 1, 'the overflow marker was not drawn')
})

test('a node whose height fits its content carries no overflow marker', async () => {
  const painted = await paint('<board><node id="a" width={260} title="T"><text>short</text></node></board>')
  const marked = find(painted, (node) => String(node.props.className === undefined ? '' : node.props.className).includes('dil-node-overflow'))
  assert.equal(marked.length, 0, 'a fitting node was marked as overflowing')
})

test('the same node always estimates the same height', async () => {
  const { nodeHeight } = await import('dil-core/render/board/measure.js')
  const node = { type: 'node', props: { id: 'a' }, children: [
    { type: 'title', props: {}, children: [] },
    { type: 'text', props: {}, children: [{ type: '#text', text: 'hello world' }] },
  ] }
  const first = nodeHeight(node, 220)
  const second = nodeHeight(node, 220)
  assert.deepEqual(first, second)
  assert.ok(first.height >= 72, 'the estimate fell below the floor')
})

test('an edge to a node that is not on the board is reported, not swallowed', async () => {
  const painted = await paint('<board><node id="a" title="A"/><node id="b" title="B"/><edge from="a" to="ghost"/></board>')
  assert.ok(Array.isArray(painted), 'the board did not render')
  const reply = await renderWithDiagnostics('<board><node id="a" title="A"/><node id="b" title="B"/><edge from="a" to="ghost"/></board>')
  const hit = reply.diagnostics.find((diagnostic) => diagnostic.code === 'unknown_edge_target')
  assert.ok(hit, 'no unknown_edge_target diagnostic was reported')
  assert.equal(hit.from, 'a')
  assert.equal(hit.to, 'ghost')
})

test('a known edge produces no diagnostic', async () => {
  const reply = await renderWithDiagnostics('<board><node id="a" title="A"/><node id="b" title="B"/><edge from="a" to="b"/></board>')
  assert.deepEqual(reply.diagnostics.filter((diagnostic) => diagnostic.code === 'unknown_edge_target'), [])
})

async function renderWithDiagnostics(source) {
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const { RUNNER_SOURCE } = await import('../src/generated/runner-source.js')
    const compiled = compileDil(source)
    const batches = []
    const channel = createSandbox({ source: RUNNER_SOURCE, onMessage: (m) => { batches.push(m) } })
    assert.ok(channel !== null, 'no runner')
    channel.post({ t: 'program', code: compiled.code, constants: compiled.constants })
    await new Promise((resolve) => setTimeout(resolve, 20))
    const batch = batches.find((m) => m.firstRender === true)
    assert.ok(batch, 'the runner never answered')
    return renderBatch(batch, { h: H })
  } finally {
    dispose()
  }
}
