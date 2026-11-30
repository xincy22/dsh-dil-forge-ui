/**
 * DIL — the runner source.
 *
 * A host starts the runtime in a **Blob Worker** rather than in the page. The
 * Worker is a separate global scope: network, timers and dynamic evaluation are
 * removed from it before the first program runs, and what remains is frozen.
 *
 * The runner source is assembled from the module text a build step supplies,
 * not re-implemented here. Shipping the text keeps one behaviour for every
 * surface: the browser worker, the CLI's in-process sandbox, and any future
 * host run the same code.
 *
 * @module dil-core/worker
 */

/**
 * The body of the Worker.
 *
 * @param {{ ops: string, runtime: string, catalog?: string, composite?: string }} deps
 *   already-flattened module source text, in dependency order.
 * @returns a self-contained script a host can put in a Blob.
 */
export function workerSource(deps) {
  // Dependency order, and every module a caller supplies is included: a
  // composite compiles its own source with compileComposite, so leaving the
  // emit layer out makes every composite fail to build and reach the page as an
  // unknown tag. `parse`, `emit` and `catalog` are directories; a host flattens
  // each one's `index.js` together with the parts it imports.
  const order = ['scan', 'catalog', 'parse', 'emit', 'composite', 'ops', 'runtime']
  const parts = []
  for (const name of order) if (deps[name] !== undefined) parts.push(deps[name])

  return [
    '/* DIL runner. Model-written programs are evaluated here and never in the page. */',
    '(() => {',
    ...parts,
    'const __dilRuntime = createDilRuntime({ programKey: "body", catalog: typeof buildComposites === "function" ? buildComposites : undefined })',
    '/* Captured before lockdown removes messaging from the runner global. */',
    'const __dilPost = self.postMessage.bind(self)',
    'const __dilSend = (message) => { try { __dilPost(message) } catch { /* channel closed */ } }',
    lockdownSource(),
    'const __dilInitialRemoved = __dilLockdown()',
    'const __dilHandler = (event) => {',
    '  const message = event.data || {}',
    '  try {',
    '    if (message.t === \'lockdown\') { const extra = __dilLockdown(); __dilSend({ t: \'locked\', nonce: message.nonce, removed: [...new Set(__dilInitialRemoved.concat(extra))] }); return }',
    '    if (message.t === \'program\') { const result = __dilRuntime.loadProgram(message); __dilSend({ t: \'batch\', nonce: message.nonce, firstRender: true, ...result }); return }',
    '    if (message.t === \'event\') { const result = __dilRuntime.dispatch(message); __dilSend({ t: \'batch\', nonce: message.nonce, ...result }); return }',
    '    if (message.t === \'rerender\') { const result = __dilRuntime.settle(false); __dilSend({ t: \'batch\', nonce: message.nonce, ...result }); return }',
    '    if (message.t === \'ping\') { __dilSend({ t: \'pong\', nonce: message.nonce }); return }',
    '    __dilSend({ t: \'error\', nonce: message.nonce, error: { name: \'Error\', message: \'unknown message \' + message.t } })',
    '  } catch (error) {',
    '    __dilSend({ t: \'error\', nonce: message.nonce, error: __dilRuntime.describeError(error) })',
    '  }',
    '}',
    'const __dilNativeEvents = typeof WorkerGlobalScope !== \'undefined\' && typeof self.addEventListener === \'function\'',
    'if (__dilNativeEvents) { self.addEventListener(\'message\', __dilHandler) } else { self.onmessage = __dilHandler }',
    '__dilLockdownMessaging(__dilNativeEvents)',
    '})()',
  ].join('\n;\n')
}

/**
 * Everything the runner global gives up before the first program runs.
 *
 * `postMessage` and the message listener are captured first inside the runner
 * closure; then every network, timer, worker, messaging, and dynamic-eval
 * binding is deleted or shadowed with a non-configurable `undefined` own
 * property so prototype-inherited Web Worker APIs are unreachable from
 * model-written code.
 */
export function lockdownSource() {
  return `function __dilNeuter(target, name) {
  if (target === null || target === undefined) return false
  if (!(name in target) && target[name] === undefined) return false
  let blocked = false
  try {
    if (Object.prototype.hasOwnProperty.call(target, name)) {
      if (delete target[name]) blocked = true
    }
  } catch { /* try shadow */ }
  if (target[name] !== undefined) {
    try {
      Object.defineProperty(target, name, { value: undefined, writable: false, configurable: false, enumerable: false })
      blocked = true
    } catch {
      try {
        Object.defineProperty(target, name, { value: undefined, writable: false, configurable: true, enumerable: false })
        blocked = true
      } catch {
        try { target[name] = undefined; blocked = target[name] === undefined } catch { /* non-writable */ }
      }
    }
  }
  return blocked || (!(name in target) && target[name] === undefined) || target[name] === undefined
}
function __dilLockdown() {
  const removed = []
  const names = [
    'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts',
    'Request', 'Response', 'Headers', 'WebTransport', 'scheduler',
    'setTimeout', 'setInterval', 'setImmediate', 'requestAnimationFrame',
    'caches', 'indexedDB', 'Worker', 'SharedWorker', 'MessageChannel',
    'BroadcastChannel', 'WebAssembly', 'navigator', 'location', 'eval', 'Function',
  ]
  for (const name of names) {
    let hit = false
    try {
      if (__dilNeuter(self, name)) hit = true
      if (typeof globalThis !== 'undefined' && globalThis !== self && __dilNeuter(globalThis, name)) hit = true
    } catch { /* non-configurable */ }
    if (hit) removed.push(name)
  }
  return removed
}
function __dilLockdownMessaging(lockOnMessage) {
  const messaging = ['postMessage', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'close']
  if (lockOnMessage) messaging.push('onmessage')
  for (const name of messaging) {
    try {
      __dilNeuter(self, name)
      if (typeof globalThis !== 'undefined' && globalThis !== self) __dilNeuter(globalThis, name)
    } catch { /* non-configurable */ }
  }
}`
}
