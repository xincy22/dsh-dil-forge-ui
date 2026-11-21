/**
 * The runner, executed.
 *
 * workerSource() assembles a script that a host puts in a Blob Worker. Nothing
 * here can be checked by reading it: the interesting failure is the assembled
 * script not running at all — a stray import, a name collision after flattening,
 * lockdown removing something the runtime still needs.
 *
 * So this test flattens the two modules the runner needs, builds the real
 * runner source, and evaluates it in a fake Worker global. A message in, a
 * batch of operations out, over the same protocol the browser uses.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

import { compileDil } from '../src/compile.js'
import { workerSource } from '../src/worker.js'

const here = dirname(fileURLToPath(import.meta.url))

/**
 * One ES module as a fragment that can be concatenated into one scope.
 *
 * The convention is narrow on purpose: single-line imports with no side effects
 * (dropped — the imported names are simply in scope after flattening) and
 * `export` keywords on declarations. Anything wider would need a bundler.
 */
function flatten(source) {
  return source
    .replace(/^[ \t]*import[\s\S]*?from[^\n]*\n/gm, '')
    .replace(/^[ \t]*export\s+\{[^}]*\}\s*(from[^\n]*)?;?[ \t]*\n/gm, '')
    .replace(/^[ \t]*export\s+(?=(const|let|var|function|class|async)\b)/gm, '')
}

/** The runner source, built from the shipped modules in dependency order. */
async function runnerSource() {
  const names = ['scan', 'catalog', 'compile', 'composite', 'ops', 'runtime']
  const deps = {}
  for (const name of names) deps[name] = flatten(await readFile(resolve(here, '..', 'src', name + '.js'), 'utf8'))
  return workerSource(deps)
}

/** Evaluate a runner in a fake Worker global and return the messages it sent. */
async function boot() {
  const source = await runnerSource()
  const sent = []
  const listeners = []
  const self = {
    postMessage(message) { sent.push(message) },
    addEventListener() {},
    set onmessage(handler) { listeners.push(handler) },
    get onmessage() { return listeners[listeners.length - 1] },
  }
  runInNewContext(source, { self, globalThis: self, console, Symbol, Object, Array, String, Number, JSON, Math, Map, Set, Proxy, Reflect, Error, TypeError, Function, Promise, WeakMap })
  return {
    sent,
    send(message) { for (const listener of listeners) listener({ data: message }) },
  }
}

test('the assembled runner boots and answers a lockdown request', async () => {
  const worker = await boot()
  worker.send({ t: 'lockdown', nonce: 1 })
  const locked = worker.sent.find((message) => message.t === 'locked')
  assert.ok(locked, 'the runner never answered lockdown')
  assert.equal(locked.nonce, 1)
  assert.ok(Array.isArray(locked.removed))
})

test('the runner loads a compiled program and answers with operations', async () => {
  const worker = await boot()
  const compiled = compileDil('## Title\n\n<slider min={1} max={9} value={3}/>')
  worker.send({ t: 'program', nonce: 2, code: compiled.code, constants: compiled.constants })
  const batch = worker.sent.find((message) => message.t === 'batch')
  assert.ok(batch, 'the runner never answered with a batch')
  assert.equal(batch.ok, true)
  assert.equal(batch.firstRender, true)
  assert.ok(batch.ops.length > 0, 'the batch carried no operations')
  assert.ok(batch.strings.includes('slider'))
})

test('the runner dispatches an interaction without a model call', async () => {
  const worker = await boot()
  const source = [
    '{@body const [n, setN] = DIL.useState(3)}',
    '<slider min={1} max={9} value={n} onChange={setN}/>',
  ].join('\n')
  const compiled = compileDil(source)
  worker.send({ t: 'program', nonce: 3, code: compiled.code, constants: compiled.constants })
  const first = worker.sent.find((message) => message.t === 'batch' && message.firstRender === true)
  assert.ok(first)

  // The handler id the runtime handed out in the first batch.
  const handlerOp = first.ops.find((op) => op[0] === 1 && Array.isArray(op[3]) && op[3][0] === 5)
  assert.ok(handlerOp, 'the slider did not receive a handler id')
  worker.send({ t: 'event', nonce: 4, handler: handlerOp[3][1], args: [7] })
  const second = worker.sent.filter((message) => message.t === 'batch')[1]
  assert.equal(second.ok, true)
  assert.ok(second.ops.length > 0, 'the interaction produced no operations')
  assert.ok(!second.ops.some((op) => op[0] === 0), 'the interaction recreated nodes')
})

test('the runner reports an unknown message instead of crashing', async () => {
  const worker = await boot()
  worker.send({ t: 'nonsense', nonce: 5 })
  const error = worker.sent.find((message) => message.t === 'error')
  assert.ok(error)
  assert.match(error.error.message, /unknown message/)
})
test('a composite expands inside the runner instead of reaching the page', async () => {
  const worker = await boot()
  // statRow is written in DIL and compiled by the runtime itself, so the runner
  // needs composite.js *and* compile.js; leaving one out turns this into an
  // unknown tag on the page.
  const compiled = compileDil('<statRow items={[{label:"Seats", value:8}]}/>')
  worker.send({ t: 'program', nonce: 7, code: compiled.code, constants: compiled.constants })
  const batch = worker.sent.find((message) => message.t === 'batch')
  assert.ok(batch, 'the runner never answered')
  assert.equal(batch.ok, true)
  assert.ok(!batch.strings.includes('statRow'), 'the composite reached the page unexpanded')
  assert.ok(batch.strings.includes('stat'), 'the composite did not lower to its catalog parts')
})
