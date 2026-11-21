import test from 'node:test'
import assert from 'node:assert/strict'

import { compileDil } from '../src/emit/index.js'
import { createDilRuntime } from '../src/runtime.js'
import { decodeTree, OP, VAL } from '../src/ops.js'

/** Load a compiled document into a fresh runtime and return the first batch. */
function load(source, options = {}) {
  const runtime = createDilRuntime(options)
  const compiled = compileDil(source)
  return { runtime, compiled, batch: runtime.loadProgram(compiled) }
}

/** Every op kind present in one batch. */
function kinds(batch) {
  return [...new Set((batch.ops ?? []).map((op) => op[0]))]
}

test('the first render creates nodes and places them under the root', () => {
  const { batch } = load('# Title\n\nBody copy.')
  assert.equal(batch.ok, true)
  const seen = kinds(batch)
  assert.ok(seen.includes(OP.CREATE))
  assert.ok(seen.includes(OP.PLACE))
  assert.ok(seen.includes(OP.SET) || seen.includes(OP.TEXT))
  assert.ok(batch.strings.includes('title'))
})

test('a state change emits only the operations that differ', () => {
  const source = [
    '{@body const [n, setN] = DIL.useState(1)}',
    '<box>',
    '  <slider value={n} onChange={setN} min={0} max={5}/>',
    '  <title>{n}</title>',
    '</box>',
  ].join('\n')
  const { runtime } = load(source)
  const batch = runtime.dispatch({ handler: 1, args: [2] })
  assert.equal(batch.ok, true)
  // The slider and the title exist already, so nothing is created again.
  assert.ok(!kinds(batch).includes(OP.CREATE), 'a state change recreated nodes')
  // Only the two driven values move.
  const setProps = batch.ops.filter((op) => op[0] === OP.SET).map((op) => batch.strings[op[2]])
  assert.deepEqual(setProps.sort(), ['value'])
})

test('a dispatch to an unknown handler reports an error instead of throwing', () => {
  const { runtime } = load('<title>Hello</title>')
  const result = runtime.dispatch({ handler: 999, args: [] })
  assert.equal(result.ok, false)
  assert.match(result.error.message, /unknown handler/)
})

test('state keys survive a recompilation', () => {
  const first = compileDil('{@body const [n, setN] = DIL.useState(4)}\n\n<slider value={n} onChange={setN}/>')
  const runtime = createDilRuntime()
  runtime.loadProgram(first)
  runtime.dispatch({ handler: 1, args: [9] })

  const second = compileDil('{@body const [n, setN] = DIL.useState(4)}\n\n<slider value={n} onChange={setN}/>\n\n<caption>now 9</caption>')
  // The recompiled document declares the literal 4 again. If the key did not
  // survive, that literal would be what the card renders.
  const batch = runtime.loadProgram(second)
  assert.equal(batch.ok, true)

  const valueOps = batch.ops.filter((op) => op[0] === OP.SET && batch.strings[op[2]] === 'value')
  assert.ok(valueOps.length > 0, 'the slider value was not emitted at all')
  assert.equal(valueOps[0][3][0], VAL.NUMBER)
  assert.equal(valueOps[0][3][1], 9, 'the slider fell back to the literal instead of the surviving slot')
})

test('an expression that throws removes one element, not the card', () => {
  const source = '<title>ok</title>\n\n<text>{missing.deep}</text>\n\n<caption>still here</caption>'
  const { batch } = load(source)
  assert.equal(batch.ok, true)
  const decoded = decodeTree(batch, { root: { id: 0, childrenOrder: [] } })
  const types = [...decoded.values()].map((n) => n.type)
  assert.ok(types.includes('title'))
  assert.ok(types.includes('caption'))
})

test('cascaded renders stop at the pass limit', () => {
  // An effect that keeps setting its own state would loop forever without a cap.
  const source = '{@body const [n, setN] = DIL.useState(0)}\n\n{@body DIL.useEffect(() => setN((v) => v + 1), [n])}\n\n<title>{n}</title>'
  const { batch } = load(source)
  assert.equal(batch.ok, true)
  assert.ok(batch.passes <= 32, `passes exceeded the cap: ${batch.passes}`)
})

test('decodeTree rebuilds the tree from the operation stream', () => {
  const { batch } = load('## Title\n\nBody {1 + 1}.')
  const root = { id: 0, childrenOrder: [], children: [] }
  const nodes = decodeTree(batch, { root })
  assert.ok(nodes.size > 0)
  assert.ok(root.children.length > 0)
  assert.equal(root.children.every((child) => child.parent === 0), true)
})

test('a program that fails to evaluate leaves the last good one in place', () => {
  const runtime = createDilRuntime()
  runtime.loadProgram(compileDil('<title>good</title>'))
  const result = runtime.loadProgram({ code: 'throw new Error("boom")', constants: {} })
  assert.equal(result.ok, false)
  assert.match(result.error.message, /boom/)
  assert.equal(runtime.nodeCount > 0, true)
})
