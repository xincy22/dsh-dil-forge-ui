/**
 * Acceptance tests for the DIL plugin.
 *
 * Everything here runs without DSH: the slot registry is a recorder, the tool
 * registry is a recorder, and React is a createElement stub. That is deliberate
 * - a test that needed the real shell could not prove which seat the plugin asks
 * for, only that some seat exists.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { collectFences, inspectReply, apply as applyHost, latestReply, reportLine, DEFAULT_STYLE } from '../src/host.js'
import { decodeBatch, renderBatch, componentNames } from 'dil-core/render'
import { compileDil } from 'dil-core'
import { installWorkerGlobals } from './worker-harness.mjs'
import { createSandbox } from '../src/sandbox.js'

const here = dirname(fileURLToPath(import.meta.url))
const packageRoot = resolve(here, '..')

/** React as the plugin uses it: one element factory. */
function reactStub() {
  return {
    createElement(type, props, ...children) {
      return { type, props: props === null || props === undefined ? {} : props, children }
    },
  }
}

/** A slot registry that records what was asked for and exposes it. */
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

/**
 * Load the client module with the bundler's two conventions emulated.
 *
 * The source is written for esbuild, not for Node: it imports a .css file as
 * text, which esbuild inlines and Node refuses. Both are emulated here at the
 * loader boundary rather than by weakening the source, so the shipped shape and
 * the tested shape stay the same file.
 */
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

/* The client factory takes its modules through `require`; these are the real
 * ones, imported once here so the factory sees the same compiler the tests do. */
const awaitlessCore = await import('dil-core')
const awaitlessRuntime = await import('dil-core/runtime')
const awaitlessRender = await import('dil-core/render')

/** Compile one document and run it in the sandboxed runner; returns its batch. */
async function runProgram(source) {
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const compiled = compileDil(source)
    const batches = []
    const channel = createSandbox({
      source: (await import('../src/generated/runner-source.js')).RUNNER_SOURCE,
      onMessage: (message) => { batches.push(message) },
    })
    assert.ok(channel !== null, 'the harness could not start a runner')
    channel.post({ t: 'program', code: compiled.code, constants: compiled.constants })
    await new Promise((resolve) => setTimeout(resolve, 20))
    const batch = batches.find((message) => message.firstRender === true)
    assert.ok(batch, 'the runner never answered with a batch')
    assert.equal(batch.ok, true)
    return batch
  } finally {
    dispose()
  }
}

test('manifest declares the bundle patch and the web client', async () => {
  const manifest = JSON.parse(await readFile(resolve(packageRoot, 'package.json'), 'utf8'))
  assert.equal(manifest.name, 'dil-plugin')
  assert.equal(manifest.type, 'module')
  assert.equal(manifest.main, 'lib/index.js')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  // The host ships whatever `./client` resolves to without transforming it, so
  // pointing it at the source ships a module whose bare imports cannot resolve
  // in the page — the fence layer then never registers.
  assert.equal(manifest.exports['./client'], './lib/client.js', 'the client export must be the built bundle')
  const patch = await readFile(resolve(packageRoot, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /id: dil-plugin/)
  assert.match(patch, /name: 'dil-plugin'/)
})

test('the client registers one fence layer under key dil', async () => {
  const loaded = await loadClient()
  assert.equal(loaded.id, 'dil-plugin')
  const recorder = slotRecorder()
  const ctx = { slots: recorder.slots }
  loaded.exports.apply(ctx)
  assert.deepEqual(loaded.exports.inject, ['slots'])
  assert.deepEqual(recorder.injections, ['conversation.chat.markdown.fence'])
  assert.equal(recorder.registrations.length, 1)
  const { options, component } = recorder.registrations[0]
  assert.equal(options.name, 'conversation.chat.markdown.fence')
  assert.equal(options.key, 'dil')
  assert.equal(options.id, 'dil-plugin/fence')
  assert.equal(typeof component, 'function')
})

test('the fence layer replaces the code block with rendered components', async () => {
  // The layer posts to a Worker, so the platform contract has to exist for the
  // card to arrive at all. This is the same harness the built-bundle test uses.
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const loaded = await loadClient()
    const recorder = slotRecorder()
    loaded.exports.apply({ slots: recorder.slots })
    const component = recorder.registrations[0].component
    const children = { type: 'code-block', props: {}, children: [] }
    const element = component({
      lang: 'dil', code: '# Plan\n\nA paragraph.', streaming: false, meta: '',
      children,
    })
    assert.notEqual(element, children)
    assert.equal(element.type, 'div')
    const painted = element.children[0]
    assert.equal(Array.isArray(painted), true)
    /* The title compiled into the catalog's element, not into a code block. */
    assert.match(JSON.stringify(painted), /h3/)
  } finally {
    dispose()
  }
})

