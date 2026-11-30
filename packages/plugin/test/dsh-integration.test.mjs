/**
 * Integration tests covering the DSH host/browser boundary fixes:
 *   1. Live `dil` skill registration on optional `ctx.skills` + 100% catalog coverage;
 *   2. In-card KaTeX math typesetting (`htmlAndMathml` when host KaTeX CSS exists,
 *      native `mathml` fallback when absent);
 *   3. `FenceLayer` Worker lifecycle cleanup on unmount, streaming throttle, and
 *      responsive `.dil-board` auto-scaling.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { COMPONENTS, catalogText } from 'dil-core'
import { apply as applyHost, inject as hostInject } from '../src/host.js'
import { enhanceDilRoot } from '../src/enhance.js'
import { installWorkerGlobals } from './worker-harness.mjs'

test('catalogText covers every canonical component and hides pure compatibility aliases', () => {
  const full = catalogText('full')
  const compact = catalogText('compact')
  const aliases = new Set(['column', 'radio-group', 'segmented-control'])
  const canonical = Object.keys(COMPONENTS).filter((name) => !aliases.has(name))
  const missingFull = canonical.filter((name) => !full.includes('`<' + name + '>`'))
  const missingCompact = canonical.filter((name) => !compact.includes('`<' + name + '>`'))
  assert.deepEqual(missingFull, [])
  assert.deepEqual(missingCompact, [])
  for (const alias of aliases) {
    assert.ok(COMPONENTS[alias], alias + ' stays supported in runtime catalog for backwards compatibility')
    assert.ok(!full.includes('`<' + alias + '>`'), alias + ' must not be advertised in full prompt')
    assert.ok(!compact.includes('`<' + alias + '>`'), alias + ' must not be advertised in compact prompt')
  }
  const segLine = full.split('\n').slice(full.split('\n').findIndex((l) => l.startsWith('- `<segmented>`'))).slice(0, 2).join('\n')
  assert.ok(segLine.includes('fullWidth=bool') && !segLine.includes('block=bool'), 'segmented hides duplicate `block` alias')
  const btnLine = full.split('\n').slice(full.split('\n').findIndex((l) => l.startsWith('- `<button>`'))).slice(0, 2).join('\n')
  assert.ok(btnLine.includes('block=bool') && !btnLine.includes('fullWidth=bool'), 'button hides duplicate `fullWidth` alias')
  const itemLine = full.split('\n').slice(full.split('\n').findIndex((l) => l.startsWith('- `<item>`'))).slice(0, 2).join('\n')
  assert.ok(itemLine.includes('time=string') && !itemLine.includes('date=string'), 'item hides duplicate `date` alias')
  assert.ok(full.includes('#### 1. Layout & Composition'))
  assert.ok(full.includes('#### 4. Diagrams, Swimlanes, Timelines & Sequences'))
  assert.ok(full.includes('`<lane>`') && full.includes('`<svg>`') && full.includes('`<popover>`') && full.includes('`<carousel>`'))
})

test('host registers dil skill via ctx.skills and lightweight trigger section via ctx.systemPrompt', async () => {
  assert.deepEqual(hostInject, ['tools'])
  const providers = []
  const sections = []
  const tools = []
  const ctx = {
    tools: { register: (def) => tools.push(def) },
    inject(deps, cb) {
      if (Array.isArray(deps) && deps.includes('skills')) {
        cb({
          skills: {
            registerProvider(factory) {
              providers.push(factory({}))
            },
          },
        })
      }
      if (Array.isArray(deps) && deps.includes('systemPrompt')) {
        cb({
          effect(fn) { fn() },
          systemPrompt: {
            section(def) { sections.push(def) },
          },
        })
      }
    },
  }
  applyHost(ctx, {})
  assert.equal(tools.length, 1)
  assert.match(tools[0].description, /dil.*skill/i)
  assert.equal(providers.length, 1)
  assert.equal(sections.length, 1)
  assert.equal(sections[0].name, 'dil')
  assert.equal(sections[0].interpolate, false)
  const promptText = sections[0].text()
  assert.ok(promptText.includes('dil'))
  assert.ok(promptText.includes('<board>'))

  // Disabled plugin must not inject a systemPrompt section
  const disabledSections = []
  applyHost({
    tools: { register() {} },
    inject(deps, cb) {
      if (Array.isArray(deps) && deps.includes('systemPrompt')) {
        cb({ systemPrompt: { section: (def) => disabledSections.push(def) } })
      }
    },
  }, { enabled: false })
  assert.equal(disabledSections.length, 0)

  const candidates = await providers[0].list({})
  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].name, 'dil')
  assert.equal(candidates[0].provider, 'dil-plugin')
  assert.equal(candidates[0].invocation.modelInvocable, true)

  const skill = await providers[0].get(candidates[0], {})
  assert.equal(skill.name, 'dil')
  assert.ok(skill.content.includes('DIL 自由布局与组件体系指南'))
  assert.ok(skill.content.includes('7 大类组件全景地图'))
  assert.ok(skill.content.includes('### Catalog'))
  assert.ok(skill.content.includes('`<chart>`') && skill.content.includes('`<svg>`') && skill.content.includes('`<popover>`'))
})

/** Minimal React hook runner supporting useState, useRef, and useEffect cleanup. */
function hookReactHarness() {
  let hooks = []
  let cursor = 0
  let pendingEffects = []
  let activeCleanups = []

  const React = {
    createElement(type, props, ...children) {
      return { type, props: props === null || props === undefined ? {} : props, children }
    },
    cloneElement(node, props, ...children) {
      return {
        ...node,
        props: { ...(node.props || {}), ...(props || {}) },
        children: children.length > 0 ? children : node.children,
      }
    },
    useState(initial) {
      const idx = cursor++
      if (hooks[idx] === undefined) hooks[idx] = { value: typeof initial === 'function' ? initial() : initial }
      const set = (next) => {
        hooks[idx].value = typeof next === 'function' ? next(hooks[idx].value) : next
      }
      return [hooks[idx].value, set]
    },
    useRef(initial) {
      const idx = cursor++
      if (hooks[idx] === undefined) hooks[idx] = { current: initial }
      return hooks[idx]
    },
    useEffect(fn, deps) {
      const idx = cursor++
      const prev = hooks[idx]
      const changed = prev === undefined || deps === undefined || prev.deps === undefined
        || deps.length !== prev.deps.length
        || deps.some((d, i) => !Object.is(d, prev.deps[i]))
      hooks[idx] = { deps, cleanup: prev ? prev.cleanup : undefined }
      if (changed) pendingEffects.push({ idx, fn })
    },
  }

  return {
    React,
    render(Component, props) {
      cursor = 0
      pendingEffects = []
      const out = Component(props)
      for (const eff of pendingEffects) {
        if (typeof hooks[eff.idx].cleanup === 'function') hooks[eff.idx].cleanup()
        const cleanup = eff.fn()
        hooks[eff.idx].cleanup = typeof cleanup === 'function' ? cleanup : undefined
      }
      return out
    },
    unmount() {
      for (const slot of hooks) {
        if (slot && typeof slot.cleanup === 'function') slot.cleanup()
      }
      hooks = []
      activeCleanups = []
      void activeCleanups
    },
  }
}

