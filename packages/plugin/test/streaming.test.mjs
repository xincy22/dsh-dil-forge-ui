/**
 * A fence that is still being written.
 *
 * The model streams a reply token by token, so the fence layer is re-rendered
 * with longer code many times. Two properties have to hold, and neither is
 * visible from a single render:
 *
 *   1. an unfinished document still produces a card: the compiler accepts any
 *      prefix and closes what is open;
 *   2. between the new code and the new batch, the previous card stays mounted
 *      instead of reverting to the code block.
 *
 * Property 2 is why the loader does not clear the tree: clearing it would show
 * the code block for one frame on every chunk.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { compileDil } from 'dil-core'
import { installWorkerGlobals } from './worker-harness.mjs'
import { createSandbox } from '../src/sandbox.js'
import { decodeBatch, renderBatch } from '../src/render/index.js'

const REACT = {
  createElement: (type, props, ...children) => ({ type, props: props === null || props === undefined ? {} : props, children }),
}

/** Compile one prefix, run it in the runner, and paint the result. */
async function paint(source, runner) {
  const compiled = compileDil(source)
  const batches = []
  const channel = createSandbox({
    source: runner,
    onMessage: (message) => { batches.push(message) },
  })
  assert.ok(channel !== null, 'no runner')
  channel.post({ t: 'program', code: compiled.code, constants: compiled.constants })
  await new Promise((resolve) => setTimeout(resolve, 20))
  const batch = batches.find((message) => message.firstRender === true)
  assert.ok(batch, 'the runner never answered for a prefix of ' + source.length + ' chars')
  const nodes = new Map()
  decodeBatch(batch, nodes)
  return renderBatch({ ops: [], strings: [] }, { h: REACT.createElement, nodes }).element
}

test('every streaming prefix renders a card, never an error', async () => {
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const { RUNNER_SOURCE } = await import('../src/generated/runner-source.js')
    const full = [
      '## Team plan',
      '',
      'The yearly total is \\(C = s \\times 29\\)',
      '',
      '{@body const [seats, setSeats] = DIL.useState(8)}',
      '',
      '<box border padding={2}>',
      '  <slider min={1} max={50} value={seats} onChange={setSeats}/>',
      '</box>',
    ].join('\n')

    // Four prefixes, including one that stops inside an unclosed tag.
    for (const cut of [40, 120, 200, full.length]) {
      const painted = await paint(full.slice(0, cut), RUNNER_SOURCE)
      assert.ok(Array.isArray(painted), 'prefix ' + cut + ' produced no element list')
      assert.ok(painted.length > 0, 'prefix ' + cut + ' produced an empty card')
    }
  } finally {
    dispose()
  }
})

test('the formula survives a prefix that stops mid-paragraph', async () => {
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const { RUNNER_SOURCE } = await import('../src/generated/runner-source.js')
    // Cut right after the closing delimiter, before the paragraph ends.
    const source = 'The ratio is \\(\\frac{a}{b}\\) and the rest is still com'
    const painted = await paint(source, RUNNER_SOURCE)
    const texts = []
    const walk = (items) => {
      if (Array.isArray(items)) { for (const item of items) walk(item); return }
      if (items === null || items === undefined) return
      if (typeof items !== 'object') { if (typeof items === 'string') texts.push(items); return }
      walk(items.children)
    }
    walk(painted)
    assert.ok(texts.some((text) => text.includes('\\frac{a}{b}')), 'the formula was lost in the stream')
  } finally {
    dispose()
  }
})
