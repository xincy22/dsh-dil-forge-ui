/**
 * Handler ids, resolved where they still exist.
 *
 * A control is driven by an id, not by a function: the runner encodes
 * \`onChange\` as \`[VAL.HANDLER, 1]\` and only a resolver that owns the channel can
 * turn that number into a callable. The resolver therefore has to be present at
 * the moment the batch is decoded. Decoding first and attaching a resolver in
 * the later paint resolves nothing: the id is already gone, every control paints
 * dead, and the card looks correct while ignoring the pointer.
 *
 * What is pinned here:
 *
 *   1. a real wire batch, decoded through the fence layer, leaves a callable
 *      \`onChange\` on the node — and calling it posts the id back;
 *   2. a batch that arrives while the channel is still being created (the harness
 *      delivers synchronously, so this is the real first-batch timing) decodes
 *      without throwing, and the handler it produced still reaches the channel
 *      once that channel exists;
 *   3. an interaction that fires with no channel at all is dropped, not thrown.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { installWorkerGlobals } from './worker-harness.mjs'

/** React as the plugin uses it: one element factory, nothing else. */
const createElement = (type, props, ...children) => ({
  type, props: props === null || props === undefined ? {} : props, children,
})

const CORE = await import('dil-core')
const RUNTIME = await import('dil-core/runtime')
const RENDER = await import('../src/render/index.js')

/**
 * Load the client module the way the page does: a factory executed against the
 * same specifiers the bundle resolves, so the test sees the very code the fence
 * runs and not a paraphrase of it.
 */
async function loadClient() {
  const loadCalls = []
  globalThis.window = {
    __ModuleLoader__: {
      load({ id, factory }) {
        loadCalls.push({ id, exports: factory((specifier) => {
          if (specifier === 'react') return { createElement }
          if (specifier === 'dil-core') return CORE
          if (specifier === 'dil-core/runtime') return RUNTIME
          if (specifier === './render/index.js') return RENDER
          throw new Error('unexpected require: ' + specifier)
        }) })
      },
    },
  }
  await import('../src/client.js?fresh=' + Math.random())
  return loadCalls[0]
}

/** The slot registry \`apply\` registers the fence layer on. */
function slotRecorder() {
  const registrations = []
  return {
    registrations,
    slots: {
      inject(_name, callback) { callback() },
      register(options, component) { registrations.push({ options, component }); return () => {} },
    },
  }
}

/** The fence layer of a freshly loaded client. */
async function fenceLayer() {
  const loaded = await loadClient()
  const recorder = slotRecorder()
  loaded.exports.apply({ slots: recorder.slots })
  assert.equal(recorder.registrations.length, 1, 'the client registered no fence layer')
  return recorder.registrations[0].component
}

/* The document a slider with a state setter compiles to. It is the case the
 * report is about: the runtime binds \`setSeats\` to a handler id, and the page has
 * to get that id back when the reader moves the control. */
const SLIDER = [
  '{@body const [seats, setSeats] = DIL.useState(8)}',
  '<slider min={1} max={50} value={seats} onChange={setSeats}/>',
].join('\n')

/* The first batch the real runner emits for the document above, captured from
 * \`runner-source.js\` at the time of writing. Written out rather than generated so
 * the test pins the wire shape the runtime really uses: CREATE(#root), PLACE,
 * CREATE(slider), PLACE, then min / max / value and \`onChange: [VAL.HANDLER, 1]\`. */
const FIRST_BATCH = {
  t: 'batch',
  firstRender: true,
  ok: true,
  generation: 1,
  ops: [
    [0, 1, 0], [3, 1, 0, 0],
    [0, 2, 1], [3, 2, 1, 0],
    [1, 2, 2, [1, 1]], [1, 2, 3, [1, 50]], [1, 2, 4, [1, 8]], [1, 2, 5, [5, 1]],
  ],
  strings: ['#root', 'slider', 'min', 'max', 'value', 'onChange'],
  stats: { nodes: 2, hooks: 1, handlers: 1 },
}

/** Depth-first search over a rendered tree, arrays included. */
function find(nodes, predicate, out = []) {
  if (Array.isArray(nodes)) { for (const node of nodes) find(node, predicate, out); return out }
  if (nodes === null || nodes === undefined || typeof nodes !== 'object') return out
  if (predicate(nodes)) out.push(nodes)
  find(nodes.children, predicate, out)
  return out
}

function sliderOf(painted) {
  const range = find(painted, (node) => node.type === 'input' && node.props.type === 'range')[0]
  assert.ok(range, 'the card drew no slider')
  return range
}

test('the fence decodes a wire handler id into a callable, not into undefined', async () => {
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const layer = await fenceLayer()
    const element = layer({
      lang: 'dil', code: SLIDER, streaming: false, meta: '',
      children: { type: 'code-block', props: {}, children: [] },
    })
    assert.notEqual(element.type, 'code-block', 'the fence fell back to the code block')
    const range = sliderOf(element.children[0])
    assert.equal(range.props.min, 1, 'the batch did not decode at all')
    assert.equal(range.props.value, 8)
    assert.equal(
      typeof range.props.onChange,
      'function',
      'onChange decoded to undefined: the handler id was resolved after the tree was decoded',
    )
  } finally {
    dispose()
  }
})

test('a batch arriving before the channel exists still decodes, and its handler reaches the channel later', async () => {
  /* The harness answers a posted program synchronously, so the first batch can
   * land inside the sandbox factory, before \`state.channel\` has been assigned. That
   * is the timing a resolver capturing the channel eagerly cannot survive: it
   * would see null and either throw or silently drop the handler. */
  const loaded = await loadClient()
  const createState = loaded.exports.createState
  assert.equal(
    typeof createState,
    'function',
    'client.js exposes no createState seam, so a sandbox cannot be injected for this timing',
  )

  const posted = []
  const updates = []
  const state = createState(() => updates.push(1), (options) => {
    options.onMessage(FIRST_BATCH)
    return { post(message) { posted.push(message) }, dispose() {} }
  })

  assert.ok(state.element !== null, 'a batch delivered before the channel existed painted nothing')
  assert.deepEqual(updates, [1], 'the paint was never announced to React')
  const range = sliderOf(state.element)
  assert.equal(typeof range.props.onChange, 'function', 'the id was dropped because the channel was not there yet')

  range.props.onChange({ target: { value: '30' } })
  assert.deepEqual(
    posted,
    [{ t: 'event', handler: 1, args: [30] }],
    'the resolved handler did not post the interaction back to the channel',
  )
})

test('an interaction with no live channel is dropped instead of thrown', async () => {
  const loaded = await loadClient()
  const createState = loaded.exports.createState
  assert.equal(typeof createState, 'function', 'client.js exposes no createState seam')

  const posted = []
  const state = createState(() => {}, (options) => {
    options.onMessage(FIRST_BATCH)
    return { post(message) { posted.push(message) }, dispose() {} }
  })
  const range = sliderOf(state.element)
  assert.equal(typeof range.props.onChange, 'function')

  /* A page whose Worker could not start keeps \`channel === null\`; an event that
   * fires in that state is a no-op, never an exception in React's handler. */
  state.channel = null
  assert.doesNotThrow(
    () => range.props.onChange({ target: { value: '5' } }),
    'a handler with no channel threw instead of dropping the event',
  )
  assert.deepEqual(posted, [], 'a dropped event still reached a channel')
})
