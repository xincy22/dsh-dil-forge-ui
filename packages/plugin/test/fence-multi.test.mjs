/**
 * Acceptance tests for the interleaved answer shape.
 *
 * The product form is a Markdown answer with several independent ```dil
 * fences, not one DIL document wrapped around the whole reply. These tests use
 * the same slot/React/Worker stubs as plugin.test.mjs: no DSH is needed, and a
 * failure here means the browser half stopped treating each fence as its own
 * card with its own runtime.
 */
import assert from 'node:assert/strict'
import { dirname } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { compileDil } from 'dil-core'
import { collectFences } from '../src/host.js'
import { installWorkerGlobals } from './worker-harness.mjs'

const here = dirname(fileURLToPath(import.meta.url))

/** React as the plugin uses it; no hooks, so FenceLayer takes its no-hook path. */
function reactStub() {
  return {
    createElement(type, props, ...children) {
      return { type, props: props === null || props === undefined ? {} : props, children }
    },
  }
}

/** A slot recorder with the same shape as plugin.test.mjs. */
function slotRecorder() {
  const registrations = []
  const injections = []
  return {
    registrations,
    injections,
    slots: {
      inject(name, callback) {
        injections.push(name)
        callback()
      },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
  }
}

/** Load the browser half with esbuild's require table emulated. */
async function loadClient() {
  const loadCalls = []
  globalThis.window = {
    __ModuleLoader__: {
      load({ id, factory }) {
        const modules = {
          react: reactStub(),
          'dil-core': awaitlessCore,
          'dil-core/runtime': awaitlessRuntime,
          './render/index.js': awaitlessRender,
        }
        loadCalls.push({ id, exports: factory((specifier) => {
          if (!(specifier in modules)) throw new Error('unexpected require: ' + specifier)
          return modules[specifier]
        }) })
      },
    },
  }
  await import('../src/client.js?fresh=' + Math.random())
  return loadCalls[0]
}

const awaitlessCore = await import('dil-core')
const awaitlessRuntime = await import('dil-core/runtime')
const awaitlessRender = await import('dil-core/render')

/**
 * Split a reply into ordered Markdown prose and DIL fence segments.
 * This is a layout scanner, not a second fence parser: the codes it returns
 * are checked against the Host collectFences in the first test.
 */
function segmentsOf(reply) {
  const lines = String(reply).split(/[\r]?\n/)
  const segments = []
  let prose = []
  let index = 0
  const flush = () => {
    if (prose.length === 0) return
    segments.push({ kind: 'prose', text: prose.join('\n') })
    prose = []
  }
  while (index < lines.length) {
    const opener = /^\s*(?:```|~~~)\s*dil\b/i.exec(lines[index])
    if (opener === null) {
      prose.push(lines[index])
      index += 1
      continue
    }
    flush()
    const marker = lines[index].trim().slice(0, 3)
    const code = []
    index += 1
    while (index < lines.length && !lines[index].trim().startsWith(marker)) {
      code.push(lines[index])
      index += 1
    }
    segments.push({ kind: 'fence', code: code.join('\n') })
    index += 1
  }
  flush()
  return segments
}

/** Find the range input's numeric value in a painted React-stub tree. */
function sliderValue(node) {
  if (Array.isArray(node)) {
    for (const child of node) {
      const value = sliderValue(child)
      if (value !== undefined) return value
    }
    return undefined
  }
  if (node === null || typeof node !== 'object') return undefined
  if (node.type === 'input' && node.props !== undefined && node.props.value !== undefined) return node.props.value
  for (const child of node.children === undefined ? [] : node.children) {
    const value = sliderValue(child)
    if (value !== undefined) return value
  }
  return undefined
}

/** The interleaved answer used by both tests: two fences, same state name. */
const REPLY = [
  '## 01 / 交互一',
  '',
  '这段正文由 Markdown 渲染，不属于任何卡片。',
  '',
  '```dil',
  '{@body const [n, setN] = DIL.useState(3)}',
  '<slider value={n} onChange={setN}/>',
  '```',
  '',
  '中间这段正文同样在卡片之外。',
  '',
  '```dil',
  '{@body const [n, setN] = DIL.useState(7)}',
  '<slider value={n} onChange={setN}/>',
  '```',
  '',
  '结尾正文。',
].join('\n')

test('a Markdown reply paints its fences as separate cards in fence order', async () => {
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const loaded = await loadClient()
    const recorder = slotRecorder()
    loaded.exports.apply({ slots: recorder.slots })
    const FenceLayer = recorder.registrations[0].component

    const segments = segmentsOf(REPLY)
    const fences = collectFences(REPLY)
    assert.equal(fences.length, 2)
    assert.deepEqual(segments.filter(segment => segment.kind === 'fence').map(segment => segment.code),
      fences.map(fence => fence.code), 'the layout scanner must agree with the Host fence parser')

    /* Feed the reply in document order: prose becomes a marker element, each
     * fence goes through the real hoc layer with its own owner props. */
    const painted = segments.map((segment) => {
      if (segment.kind === 'prose') return { type: 'markdown-block', props: { text: segment.text }, children: [] }
      const children = { type: 'code-block', props: {}, children: [] }
      return FenceLayer({
        owner: { lang: 'dil', code: segment.code, streaming: false, meta: '' },
        children,
      })
    })

    assert.deepEqual(painted.map(element => element.type),
      ['markdown-block', 'div', 'markdown-block', 'div', 'markdown-block'])
    const cards = painted.filter(element => element.type === 'div')
    assert.equal(cards.length, 2)
    assert.notEqual(cards[0], cards[1], 'the two fences must be different root elements')
    for (const card of cards) assert.match(String(card.props.className), /dil-fence/)

    /* Order is observable in the painted values: the first fence owns 3, the
     * second owns 7, so a merged or reordered render cannot pass this. */
    assert.equal(sliderValue(cards[0]), 3, 'the first fence must own value 3')
    assert.equal(sliderValue(cards[1]), 7, 'the second fence must own value 7')
    assert.notEqual(sliderValue(cards[0]), sliderValue(cards[1]))
  } finally {
    dispose()
  }
})

test('two fences own separate state maps and channels; joining them fails', async () => {
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const loaded = await loadClient()
    const fences = collectFences(REPLY)
    const states = fences.map(() => loaded.exports.createState(() => {}))
    assert.notEqual(states[0], states[1], 'one shared state object would mix the two cards')

    fences.forEach((fence, index) => {
      const state = states[index]
      const compiled = loaded.exports.compileCached(fence.code)
      state.code = fence.code
      state.compiled = compiled
      state.channel.post({ t: 'program', code: compiled.code, constants: compiled.constants })
    })

    assert.notEqual(states[0].nodes, states[1].nodes, 'the node maps must be per fence')
    assert.notEqual(states[0].channel, states[1].channel, 'each fence needs its own Worker channel')
    assert.notEqual(states[0].element, states[1].element, 'each fence paints its own tree')
    assert.equal(sliderValue(states[0].element), 3, 'the first runtime owns value 3')
    assert.equal(sliderValue(states[1].element), 7, 'the second runtime owns value 7')

    /* The negative control: a single document cannot host both declarations. */
    const joined = [fences[0].code, fences[1].code].join('\n')
    assert.throws(
      () => new Function('__dil', 'DIL', compileDil(joined).code),
      /has already been declared/,
      'a joined document must not compile',
    )
  } finally {
    dispose()
  }
})
