/**
 * A Worker for tests.
 *
 * The browser half no longer evaluates model-written code in the page: it posts
 * the program to a Worker built from a Blob. Node has neither Worker nor Blob,
 * so the layer correctly refuses to render there. A test that wants to see a
 * card therefore has to provide both, and the honest way is to run the real
 * runner source in a separate vm scope over the same message protocol.
 *
 * Nothing here mimics a browser: it is the smallest pair of globals the
 * platform contract needs.
 */
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

const here = dirname(fileURLToPath(import.meta.url))
const runnerPath = resolve(here, '..', 'src', 'generated', 'runner-source.js')

let cached = null

/** The generated runner text, unwrapped from its module. */
export async function runnerText() {
  if (cached !== null) return cached
  const source = await readFile(runnerPath, 'utf8')
  const at = source.indexOf('export const RUNNER_SOURCE = ')
  if (at === -1) throw new Error('runner-source.js does not export RUNNER_SOURCE')
  const literal = source
    .slice(at + 'export const RUNNER_SOURCE = '.length)
    .trim()
    .replace(/;\s*$/, '')
  cached = JSON.parse(literal)
  return cached
}

/** Install the worker globals a browser provides; returns a disposer. */
export async function installWorkerGlobals(target) {
  const source = await runnerText()
  const previous = {}
  for (const name of ['Worker', 'Blob', 'URL']) previous[name] = target[name]

  const blobs = new Map()
  let next = 0

  class FakeBlob {
    constructor(parts) { this.text = parts.join('') }
  }

  class FakeWorker {
    constructor(blob) {
      const listeners = []
      this.listeners = listeners
      const scope = {}
      Object.defineProperties(scope, {
        postMessage: { value: (message) => { for (const listener of listeners) listener({ data: message }) }, enumerable: true },
        addEventListener: { value: () => {}, enumerable: true },
        onmessage: { get: () => scope.handler, set: (value) => { scope.handler = value }, enumerable: true },
      })
      this.scope = scope
      runInNewContext(blob.text, {
        self: scope,
        globalThis: scope,
        console,
        Symbol, Object, Array, String, Number, Boolean, JSON, Math, Map, Set, WeakMap, WeakSet,
        Proxy, Reflect, Error, TypeError, RangeError, Function, Promise, Date, RegExp,
      })
    }

    addEventListener(type, handler) { if (type === 'message') this.listeners.push(handler) }

    removeEventListener(type, handler) {
      if (type !== 'message') return
      const at = this.listeners.indexOf(handler)
      if (at !== -1) this.listeners.splice(at, 1)
    }

    postMessage(message) { this.scope.onmessage({ data: message }) }

    terminate() { this.listeners.length = 0 }
  }

  target.Blob = FakeBlob
  target.URL = {
    createObjectURL(blob) { const id = 'blob:' + next; next += 1; blobs.set(id, blob); return id },
    revokeObjectURL(id) { blobs.delete(id) },
  }
  target.Worker = class extends FakeWorker {
    constructor(url) {
      const blob = blobs.get(url)
      if (blob === undefined) throw new Error('unknown blob url ' + url)
      super(blob)
    }
  }

  return () => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete target[name]
      else target[name] = value
    }
  }
}