async function loadClientWithReact(React) {
  let loaded = null
  globalThis.window = {
    __ModuleLoader__: {
      load({ id, factory }) {
        loaded = { id, exports: factory((spec) => {
          if (spec === 'react') return React
          throw new Error('unexpected require: ' + spec)
        }) }
      },
    },
  }
  await import('../src/client.js?fresh=' + Math.random())
  return loaded.exports
}

test('client typesets dil-math and dil-inline-math via KaTeX when document is present', async () => {
  const harness = hookReactHarness()
  const exports = await loadClientWithReact(harness.React)

  const prevDoc = globalThis.document
  const prevComputed = globalThis.getComputedStyle
  try {
    // 1. Without host KaTeX CSS -> native MathML output (no doubled HTML)
    globalThis.document = {
      compatMode: 'CSS1Compat',
      body: { appendChild() {} },
      createElement: () => ({ className: '', style: {}, remove() {} }),
    }
    globalThis.getComputedStyle = () => ({ position: 'static' })

    const raw = harness.React.createElement('div', { className: 'dil-el' },
      harness.React.createElement('span', { className: 'dil-el dil-math' }, 'D = AB + C'),
      harness.React.createElement('span', { className: 'dil-el dil-inline-math' }, '\\frac{a}{b}'),
    )
    const mathmlTree = exports.typesetMath(raw)
    const blockSpan = mathmlTree.children[0]
    const inlineSpan = mathmlTree.children[1]
    assert.match(blockSpan.props.className, /dil-math-rendered/)
    assert.ok(blockSpan.props.dangerouslySetInnerHTML.__html.includes('<math'))
    assert.ok(!blockSpan.props.dangerouslySetInnerHTML.__html.includes('katex-html'))
    assert.ok(inlineSpan.props.dangerouslySetInnerHTML.__html.includes('<mfrac>'))

    // 2. With host KaTeX CSS (katex-mathml position: absolute) -> htmlAndMathml
    globalThis.getComputedStyle = () => ({ position: 'absolute' })
    const htmlTree = exports.typesetMath(raw)
    assert.ok(htmlTree.children[0].props.dangerouslySetInnerHTML.__html.includes('katex-html'))
  } finally {
    if (prevDoc === undefined) delete globalThis.document
    else globalThis.document = prevDoc
    if (prevComputed === undefined) delete globalThis.getComputedStyle
    else globalThis.getComputedStyle = prevComputed
  }
})

