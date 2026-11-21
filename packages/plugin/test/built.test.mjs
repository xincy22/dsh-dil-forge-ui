/**
 * The shipped artifact, not the source.
 *
 * A source-level test cannot tell whether the bundler inlined dil-core, nor
 * whether the fence path still runs model code in the page. Both failures are
 * invisible to a test that imports the source: Node resolves the import either
 * way, and Node has no Worker so the layer would silently fall back.
 *
 * So the built bundle is evaluated the way the shell evaluates it — inside a
 * fake __ModuleLoader__ whose require table holds only platform modules — with
 * a Worker harness installed, and a fence is rendered all the way through.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

import { installWorkerGlobals } from './worker-harness.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const bundlePath = resolve(here, '..', 'lib', 'client.js')

/** React as the plugin uses it. */
function reactStub() {
  return {
    createElement(type, props, ...children) {
      return { type, props: props === null || props === undefined ? {} : props, children }
    },
    useState(initial) { return [initial, () => {}] },
    useRef(initial) { return { current: initial } },
  }
}

/**
 * Evaluate the built bundle in a scope whose require table is platform-only.
 *
 * The fence layer posts to a Worker asynchronously in a browser; here the
 * harness answers synchronously, so one render populates the card.
 */
async function loadBuilt(extraGlobals = {}) {
  const source = await readFile(bundlePath, 'utf8')
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const calls = []
    const window = {
      __ModuleLoader__: {
        load({ id, factory }) {
          const table = { react: reactStub() }
          calls.push({ id, exports: factory((specifier) => {
            if (!(specifier in table)) throw new Error('built bundle required a non-platform module: ' + specifier)
            return table[specifier]
          }) })
        },
      },
    }
    runInNewContext(source, { window, Worker, Blob, URL, Map, Set, Symbol, Object, Array, String, Number, Boolean, JSON, Math, console, setTimeout, clearTimeout, ...extraGlobals })
    assert.ok(calls.length > 0, 'the bundle never registered with the module loader')
    return calls[0]
  } finally {
    dispose()
  }
}

test('the built bundle registers under the package id', async () => {
  const loaded = await loadBuilt()
  assert.equal(loaded.id, 'dil-plugin')
})

test('the built bundle carries dil-core, not a dangling require', async () => {
  const loaded = await loadBuilt()
  // Exports come from another realm, so compare by JSON, not by prototype.
  assert.equal(JSON.stringify(loaded.exports.inject), '["slots"]')
  assert.equal(typeof loaded.exports.apply, 'function')
})

test('the fence renders a card through a sandboxed runner', async () => {
  const loaded = await loadBuilt()
  // Keep the worker globals installed for the render itself.
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const registrations = []
    loaded.exports.apply({
      slots: {
        inject(_name, callback) { callback() },
        register(options, component) { registrations.push({ options, component }); return () => {} },
      },
    })
    const Layer = registrations[0].component
    assert.equal(registrations[0].options.key, 'dil')

    // Real newlines, one backslash before "(" / "frac": the fence body is the
    // reply's own text, not an escaped JSON string.
    const code = [
      '## Title',
      '',
      'The ratio is \\(\\frac{a}{b}\\).',
      '',
      '<slider min={1} max={9} value={3}/>',
    ].join('\n')

    const element = Layer({ lang: 'dil', code, streaming: false, meta: undefined })
    assert.equal(element.type, 'div')

    const painted = element.children[0]
    const types = new Set()
    const texts = []
    const walk = (items) => {
      if (Array.isArray(items)) { for (const item of items) walk(item); return }
      if (items === null || items === undefined) return
      if (typeof items !== 'object') {
        if (typeof items === 'string') texts.push(items)
        return
      }
      types.add(items.type)
      walk(items.children)
    }
    walk(painted)

    assert.ok(types.has('h3'), 'the heading did not render')
    assert.ok(types.has('label'), 'the slider did not render')
    assert.ok(types.has('input'), 'the slider control did not render')
    assert.ok(texts.some((text) => text.includes('\\frac{a}{b}')), 'the inline formula did not reach the renderer')
  } finally {
    dispose()
  }
})
test('the published configuration decides the style the card wears', async () => {
  /* The whole point of the channel: the shell hands a client plugin no config
   * (loader.create({ name }) only), so a style configured in the profile used to
   * be unreachable and every card fell back to soft. The Host publishes it as a
   * head global instead; this is that global arriving. */
  const loaded = await loadBuilt({ __DIL_PLUGIN_CONFIG__: { enabled: true, style: 'glass' } })
  const registrations = []
  loaded.exports.apply({
    slots: {
      inject(_name, callback) { callback() },
      register(options, component) { registrations.push({ options, component }); return () => {} },
    },
  })
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const carded = registrations[0].component({
      owner: { lang: 'dil', code: '# Published\n\nBody.', streaming: false },
      children: { type: 'code-block', props: {}, children: [] },
    })
    assert.equal(carded.props['data-dil-style'], 'glass', 'the published style did not reach the card')
    assert.match(carded.props.className, /dil-style-glass/)
  } finally {
    dispose()
  }
})

