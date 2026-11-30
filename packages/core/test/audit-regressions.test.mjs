/**
 * Regression tests for the full-repository audit across compiler, sandbox,
 * runtime reconciler, board layout, and renderer security/component edge cases.
 */
import assert from 'node:assert/strict'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

import { compileDil, buildComposites } from '../src/index.js'
import { createDilRuntime } from '../src/runtime.js'
import { decodeBatch, renderBatch } from '../src/render/index.js'
import { layoutBoard, layoutTimeline, routeEdge } from '../src/layout.js'
import { workerSource } from '../src/worker.js'
import { moduleSource } from '../../../scripts/flatten-runner.mjs'

const here = dirname(fileURLToPath(import.meta.url))

const H = (type, props, ...children) => ({ type, props: props ?? {}, children })

function paint(source) {
  const compiled = compileDil(source)
  const runtime = createDilRuntime({ catalog: buildComposites })
  const batch = runtime.loadProgram({ code: compiled.code, constants: compiled.constants })
  assert.equal(batch.ok, true, 'program failed: ' + JSON.stringify(batch.error))
  const nodes = new Map()
  decodeBatch(batch, nodes)
  const res = renderBatch({ ops: [], strings: [] }, { h: H, nodes, diagnostics: compiled.diagnostics, source })
  return { compiled, batch, nodes, element: res.element }
}

function walkElements(node, visit) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) { for (const item of node) walkElements(item, visit); return }
  visit(node)
  if (Array.isArray(node.children)) {
    for (const child of node.children) walkElements(child, visit)
  }
}

test('worker sandbox hides internal closures and shadows prototype-inherited APIs', async () => {
  const names = ['scan', 'catalog', 'parse', 'emit', 'composite', 'ops', 'runtime']
  const state = { seen: new Set(), out: [] }
  const deps = {}
  for (const name of names) deps[name] = await moduleSource(resolve(here, '..', 'src', name), state)
  const source = workerSource(deps)

  const sent = []
  const msgListeners = []
  const proto = {
    fetch() { return 'leaked-fetch' },
    importScripts() { return 'leaked-import' },
    postMessage(m) { sent.push(m) },
    addEventListener(type, fn) { if (type === 'message') msgListeners.push(fn) },
  }
  const scope = Object.create(proto)
  scope.self = scope
  scope.globalThis = scope
  scope.WorkerGlobalScope = function WorkerGlobalScope() {}
  scope.console = console

  runInNewContext(source, scope)

  // Lockdown ran immediately on boot; messaging & prototype APIs are unreachable.
  assert.equal(scope.fetch, undefined)
  assert.equal(scope.importScripts, undefined)
  assert.equal(scope.postMessage, undefined)
  assert.equal(scope.onmessage, undefined)
  assert.equal(msgListeners.length, 1)

  const compiled = compileDil([
    '{@body const leakFetch = typeof fetch}',
    '{@body const leakPost = typeof __dilPost}',
    '{@body const leakRt = typeof __dilRuntime}',
    '{@body const leakFn = typeof self.Function}',
    '<text>{leakFetch + ":" + leakPost + ":" + leakRt + ":" + leakFn}</text>',
  ].join('\n'))
  msgListeners[0]({ data: { t: 'program', nonce: 1, code: compiled.code, constants: compiled.constants } })
  const batch = sent.find((m) => m.t === 'batch')
  assert.ok(batch && batch.ok === true)
  assert.ok(batch.strings.includes('undefined:undefined:undefined:undefined'))
})

test('compiler handles Object.prototype names, literal <, backslashes, intraword _, // comments, and JSON codeblock', () => {
  // Object.prototype tag name must not crash catalog lookup
  const protoDoc = compileDil('<toString foo="bar"/>')
  assert.ok(protoDoc.diagnostics.some((d) => d.code === 'unknown_component' && d.component === 'toString'))

  // Literal `< 10ms`, backslash preservation, and intraword underscores
  const textDoc = paint('<text>latency < 10ms in my_var_name path C:\\temp\\a</text>')
  const joined = JSON.stringify(textDoc.element)
  assert.ok(joined.includes('< 10ms'))
  assert.ok(joined.includes('my_var_name'))
  assert.ok(joined.includes('C:\\\\temp\\\\a'))

  // Multi-line JSON body inside codeblock stays literal text, not a JS expression
  const codeDoc = paint('<codeblock language="json">{"a": 1,\n"b": 2}</codeblock>')
  const codeText = JSON.stringify(codeDoc.element)
  assert.ok(codeText.includes('\\"a\\": 1'))

  // Trailing // comment inside multi-line expression & statement + useReducer state key + multi-declarator
  const exprDoc = paint([
    '{@body const a = 2, b = 3}',
    '{@body const [count, inc] = DIL.useReducer((s, d) => s + d, a + b)}',
    '{@body const derived = count * 10 // note',
    '}',
    '<text>{derived // inline note',
    '}</text>',
  ].join('\n'))
  assert.ok(JSON.stringify(exprDoc.element).includes('50'))
})

test('runtime keyed reconciler preserves exact child order after removals and insertions', () => {
  const code = `
DIL.render(__dil.jsx(() => {
  const [items, setItems] = DIL.useState(["A", "B", "C"], { key: "items" });
  return __dil.jsx("box", null,
    __dil.jsx("button", { label: "swap", onClick: () => setItems(["C", "D", "A"]) }),
    __dil.jsx("list", null, ...items.map((x) => __dil.jsx("item", { key: x }, x)))
  );
}, { key: "body:1" }));`
  const runtime = createDilRuntime({ catalog: buildComposites })
  const first = runtime.loadProgram({ code, constants: {} })
  assert.equal(first.ok, true)
  const nodes = new Map()
  const handlers = new Map()
  decodeBatch(first, nodes, { onHandler: (id) => { const fn = () => id; handlers.set(id, fn); return fn } })
  const handlerId = [...handlers.keys()][0]
  assert.ok(handlerId !== undefined)

  const second = runtime.dispatch({ handler: handlerId, args: [] })
  assert.equal(second.ok, true)
  decodeBatch(second, nodes)
  const listNode = [...nodes.values()].find((n) => n.type === 'list')
  const texts = listNode.children.map((c) => c.children[0].text)
  assert.deepEqual(texts, ['C', 'D', 'A'])
})