test('the layer reads the fence info from the owner prop, not the top level', async () => {
  // An hoc slot calls the layer as <Layer owner={fenceInfo} children={codeBlock}>.
  // Reading props.code would be permanently undefined, which is indistinguishable
  // from an empty fence: the card never appears and nothing is reported.
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const loaded = await loadClient()
    const recorder = slotRecorder()
    loaded.exports.apply({ slots: recorder.slots })
    const component = recorder.registrations[0].component
    const children = { type: 'code-block', props: {}, children: [] }
    const element = component({
      owner: { lang: 'dil', code: '# From owner\n\nBody.', streaming: false, meta: undefined },
      children,
    })
    assert.notEqual(element, children, 'the owner prop was ignored')
    assert.equal(element.type, 'div')
    assert.match(JSON.stringify(element.children), /h3/)
  } finally {
    dispose()
  }
})

test('an empty fence falls back to the default code block', async () => {
  const loaded = await loadClient()
  const recorder = slotRecorder()
  loaded.exports.apply({ slots: recorder.slots })
  const component = recorder.registrations[0].component
  const children = { type: 'code-block', props: {}, children: [] }
  const element = component({ lang: 'dil', code: '', streaming: false, meta: '', children })
  assert.equal(element, children)
})

test('the host tool takes no source argument and reads the reply itself', async () => {
  const registered = []
  const session = {
    snapshotEvents() {
      return Object.freeze([
        { type: 'user/message', data: { content: [{ type: 'text', text: 'hello' }] } },
        {
          type: 'assistant/message',
          data: {
            turn: 2,
            step: 1,
            message: { content: [{ type: 'text', text: '# Card\n\n```dil\n# Plan\n\n<stat label="Seats" value={8}/>\n```\n' }] },
          },
        },
      ])
    },
    surface: { nodes: [1, 2] },
    eventAt(seq) {
      if (seq === 1) return { type: 'user/message', seq: 1, data: { content: [{ type: 'text', text: 'hello' }] } }
      return {
        type: 'assistant/message',
        seq: 2,
        data: {
          turn: 1,
          step: 1,
          message: { content: [{ type: 'text', text: '# Card\n\n```dil\n# Plan\n\n<stat label="Seats" value={8}/>\n```\n' }] },
        },
      }
    },
  }
  applyHost({ tools: { register(definition) { registered.push(definition) } } })
  assert.equal(registered.length, 1)
  const definition = registered[0]
  assert.equal(definition.name, 'dil_check')
  assert.deepEqual(definition.parameters.properties, {})
  const value = await definition.execute({}, { agent: { session } })
  assert.equal(value.found, true)
  assert.equal(value.fences, 1)
  assert.deepEqual(value.unknownComponents, [])
  assert.match(reportLine(value), /dil: 1 fence\(s\)\nfence 1: 2 nodes/)
})

