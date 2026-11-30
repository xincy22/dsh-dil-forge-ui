/**
 * Regression tests for plugin host, repair chain, fences, and zero-warning React rendering.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { compileDil, buildComposites } from 'dil-core'
import { createDilRuntime } from 'dil-core/runtime'
import { decodeBatch, renderBatch } from 'dil-core/render'
import { Config, inspectReply, latestReply } from '../src/host.js'
import { LEVELS, levelOf } from '../src/repair/levels.js'
import { createRepairCoordinator } from '../src/repair/coordinator.js'
import { collectFences } from '../src/repair/fences.js'

test('levelOf gives HARD precedence over SOFT regardless of code order', () => {
  assert.equal(levelOf(['unknown_component', 'load_program_failed']), LEVELS.HARD)
  assert.equal(levelOf(['unknown_prop', 'unknown_component']), LEVELS.SOFT)
  assert.equal(levelOf(['unknown_prop']), LEVELS.WEAK)
})

test('repair coordinator builds per-block prompts and keeps read-only queries side-effect free', async () => {
  const seenPrompts = []
  const coord = createRepairCoordinator({
    sessionLimit: 2,
    request: async ({ prompt, problem }) => {
      seenPrompts.push({ index: problem.index, prompt })
      return '```dil\n<text>fixed-' + problem.index + '</text>\n```'
    },
  })
  // Read-only queries on unseen sessions must not pollute the session map
  assert.deepEqual(coord.records('ghost-1'), [])
  assert.deepEqual(coord.attempts('ghost-2'), [])
  assert.deepEqual(coord.pending('ghost-3'), { live: 0, stale: 0 })
  assert.deepEqual(coord.sessions(), [])

  const reply = 'First:\n```dil\n<bogusA/>\n```\nSecond:\n```dil\n<bogusB/>\n```'
  const report = inspectReply(reply)
  const out = await coord.repair('s1', { reply, report })
  assert.equal(out.results.length, 2)
  assert.equal(seenPrompts.length, 2)
  assert.ok(seenPrompts[0].prompt.includes('第 1 个') && !seenPrompts[0].prompt.includes('第 2 个'))
  assert.ok(seenPrompts[1].prompt.includes('第 2 个') && !seenPrompts[1].prompt.includes('第 1 个'))
})

test('collectFences matches closing fence length and skips inner shorter fences', () => {
  const md = [
    '````dil',
    '<codeblock language="md">',
    '```js',
    'const x = 1',
    '```',
    '</codeblock>',
    '````',
  ].join('\n')
  const fences = collectFences(md)
  assert.equal(fences.length, 1)
  assert.equal(fences[0].closed, true)
  assert.ok(fences[0].code.includes('const x = 1'))
})

test('latestReply skips empty tool-call assistant messages and Config rejects non-string style', () => {
  const session = {
    snapshotEvents: () => [
      { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: '```dil\n<text>hi</text>\n```' }] } } },
      { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'tool-call', id: 't1' }] } } },
    ],
  }
  const latest = latestReply(session)
  assert.ok(latest && latest.text.includes('<text>hi</text>'))

  const bad = Config['~standard'].validate({ style: 123 })
  assert.ok(Array.isArray(bad.issues) && bad.issues.length > 0)
})

test('rendering complex DIL cards under real React emits zero console warnings', () => {
  const doc = [
    '{@body const [n, setN] = DIL.useState(8)}',
    '<card title="Zero Warning Check" padding={4} gap={3}>',
    '  <slider min={1} max={20} value={n} onChange={setN} label="Seats" marks={[1, 10, 20]}/>',
    '  <statRow items={[{ label: "A", value: n }, { label: "B", value: 2 }]}/>',
    '  <sparkline data={[1, 4, 2, 7]} area={true} last={true}/>',
    '  <codeblock language="python" highlight={true}># comment\ndef f(x): return x</codeblock>',
    '  <kv layout="row" divided items={[{ label: "K1", value: "V1" }, { label: "K2", value: "V2" }]}/>',
    '  <board><node id="a" title="A"/><node id="b" title="B"/><edge from="a" to="b" label="go"/></board>',
    '</card>',
  ].join('\n')
  const compiled = compileDil(doc)
  const runtime = createDilRuntime({ catalog: buildComposites })
  const batch = runtime.loadProgram({ code: compiled.code, constants: compiled.constants })
  assert.equal(batch.ok, true)
  const nodes = new Map()
  decodeBatch(batch, nodes)
  const painted = renderBatch({ ops: [], strings: [] }, { h: React.createElement, nodes }).element

  const warnings = []
  const origError = console.error
  const origWarn = console.warn
  console.error = (...args) => warnings.push(args.join(' '))
  console.warn = (...args) => warnings.push(args.join(' '))
  try {
    const html = renderToStaticMarkup(React.createElement(React.Fragment, null, ...painted))
    assert.ok(html.includes('Zero Warning Check'))
  } finally {
    console.error = origError
    console.warn = origWarn
  }
  assert.deepEqual(warnings, [], 'unexpected React warnings: ' + warnings.join('\n'))
})