test('FenceLayer disposes Worker on unmount and throttles rapid streaming chunks', async () => {
  const restore = await installWorkerGlobals(globalThis)
  const BaseWorker = globalThis.Worker
  let spawned = 0
  let terminated = 0
  let postedPrograms = 0
  let revoked = 0
  const origRevoke = globalThis.URL.revokeObjectURL

  globalThis.Worker = class TrackingWorker extends BaseWorker {
    constructor(url) {
      super(url)
      spawned += 1
    }
    postMessage(msg) {
      if (msg && msg.t === 'program') postedPrograms += 1
      return super.postMessage(msg)
    }
    terminate() {
      terminated += 1
      return super.terminate()
    }
  }
  globalThis.URL.revokeObjectURL = (url) => {
    revoked += 1
    return origRevoke(url)
  }

  try {
    const harness = hookReactHarness()
    const exports = await loadClientWithReact(harness.React)
    const FenceLayer = exports.FenceLayer
    const fallback = { type: 'pre', props: {}, children: [] }

    // First streaming chunk loads immediately
    harness.render(FenceLayer, { owner: { lang: 'dil', code: '<card><text>A</text></card>', streaming: true }, children: fallback })
    assert.equal(spawned, 1)
    assert.equal(postedPrograms, 1)

    // Rapid intermediate streaming chunks within throttle window do not spam Worker
    harness.render(FenceLayer, { owner: { lang: 'dil', code: '<card><text>AB</text></card>', streaming: true }, children: fallback })
    harness.render(FenceLayer, { owner: { lang: 'dil', code: '<card><text>ABC</text></card>', streaming: true }, children: fallback })
    assert.equal(postedPrograms, 1, 'rapid streaming chunks should be throttled')

    // Stream completion flushes immediately without waiting for timer
    harness.render(FenceLayer, { owner: { lang: 'dil', code: '<card><text>ABCD</text></card>', streaming: false }, children: fallback })
    assert.equal(postedPrograms, 2, 'final non-streaming chunk should flush immediately')

    // Unmount terminates Worker and revokes Blob URL
    harness.unmount()
    assert.equal(terminated, 1, 'Worker must be terminated on unmount')
    assert.equal(revoked, 1, 'Blob URL must be revoked on unmount')
  } finally {
    globalThis.Worker = BaseWorker
    globalThis.URL.revokeObjectURL = origRevoke
    restore()
  }
})

test('fitBoardsIn scales wide board canvases to container width and resets when wide enough', async () => {
  const harness = hookReactHarness()
  const exports = await loadClientWithReact(harness.React)

  const canvas = { scrollWidth: 1000, scrollHeight: 500, style: {} }
  const board = {
    clientWidth: 500,
    style: {},
    querySelector: (sel) => (sel === '.dil-board-canvas' ? canvas : null),
  }
  const root = { querySelectorAll: (sel) => (sel === '.dil-board' ? [board] : []) }

  exports.fitBoardsIn(root)
  assert.equal(canvas.style.transform, 'scale(0.5)')
  assert.equal(canvas.style.transformOrigin, 'top left')
  assert.equal(board.style.height, '250px')

  board.clientWidth = 1200
  exports.fitBoardsIn(root)
  assert.equal(canvas.style.transform, '')
  assert.equal(board.style.height, '')
})

function fakeNode(tag) {
  const attrs = new Map()
  const listeners = new Map()
  const children = []
  const node = {
    tagName: tag,
    className: '',
    textContent: '',
    style: {},
    children,
    offsetWidth: 140,
    offsetHeight: 52,
    setAttribute(k, v) { attrs.set(k, String(v)) },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null },
    removeAttribute(k) { attrs.delete(k) },
    appendChild(child) {
      if (child && child.isFrag) children.push(...child.children)
      else children.push(child)
      return child
    },
    replaceChildren(...next) {
      children.length = 0
      for (const item of next) this.appendChild(item)
    },
    remove() { node.removed = true },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, [])
      listeners.get(ev).push(fn)
    },
    removeEventListener(ev, fn) {
      const list = listeners.get(ev) || []
      listeners.set(ev, list.filter((f) => f !== fn))
    },
    emit(ev, payload) {
      for (const fn of (listeners.get(ev) || []).slice()) fn(payload)
    },
  }
  return node
}

