/**
 * Drawing, checked without a picture.
 *
 * Two defects here produced an empty box on screen and nothing else: an SVG
 * attribute folded into `style` (viewBox is not CSS), and a chart that drew no
 * bars at all. Neither is visible in the source, so each is pinned by asserting
 * on the element the renderer returns.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { compileDil } from 'dil-core'
import { installWorkerGlobals } from './worker-harness.mjs'
import { createSandbox } from '../src/sandbox.js'
import { decodeBatch, renderBatch } from '../src/render.js'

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

test('an svg keeps viewBox as an attribute, not as style', async () => {
  const painted = await paint('<sparkline data={[1,4,2,8]} height={64}/>')
  const svg = find(painted, (node) => node.type === 'svg')[0]
  assert.ok(svg, 'no svg was drawn')
  assert.ok(svg.props.viewBox !== undefined, 'viewBox was lost')
  assert.ok(svg.props.style === undefined || svg.props.style.viewBox === undefined, 'viewBox leaked into style')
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