test('a page with no published configuration still renders, in the default style', async () => {
  /* An older Host, a hand-built test page, or a boot that failed before the row
   * was drawn all read as "nothing published". That is not an error: the client
   * must keep its own default and draw the card, or a missing global would turn
   * every fence into a raw code block. */
  const loaded = await loadBuilt()
  const registrations = []
  loaded.exports.apply({
    slots: {
      inject(_name, callback) { callback() },
      register(options, component) { registrations.push({ options, component }); return () => {} },
    },
  })
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const element = registrations[0].component({
      owner: { lang: 'dil', code: '# Default\n\nBody.', streaming: false },
      children: { type: 'code-block', props: {}, children: [] },
    })
    assert.equal(element.props['data-dil-style'], 'soft', 'the default style was lost')
    assert.match(element.props.className, /dil-style-soft/)
  } finally {
    dispose()
  }
})

test('both halves name the same configuration global', async () => {
  /* The key is written twice on purpose: client.js is bundled for the page and
   * cannot import host.js, which drags the Node-side repair chain along. Two
   * literals that drift apart would publish a row the page never reads — the
   * exact silent failure this channel exists to end — so the agreement is
   * asserted rather than assumed. */
  const { CONFIG_GLOBAL, DEFAULT_STYLE } = await import('../src/host.js')
  const loaded = await loadBuilt()
  assert.equal(loaded.exports.CONFIG_GLOBAL, CONFIG_GLOBAL)
  assert.equal(typeof CONFIG_GLOBAL, 'string')
  assert.match(CONFIG_GLOBAL, /^__DIL_[A-Z_]+__$/)
  assert.equal(DEFAULT_STYLE, 'soft')
})

test('the built bundle installs its stylesheet and removes it on dispose', async () => {
  const tags = []
  const document = {
    createElement() {
      return {
        dataset: {},
        textContent: '',
        remove() { const at = tags.indexOf(this); if (at !== -1) tags.splice(at, 1) },
      }
    },
    head: { appendChild(tag) { tags.push(tag) } },
  }
  const loaded = await loadBuilt({ document })

  const disposers = []
  loaded.exports.apply({
    effect(run) { disposers.push(run()) },
    slots: {
      inject(_name, callback) { callback() },
      register() { return () => {} },
    },
  })
  assert.equal(tags.length, 1, 'the stylesheet was not installed')
  assert.equal(tags[0].dataset.plugin, 'dil-plugin')
  // The rules the renderer's class names depend on must actually be present.
  assert.match(tags[0].textContent, /--dil-ink/)
  assert.match(tags[0].textContent, /\.dil-el\b/)
  for (const dispose of disposers) dispose()
  assert.equal(tags.length, 0, 'the stylesheet outlived the plugin')
})