test('the Host publishes the configured style on the index-injection table', () => {
  /* The page half cannot be handed the config: dsh-client-modules starts a
   * client plugin as loader.create({ name }), and a __DSH_BOOT__ row carries no
   * config field. The channel DSH's own client plugins use is a { kind: 'global' }
   * row on webserver/index-inject, which the web server renders as
   * <script>globalThis[name] = value</script> in the page head. */
  const listeners = []
  const ctx = {
    tools: { register() {} },
    on(name, listener) { listeners.push({ name, listener }); return () => {} },
  }
  applyHost(ctx, { style: DEFAULT_STYLE })
  const inject = listeners.find((entry) => entry.name === 'webserver/index-inject')
  assert.ok(inject, 'the Host never asked to inject anything into the page')
  const table = []
  inject.listener(table)
  assert.equal(table.length, 1)
  assert.equal(table[0].kind, 'global')
  assert.equal(table[0].name, '__DIL_PLUGIN_CONFIG__')
  assert.deepEqual(table[0].value, { enabled: true, style: DEFAULT_STYLE })
})

test('an unconfigured or unknown style is published as the default, never as itself', () => {
  const tableFor = (config) => {
    const listeners = []
    applyHost({
      tools: { register() {} },
      on(name, listener) { listeners.push({ name, listener }); return () => {} },
    }, config)
    const table = []
    listeners.find((entry) => entry.name === 'webserver/index-inject').listener(table)
    return table
  }
  assert.deepEqual(tableFor(undefined)[0].value, { enabled: true, style: DEFAULT_STYLE })
  assert.deepEqual(tableFor({})[0].value, { enabled: true, style: DEFAULT_STYLE })
  /* A name this build does not ship is a Host/page disagreement, not a style:
   * publishing it would leave every card with no matching rules. */
  assert.deepEqual(tableFor({ style: 'chrome' })[0].value, { enabled: true, style: DEFAULT_STYLE })
  assert.deepEqual(tableFor({ enabled: false, style: 'neo' })[0].value, { enabled: false, style: 'neo' })
})

test('a Host with no web server still registers its tool', () => {
  /* A headless profile or a test harness has no injection table to push onto;
   * that must cost the inspector, not the plugin. */
  const registered = []
  applyHost({ tools: { register(definition) { registered.push(definition) } } })
  assert.equal(registered.length, 1)
  assert.equal(registered[0].name, 'dil_check')
})

test('two fences are compiled separately, so identical state names are legal', async () => {
  // Each fence is its own card with its own runtime. Joining them into one
  // document would turn these two declarations into a redeclaration, and the
  // load would throw "Identifier 'n' has already been declared".
  const reply = [
    '```dil',
    '{@body const [n, setN] = DIL.useState(3)}',
    '<slider value={n} onChange={setN}/>',
    '```',
    '',
    '```dil',
    '{@body const [n, setN] = DIL.useState(7)}',
    '<slider value={n} onChange={setN}/>',
    '```',
  ].join('\n')
  const report = inspectReply(reply)
  assert.equal(report.fences, 2)
  assert.equal(report.blocks.length, 2)
  assert.deepEqual(report.diagnostics, [])
  assert.deepEqual(report.blocks.map((block) => block.diagnostics), [[], []])
  assert.equal(report.blocks.every((block) => block.stats.statements === 1), true)
  // The evidence for the split: joining the two bodies makes the load throw.
  const joinedSource = [
    '{@body const [n, setN] = DIL.useState(3)}',
    '<slider value={n} onChange={setN}/>',
    '{@body const [n, setN] = DIL.useState(7)}',
    '<slider value={n} onChange={setN}/>',
  ].join('\n')
  assert.throws(
    () => new Function('__dil', 'DIL', compileDil(joinedSource).code),
    /has already been declared/,
    'a joined document must not compile',
  )
})

