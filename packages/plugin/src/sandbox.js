/**
 * DIL - the sandbox channel.
 *
 * The program the model wrote is code. Running it in the page would hand it the
 * page's cookies, tokens and DOM, so it runs in a Worker built from a Blob: a
 * separate global scope from which network, timers, messaging and dynamic
 * evaluation are removed before the first program runs.
 *
 * The page keeps the node map, the element tree and the React mount; the Worker
 * holds the runtime and therefore every piece of model state. They speak in
 * operations.
 *
 * If a Worker cannot be started (a locked-down page, a missing Blob), the
 * channel returns null rather than silently evaluating the program here: a
 * silent fallback would be indistinguishable from the sandbox working, which is
 * the one thing this module exists to prevent.
 *
 * @module dil-plugin/sandbox
 */

/** How long to wait for the runner to boot before posting anyway. */
const BOOT_TIMEOUT_MS = 4000

/**
 * Start a sandboxed channel.
 *
 * @param {{ source: string, onMessage: (message: object) => void }} options
 *   source is the runner text (`RUNNER_SOURCE`); onMessage receives every batch.
 * @returns {null | { post: (message: object) => void, dispose: () => void }}
 *   null when this page cannot start a Worker.
 */
export function createSandbox(options) {
  const source = options === undefined || options.source === undefined ? '' : String(options.source)
  const onMessage = options === undefined ? undefined : options.onMessage
  if (source === '') return null
  if (typeof Worker !== 'function' || typeof Blob !== 'function') return null
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null

  let url
  let worker
  try {
    url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    worker = new Worker(url)
  } catch {
    if (url !== undefined) URL.revokeObjectURL(url)
    return null
  }

  let disposed = false
  let booted = false
  const queued = []
  let timer = null

  const flush = () => {
    if (disposed) return
    booted = true
    for (const message of queued.splice(0)) sendNow(message)
  }

  const listener = (event) => {
    if (disposed) return
    const message = event.data === undefined ? {} : event.data
    if (message.t === 'locked') {
      if (timer !== null) { clearTimeout(timer); timer = null }
      if (url !== undefined) {
        try { URL.revokeObjectURL(url) } catch { /* already revoked */ }
        url = undefined
      }
      flush()
      return
    }
    if (typeof onMessage === 'function') onMessage(message)
  }
  const errorListener = (event) => {
    if (disposed) return
    if (timer !== null) { clearTimeout(timer); timer = null }
    if (typeof onMessage === 'function') {
      const msg = event && typeof event.message === 'string' && event.message !== ''
        ? event.message : 'worker failed'
      onMessage({ ok: false, error: { name: 'WorkerError', message: msg } })
    }
  }
  worker.addEventListener('message', listener)
  worker.addEventListener('error', errorListener)
  worker.addEventListener('messageerror', errorListener)

  function sendNow(message) {
    try { worker.postMessage(message) } catch { /* channel closed */ }
  }

  function post(message) {
    if (disposed) return
    // Nothing reaches the runtime before lockdown has run: a program evaluated
    // first would be evaluated with the full global scope.
    if (!booted) { queued.push(message); return }
    sendNow(message)
  }

  if (typeof setTimeout === 'function') {
    // A runner that never answers must not stall the fence: after the timeout
    // the queue drains and the runtime reports its own failure.
    timer = setTimeout(flush, BOOT_TIMEOUT_MS)
  }

  // Lockdown is the gate, not something that waits behind it.
  sendNow({ t: 'lockdown' })

  return {
    post,
    dispose() {
      disposed = true
      queued.length = 0
      if (timer !== null) { clearTimeout(timer); timer = null }
      try {
        worker.removeEventListener('message', listener)
        worker.removeEventListener('error', errorListener)
        worker.removeEventListener('messageerror', errorListener)
        worker.terminate()
      } catch { /* already gone */ }
      try {
        if (url !== undefined) {
          URL.revokeObjectURL(url)
          url = undefined
        }
      } catch { /* already revoked */ }
    },
  }
}