test('enhanceDilRoot wires carousel prev/next buttons and chart hover crosshair + tooltip', () => {
  const doc = {
    createElement: (tag) => fakeNode(tag),
    createElementNS: (_ns, tag) => fakeNode(tag),
    createDocumentFragment: () => {
      const f = fakeNode('#frag')
      f.isFrag = true
      return f
    },
  }

  /* 1. Carousel */
  const prevBtn = fakeNode('button')
  const nextBtn = fakeNode('button')
  const track = fakeNode('div')
  track.scrollWidth = 1200
  track.clientWidth = 500
  track.scrollLeft = 0
  track.classList = { add() {}, remove() {} }
  track.scrollBy = ({ left }) => {
    track.scrollLeft = Math.max(0, Math.min(700, track.scrollLeft + left))
    track.emit('scroll', {})
  }
  const carousel = {
    querySelector: (sel) => sel === '.dil-carousel-track' ? track
      : sel === '[data-carousel-nav="prev"]' ? prevBtn
      : sel === '[data-carousel-nav="next"]' ? nextBtn : null,
  }

  /* 2. Cartesian line chart */
  const svg = fakeNode('svg')
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 240 })
  const frame = fakeNode('div')
  frame.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 240 })
  frame.setAttribute('data-dil-chart', JSON.stringify({
    kind: 'cartesian', w: 640, h: 240, left: 60, top: 16, right: 20, bottom: 30,
    plotW: 560, plotH: 194, unit: 'TB/s', valueFormat: '',
    columns: [
      { x: 120, label: 'P100', items: [{ name: '显存带宽', type: 'line', value: 0.72, text: '0.72', color: '#76a947', x: 120, y: 200 }] },
      { x: 320, label: 'H100', items: [{ name: '显存带宽', type: 'line', value: 3.35, text: '3.35', color: '#76a947', x: 320, y: 170 }] },
    ],
  }))
  frame.querySelector = (sel) => (sel === 'svg.dil-chart-svg' ? svg : null)

  /* 3. Overflowing tab bar */
  const tabBar = fakeNode('div')
  tabBar.scrollWidth = 760
  tabBar.clientWidth = 380
  tabBar.scrollLeft = 0

  const root = {
    ownerDocument: doc,
    querySelectorAll: (sel) => sel === '.dil-carousel' ? [carousel]
      : sel === '.dil-tabs-bar, .dil-segmented' ? [tabBar]
      : sel === '.dil-chart-frame[data-dil-chart]' ? [frame] : [],
  }

  const dispose = enhanceDilRoot(root)

  // Overflowing tab bar sets right edge indicator and scrolls horizontally on wheel
  assert.equal(tabBar.getAttribute('data-overflow-left'), null)
  assert.equal(tabBar.getAttribute('data-overflow-right'), 'true')
  let prevented = false
  tabBar.emit('wheel', { deltaX: 0, deltaY: 120, preventDefault() { prevented = true } })
  assert.equal(prevented, true)
  assert.equal(tabBar.scrollLeft, 120)
  assert.equal(tabBar.getAttribute('data-overflow-left'), 'true')
  assert.equal(tabBar.getAttribute('data-overflow-right'), 'true')

  // Initial carousel state: prev hidden, next visible
  assert.equal(prevBtn.getAttribute('data-hidden'), 'true')
  assert.equal(nextBtn.getAttribute('data-hidden'), null)
  nextBtn.emit('click', {})
  assert.ok(track.scrollLeft > 0)
  assert.equal(prevBtn.getAttribute('data-hidden'), null)

  // Hover H100 on chart -> crosshair + halo dot + visible tooltip card
  svg.emit('pointermove', { clientX: 318, clientY: 168 })
  const tooltip = frame.children.find((n) => String(n.className).includes('dil-chart-tooltip'))
  const hoverLayer = svg.children.find((n) => n.getAttribute('class') === 'dil-chart-hover-layer')
  assert.ok(tooltip)
  assert.equal(tooltip.getAttribute('data-visible'), 'true')
  assert.equal(tooltip.children[0].textContent, 'H100')
  assert.equal(tooltip.children[1].children[2].textContent, '3.35 TB/s')
  assert.equal(hoverLayer.children[0].getAttribute('class'), 'dil-chart-crosshair')
  assert.equal(hoverLayer.children[1].getAttribute('class'), 'dil-chart-hover-dot')

  // Pointer leave hides tooltip and clears crosshair
  svg.emit('pointerleave', {})
  assert.equal(tooltip.getAttribute('data-visible'), 'false')
  assert.equal(hoverLayer.children.length, 0)

  dispose()
  assert.equal(tooltip.removed, true)
  assert.equal(hoverLayer.removed, true)
})