test('a broken fence is reported by its own index', () => {
  const reply = [
    '```dil',
    '<title>fine</title>',
    '```',
    '',
    '```dil',
    '<stat label={3} value={1}/>',
    '```',
  ].join('\n')
  const report = inspectReply(reply)
  assert.equal(report.fences, 2)
  assert.deepEqual(report.blocks[0].diagnostics, [])
  assert.equal(report.blocks[1].diagnostics.length, 1)
  assert.equal(report.blocks[1].diagnostics[0].code, 'invalid_literal')
  assert.match(reportLine(report), /fence 2: .*1 diagnostic\(s\): invalid_literal/)
})

test('fence collection keeps meta and tolerates an unclosed fence', () => {
  const text = '```dil title="x"\n<stat label="A" value={1}/>\n```\n\n```js\nnoop\n```\n\n```dil\n<text>still writing'
  const fences = collectFences(text)
  assert.equal(fences.length, 2)
  assert.equal(fences[0].meta, 'title="x"')
  assert.equal(fences[0].closed, true)
  assert.equal(fences[1].closed, false)
  const report = inspectReply(text)
  assert.equal(report.found, true)
  assert.equal(report.fences, 2)
})

test('the renderer draws an unknown component as a visible placeholder', async () => {
  const batch = await runProgram('# Invoice\n\n<mystery label="Total"/>')
  const { element } = renderBatch(batch, { h: reactStub().createElement })
  const flat = JSON.stringify(element)
  assert.match(flat, /unsupported component/)
  assert.match(flat, /mystery/)
})

test('the renderer covers every catalog name but never the composites', async () => {
  const names = componentNames()
  const composites = ['statRow', 'pricingCard', 'productCard', 'choiceCard']
  for (const name of names) {
    if (composites.includes(name)) continue
    const batch = await runProgram('<box><' + name + '/></box>')
    const { element } = renderBatch(batch, { h: reactStub().createElement })
    const flat = JSON.stringify(element)
    assert.doesNotMatch(flat, new RegExp('unsupported component \\<' + name + '\\>'), 'no renderer for ' + name)
  }
})

test('decodeBatch is a wrapper over core decodeTree, and holds the root across batches', () => {
  /* The second batch only sets a property on an node the first batch created;
   * a decoder with its own root would lose that node's placement. */
  const nodes = new Map()
  const first = decodeBatch({
    strings: ['#root', 'title', 'base'],
    ops: [[0, 1, 1], [3, 1, 0, 0]],
  }, nodes)
  assert.equal(first.root.children.length, 1)
  assert.equal(first.root.children[0].type, 'title')
  const second = decodeBatch({
    strings: ['size', '2xl'],
    ops: [[1, 1, 0, [3, 1]]],
  }, nodes)
  assert.equal(second.root.children.length, 1)
  assert.equal(second.nodes.get(1).props.size, '2xl')
  assert.equal(second.root.childrenOrder.indexOf(1), 0)
})

test('latestReply reads the durable log through snapshotEvents, without eventAt', () => {
  const events = Object.freeze([
    { type: 'user/message', data: { content: [{ type: 'text', text: 'ask' }] } },
    { type: 'assistant/message', data: { turn: 2, step: 1, message: { content: [{ type: 'text', text: 'the reply' }] } } },
  ])
  let asked = 0
  const session = {
    snapshotEvents() { return events },
    eventAt() { asked += 1; throw new Error('eventAt is deprecated and must not be called') },
  }
  const reply = latestReply(session)
  assert.equal(asked, 0)
  assert.equal(reply.text, 'the reply')
  assert.equal(reply.turn, 2)
  assert.equal(reply.index, 1)
})

test('latestReply falls back to the surface when a Session has no snapshot', () => {
  /* The fallback assembles its own list, so the index is a position in that
   * list, not a surface position: only the messages that resolved are in it. */
  const session = {
    surface: { nodes: [3, 4] },
    eventAt(seq) {
      if (seq !== 4) return undefined
      return { type: 'assistant/message', data: { turn: 1, step: 1, message: { content: [{ type: 'text', text: 'older host' }] } } }
    },
  }
  const reply = latestReply(session)
  assert.equal(reply.text, 'older host')
  assert.equal(reply.index, 0)
})