test('layout handles reversed pinned nodes, self-loops, and timeline right-edge clamping', () => {
  const laid = layoutBoard(
    [
      { id: 'a', width: 120, height: 60 },
      { id: 'b', width: 120, height: 60, x: 400, y: 10 },
    ],
    [{ from: 'a', to: 'a' }],
    { direction: 'left' },
  )
  assert.equal(laid.positions.get('b').x, 400)
  const loopPath = routeEdge(laid.positions.get('a'), laid.positions.get('a'), 'bezier')
  assert.ok(typeof loopPath.path === 'string' && loopPath.path.startsWith('M ') && loopPath.path.includes('C '))

  const tl = layoutTimeline(
    [
      { id: 'n1', lane: 'L1', start: 9.8, end: 10 },
      { id: 'n2', lane: 'L1', start: 9.9, end: 10 },
    ],
    [{ id: 'L1', title: 'Track' }],
    { range: [0, 10], width: 600 },
  )
  const p1 = tl.positions.get('n1')
  const p2 = tl.positions.get('n2')
  // Right edges stay within track width, and overlapping short bars stack on distinct sub-rows
  assert.ok(p1.x + p1.width <= tl.width)
  assert.ok(p2.x + p2.width <= tl.width)
  assert.notEqual(p1.y, p2.y)
})

test('renderer sanitizes URLs and inline css, deduplicates board markers, and handles component edge cases', () => {
  // Dangerous URLs and CSS injections are stripped
  const xss = paint([
    '<box css="position: fixed; z-index: 9999; background-image: url(https://evil.test/x); padding: 8px">',
    '  <link href="javascript:alert(1)">bad</link>',
    '  <link href="https://example.com/ok">good</link>',
    '  <image src="data:image/svg+xml;base64,PHN2Zz4=" alt="bad"/>',
    '  <avatar name="Ada" src="javascript:alert(1)"/>',
    '</box>',
  ].join('\n'))
  let boxStyle = null
  const links = []
  let imgSrc = 'UNSET'
  let avatarHasImg = false
  walkElements(xss.element, (el) => {
    if (el.type === 'div' && String(el.props.className || '').includes('dil-box')) boxStyle = el.props.style
    if (el.type === 'a') links.push(el.props)
    if (el.type === 'img') imgSrc = el.props.src
    if (el.type === 'span' && String(el.props.className || '').includes('dil-avatar')) {
      avatarHasImg = el.children.some((c) => c && c.type === 'img')
    }
  })
  assert.equal(boxStyle.position, undefined)
  assert.equal(boxStyle.zIndex, undefined)
  assert.equal(boxStyle.backgroundImage, undefined)
  assert.equal(boxStyle.padding, '8px')
  assert.equal(links.length, 2)
  assert.equal(links[0].href, undefined)
  assert.equal(links[1].href, 'https://example.com/ok')
  assert.equal(links[1].rel, 'noopener noreferrer')
  assert.equal(imgSrc, undefined)
  assert.equal(avatarHasImg, false)

  // Two boards get distinct SVG marker IDs
  const boards = paint([
    '<box>',
    '  <board><node id="a" title="A"/><node id="b" title="B"/><edge from="a" to="b"/></board>',
    '  <board><node id="c" title="C"/><node id="d" title="D"/><edge from="c" to="d"/></board>',
    '</box>',
  ].join('\n'))
  const markerIds = []
  walkElements(boards.element, (el) => {
    if (el.type === 'marker' && el.props.id) markerIds.push(el.props.id)
  })
  assert.equal(markerIds.length, 4)
  assert.equal(new Set(markerIds).size, 4)

  // Python `#` comment is highlighted as comment, not keywords; divider without label is single rule
  const py = paint([
    '<box>',
    '  <codeblock language="python" highlight={true}># if return\nconst_x = 1</codeblock>',
    '  <divider/>',
    '  <kv layout="row" items={[{ key: "FallbackKey", value: "Val" }]}/>',
    '  <button label="Off" disabled={true}/>',
    '  <sparkline data={[1, 3, 2, 5]} last={true}/>',
    '  <chart type="pie" series={[{ name: "Only", data: [{ label: "All", value: 100 }] }]}/>',
    '</box>',
  ].join('\n'))
  let pyComment = ''
  let dividerLines = 0
  let disabledBtn = false
  let sparkWrap = false
  let pieCircle = false
  walkElements(py.element, (el) => {
    if (el.type === 'span' && String(el.props.className || '').includes('dil-code-comment')) pyComment += el.children.join('')
    if (el.type === 'div' && String(el.props.className || '').includes('dil-divider-line')) dividerLines += 1
    if (el.type === 'button' && el.props.disabled === true) disabledBtn = true
    if (el.type === 'span' && String(el.props.className || '').includes('dil-sparkline-dot')) sparkWrap = true
    if (el.type === 'circle' && String(el.props.className || '').includes('dil-chart-slice')) pieCircle = true
  })
  assert.equal(pyComment, '# if return')
  assert.equal(dividerLines, 1)
  assert.equal(disabledBtn, true)
  assert.equal(sparkWrap, true)
  assert.equal(pieCircle, true)
  assert.ok(JSON.stringify(py.element).includes('FallbackKey'))
})
