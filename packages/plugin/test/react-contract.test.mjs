/**
 * The renderer under the real React.
 *
 * Every other test in this package draws with a stub element factory that
 * builds plain objects. A stub accepts anything, so it cannot see the rules
 * React enforces before it paints:
 *
 *   * a void element (`input`, `img`) must carry no children at all — not
 *     `[]`, not `undefined`, not a string;
 *   * a `<textarea>` with children is read as `defaultValue`, which collides
 *     with the `value` a bound field also carries.
 *
 * `el()` used to hand `children` through unconditionally, always as an array,
 * so an empty `[]` still counted. Every slider, checkbox, radio, image, avatar
 * and textarea threw on the first frame — React error #137 for the first two —
 * and the whole fence vanished, while all the stub-based tests stayed green.
 *
 * This file renders the same trees through `react-dom/server`, so React itself
 * is the judge instead of a shape we invented. Two layers:
 *
 *   1. named cases for the components that carry a void element or a value tag,
 *      so a failure names the component a reader cares about;
 *   2. a sweep over the whole catalog, so a component added later cannot
 *      reintroduce the defect without anyone remembering to add a case.
 *
 * @see https://react.dev/errors/137
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { COMPONENTS, compileDil } from 'dil-core'
import { installWorkerGlobals } from './worker-harness.mjs'
import { createSandbox } from '../src/sandbox.js'
import { decodeBatch, renderBatch } from '../src/render/index.js'

/** Paint one DIL source the way the web shell does: real React as the factory. */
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
    return renderBatch({ ops: [], strings: [] }, { h: React.createElement, nodes }).element
  } finally {
    dispose()
  }
}

/** The whole path — compile, run, decode, draw — then React's own renderer. */
async function markup(source) {
  return renderToStaticMarkup(await paint(source))
}

/** The tags React refuses children on, as of React 18. */
const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
])

/* ---- the named cases: one per failure mode the sweep found ---- */

test('a slider reaches markup under the real React', async () => {
  const html = await markup('<slider value={40} max={100} label="Seats"/>')
  assert.match(html, /<input[^>]*type="range"/, 'the range input was not rendered')
  assert.match(html, /Seats/, 'the slider label was lost')
})

test('a checkbox reaches markup under the real React', async () => {
  const html = await markup('<checkbox checked={true} label="Agree"/>')
  assert.match(html, /<input[^>]*type="checkbox"/, 'the checkbox input was not rendered')
  assert.match(html, /Agree/, 'the checkbox label was lost')
})

test('radio buttons reach markup under the real React', async () => {
  const html = await markup('<radio options={["a", "b"]} value="a"/>')
  const inputs = html.match(/<input[^>]*type="radio"/g) || []
  assert.equal(inputs.length, 2, 'one radio input per option was expected')
})

test('an image reaches markup under the real React', async () => {
  const html = await markup('<image src="/pixel.png" alt="a pixel"/>')
  assert.match(html, /<img[^>]*src="\/pixel.png"/, 'the image was not rendered')
})

test('an avatar with a source reaches markup under the real React', async () => {
  const html = await markup('<avatar name="Ada" src="/ada.png"/>')
  assert.match(html, /<img[^>]*src="\/ada.png"/, 'the avatar image was not rendered')
})

test('a textarea with a value renders under the real React', async () => {
  // Not a void element, but the same React rule family: react-dom reads a
  // `<textarea>`'s children as `defaultValue`, and a field that carries both
  // `value` and children throws. A stub factory accepts that; React does not.
  const html = await markup('<textarea label="Notes" value="hello"/>')
  assert.match(html, /<textarea[^>]*>hello<\/textarea>/, 'the textarea did not keep its value')
})

/* ---- the rule itself, stated once per painted tree ---- */

test('no void element the renderer emits carries children', async () => {
  // react-dom/server is the authority above; this walks the same tree and names
  // every offending tag in one message, which is what a future regression needs.
  // React's rule is presence, not length: `children={[]}` throws for the same
  // reason a string does, which is exactly how an empty array slipped through.
  const painted = await paint(
    '<box><slider value={1}/><checkbox/><radio options={["a"]}/><image src="/a.png"/><avatar name="B" src="/b.png"/></box>',
  )
  const offenders = []
  const walk = (node) => {
    if (Array.isArray(node)) { node.forEach(walk); return }
    if (node === null || node === undefined || typeof node !== 'object') return
    const children = node.props === undefined || node.props === null ? undefined : node.props.children
    if (VOID_TAGS.has(node.type) && children !== undefined && children !== null) {
      offenders.push(node.type + ' ' + JSON.stringify(children).slice(0, 24))
    }
    walk(children)
  }
  walk(painted)
  assert.deepEqual(offenders, [], 'void elements carrying children: ' + offenders.join(', '))
})

/* ---- the control: a tree of nothing but containers and text ---- */

test('a container-only component renders under the real React', async () => {
  // The same code path, with no void element in it. This one passed before the
  // fix as well; it is here so a future failure points at the factory rather
  // than at a single component family.
  const html = await markup('<box padding={3}><text>plain</text></box>')
  assert.match(html, /<div[^>]*class="dil-el[^"]*"/, 'the box was not rendered')
  assert.match(html, /plain/, 'the text was lost')
})

/* ---- the sweep: every catalog component, minimal markup, real React ---- */

/**
 * Bare markup for one catalog component.
 *
 * The catalog says whether a component takes children, so this stays valid as
 * entries change: a container gets one text child, everything else the bare tag.
 * A prop-less render is the widest net available without hand-writing fixtures,
 * because it makes every renderer walk every branch it can reach with nothing
 * supplied.
 */
function bareMarkup(name) {
  const entry = COMPONENTS[name]
  if (entry !== undefined && entry.children === 'none') return '<' + name + '/>'
  return '<' + name + '><text>child</text></' + name + '>'
}

test('every catalog component renders through the real React', async () => {
  const dispose = await installWorkerGlobals(globalThis)
  const failures = []
  try {
    const { RUNNER_SOURCE } = await import('../src/generated/runner-source.js')
    // One sandbox for the whole sweep: it answers synchronously in this
    // harness, so booting a worker per component would only cost time.
    const batches = []
    const channel = createSandbox({ source: RUNNER_SOURCE, onMessage: (message) => { batches.push(message) } })
    assert.ok(channel !== null, 'no runner')
    const names = Object.keys(COMPONENTS)
    for (const name of names) {
      const source = bareMarkup(name)
      let element
      try {
        const compiled = compileDil(source)
        batches.length = 0
        channel.post({ t: 'program', code: compiled.code, constants: compiled.constants })
        await new Promise((resolve) => setTimeout(resolve, 20))
        const batch = batches.find((m) => m.firstRender === true)
        if (batch === undefined) { failures.push(name + ': the runner never answered'); continue }
        if (batch.ok !== true) { failures.push(name + ': the runtime refused the program — ' + JSON.stringify(batch.error)); continue }
        const nodes = new Map()
        decodeBatch(batch, nodes)
        element = renderBatch({ ops: [], strings: [] }, { h: React.createElement, nodes }).element
      } catch (error) {
        failures.push(name + ': ' + error.message)
        continue
      }
      try {
        renderToStaticMarkup(element)
      } catch (error) {
        failures.push(name + ': ' + error.message)
      }
    }
    channel.dispose()
  } finally {
    dispose()
  }
  assert.deepEqual(failures, [], 'components React refused:\n  ' + failures.join('\n  '))
})
