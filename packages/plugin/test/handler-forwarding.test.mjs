/**
 * The handler bridge, from the caller's option to the painted element.
 *
 * A real card is driven by `renderBatch(batch, { h, onHandler })`: the batch
 * arrives from the sandbox worker carrying handler **ids**, and the host
 * injects the only resolver that can post an interaction back to the runtime.
 * When renderBatch stopped forwarding that option, every `onChange`,
 * `onClick` and `onSubmit` decoded to `undefined`: the controls painted
 * correctly and could not be operated at all.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { decodeBatch, renderBatch } from '../src/render/index.js'

const H = (type, props, ...children) => ({ type, props: props === null || props === undefined ? {} : props, children })

/* A hand-built wire: one slider carrying one handler prop and nothing else.
 * The op tags are dil-core/ops' (CREATE 0, SET 1, PLACE 3) and the value tag is
 * VAL.HANDLER (5); they are written out rather than imported so this test pins
 * the wire format the runtime really emits. */
const OP = { CREATE: 0, SET: 1, PLACE: 3 }
const VAL_HANDLER = 5

function sliderBatch(withBatchHandler) {
  const batch = {
    ops: [
      [OP.CREATE, 1, 0], // node 1, type = strings[0]
      [OP.PLACE, 1, 0, 0], // under ROOT_ID, first child
      [OP.SET, 1, 1, [VAL_HANDLER, 7]], // onChange = handler id 7
    ],
    strings: ['slider', 'onChange'],
  }
  if (withBatchHandler === true) batch.onHandler = (id) => (value) => { batch.calls.push(['batch', id, value]) }
  batch.calls = []
  return batch
}

/** Depth-first search over a rendered tree, arrays included. */
function find(nodes, predicate, out = []) {
  if (Array.isArray(nodes)) { for (const node of nodes) find(node, predicate, out); return out }
  if (nodes === null || nodes === undefined || typeof nodes !== 'object') return out
  if (predicate(nodes)) out.push(nodes)
  find(nodes.children, predicate, out)
  return out
}

function rangeOf(painted) {
  const range = find(painted.element, (node) => node.type === 'input')[0]
  assert.ok(range, 'the slider drew no input')
  return range
}

test("renderBatch forwards the caller's onHandler to the decoder", () => {
  const seen = []
  const painted = renderBatch(sliderBatch(), {
    h: H,
    onHandler: (id) => (value) => { seen.push([id, value]) },
  })
  const range = rangeOf(painted)
  assert.equal(typeof range.props.onChange, 'function', 'onChange decoded to undefined instead of a callable')
  range.props.onChange({ target: { value: '30' } })
  assert.deepEqual(seen, [[7, 30]], 'the painted handler did not call the caller resolver')
})

test("a batch's own onHandler still resolves when the caller gives none", () => {
  const batch = sliderBatch(true)
  const painted = renderBatch(batch, { h: H })
  const range = rangeOf(painted)
  assert.equal(typeof range.props.onChange, 'function', "the batch's own resolver was ignored")
  range.props.onChange({ target: { value: '12' } })
  assert.deepEqual(batch.calls, [['batch', 7, 12]])
})

test("the caller's onHandler wins over the batch's own", () => {
  const batch = sliderBatch(true)
  const seen = []
  const painted = renderBatch(batch, {
    h: H,
    onHandler: (id) => (value) => { seen.push(['caller', id, value]) },
  })
  const range = rangeOf(painted)
  range.props.onChange({ target: { value: '5' } })
  assert.deepEqual(seen, [['caller', 7, 5]], "the batch's wire resolver overrode the caller's")
  assert.deepEqual(batch.calls, [], "the batch's resolver ran even though the caller supplied one")
})

test('decodeBatch takes the resolver as its third argument', () => {
  const seen = []
  const { nodes } = decodeBatch(sliderBatch(), new Map(), { onHandler: (id) => (value) => { seen.push([id, value]) } })
  const onChange = nodes.get(1).props.onChange
  assert.equal(typeof onChange, 'function', 'decodeBatch ignored its options argument')
  onChange(42)
  assert.deepEqual(seen, [[7, 42]])
})
