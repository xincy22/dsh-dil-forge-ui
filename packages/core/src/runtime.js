/**
 * DIL — the sandboxed runtime.
 *
 * The program the model wrote is code, so it never runs in the page. A Worker
 * (or, in the CLI, a plain scope) evaluates it and produces **operations**;
 * the host applies those operations to its own component tree.
 *
 * This module is the evaluator half:
 *
 *   * **evaluation** — the program is evaluated once with `new Function`, after
 *     `DIL`, `__dil` and the composites are passed in as parameters;
 *   * **hooks** — the React-shaped API the DIL program calls. State lives in
 *     absolute-keyed slots, so it survives every recompilation a stream causes;
 *   * **reconciler** — a small keyed reconciler compares the new tree with the
 *     previous one and encodes the differences as operations. It draws nothing.
 *
 * Runtime-neutral: no Node builtins, no DOM.
 *
 * @module dil-core/runtime
 */

import { OP, VAL, ROOT_ID, StringTable, encodeValue } from './ops.js'

/** The transparent container the compiler emits as `__dil.Fragment`. */
export const FRAGMENT = Symbol.for('dil.fragment')

/** How many cascaded re-renders one interaction may trigger before we stop. */
const MAX_SETTLE_PASSES = 32

/** Deepest tree the walker will expand before giving up on a node. */
const MAX_DEPTH = 64

/**
 * The one reference to dynamic evaluation.
 *
 * Captured while the module is evaluated, which happens before a sandbox
 * removes `Function` from its global scope. That is what lets the loader
 * compile a program once while the program itself never compiles anything.
 */
const DIL_COMPILE = typeof Function === 'function' ? Function : null

/** Best-effort `{ name, message }` for anything throwable. */
function describeError(error) {
  if (error instanceof Error) return { name: error.name, message: error.message }
  return { name: 'Error', message: String(error) }
}

/**
 * Build the runtime that a worker, a frame, or the CLI drives.
 *
 * @param {{ programKey?: string, catalog?: (api: object) => object }} [options]
 * @returns the runtime's small public surface.
 */
export function createDilRuntime(options = {}) {
  const programKey = options.programKey ?? 'body'

  const slots = new Map()
  const handlerIdByFn = new Map()
  const fnByHandlerId = new Map()
  const nodes = new Map()

  let constants = {}
  let appData = {}
  let program = null
  let renderRoot = null
  let previousTree = null
  let nextNodeId = 1
  let nextHandlerId = 1
  let hookCursor = 0
  let dirty = false
  let generation = 0
  let lastError = null

  const pendingEffects = []

  const collectHandler = (fn) => {
    let id = handlerIdByFn.get(fn)
    if (id === undefined) {
      id = nextHandlerId
      nextHandlerId += 1
      handlerIdByFn.set(fn, id)
      fnByHandlerId.set(id, fn)
    }
    return id
  }

  /* ---- hooks ---- */

  function slotAt(explicitKey, position) {
    const key = explicitKey !== undefined && explicitKey !== null ? `@${explicitKey}` : `#${programKey}:${position}`
    let slot = slots.get(key)
    if (slot === undefined) {
      slot = { key, value: undefined, initialised: false, deps: undefined, set: null }
      slots.set(key, slot)
    }
    return slot
  }

  function sameDeps(previous, next) {
    if (!Array.isArray(previous) || !Array.isArray(next)) return false
    if (previous.length !== next.length) return false
    for (let i = 0; i < previous.length; i += 1) if (!Object.is(previous[i], next[i])) return false
    return true
  }

  const NO_PROPS = Object.freeze({})

  function flatten(list, out = []) {
    for (const item of list) {
      if (Array.isArray(item)) { flatten(item, out); continue }
      if (item === null || item === undefined || typeof item === 'boolean') continue
      if (typeof item === 'string' || typeof item === 'number') { out.push(String(item)); continue }
      out.push(item)
    }
    return out
  }

  const jsx = (type, props, ...children) => ({ type, props: props ?? NO_PROPS, children: children.length === 0 ? [] : flatten(children) })

  const DIL = {
    render(element) { renderRoot = element },
    h: jsx,
    Fragment: FRAGMENT,

    useState(initial, hookOptions) {
      const slot = slotAt(hookOptions?.key, hookCursor)
      hookCursor += 1
      if (!slot.initialised) {
        slot.value = typeof initial === 'function' ? initial() : initial
        slot.initialised = true
      }
      if (slot.set === null) {
        // One setter per slot, so handler identity is stable across renders.
        slot.set = (next) => {
          const value = typeof next === 'function' ? next(slot.value) : next
          if (Object.is(value, slot.value)) return
          slot.value = value
          dirty = true
        }
      }
      return [slot.value, slot.set]
    },

    useReducer(reducer, initial, hookOptions) {
      const [state, setState] = DIL.useState(initial, hookOptions)
      return [state, (action) => setState((current) => reducer(current, action))]
    },

    useMemo(compute, deps) {
      const slot = slotAt(undefined, hookCursor)
      hookCursor += 1
      if (!slot.initialised || !sameDeps(slot.deps, deps)) {
        slot.value = compute()
        slot.deps = Array.isArray(deps) ? deps.slice() : deps
        slot.initialised = true
      }
      return slot.value
    },

    useCallback(fn, deps) { return DIL.useMemo(() => fn, deps) },

    useRef(initial) {
      const slot = slotAt(undefined, hookCursor)
      hookCursor += 1
      if (!slot.initialised) {
        slot.value = { current: initial }
        slot.initialised = true
      }
      return slot.value
    },

    useEffect(effect, deps) {
      const slot = slotAt(undefined, hookCursor)
      hookCursor += 1
      if (!slot.initialised || !sameDeps(slot.deps, deps)) {
        slot.deps = Array.isArray(deps) ? deps.slice() : deps
        slot.initialised = true
        pendingEffects.push(effect)
      }
    },

    useConstants() { return constants },

    useAppData(selector) {
      if (typeof selector !== 'function') return appData
      try { return selector(appData) } catch { return undefined }
    },
  }

  Object.freeze(DIL)
  const __dil = Object.freeze({ jsx, Fragment: FRAGMENT })

  // Built inside this runtime so a composite's functions never cross a realm.
  const rawComposites = typeof options.catalog === 'function' ? options.catalog({ __dil, DIL }) : (options.catalog ?? Object.create(null))
  const composites = Object.freeze(Object.assign(Object.create(null), rawComposites))

  /* ---- program loading ---- */

  function loadProgram(input) {
    const previous = { constants, appData }
    const snapshot = new Map()
    for (const [key, slot] of slots) snapshot.set(key, slot.value)
    try {
      if (DIL_COMPILE === null) throw new Error('no dynamic evaluation available')
      const compiled = DIL_COMPILE('__dil', 'DIL', 'GenUI', input.code)
      constants = Object.freeze({ ...(input.constants ?? {}) })
      appData = input.appData ?? {}

      renderRoot = null
      hookCursor = 0
      pendingEffects.length = 0
      compiled(__dil, DIL, composites)
      if (renderRoot === null) throw new Error('program did not call DIL.render')

      program = compiled
      lastError = null
      return settle(true)
    } catch (error) {
      // The last program that worked stays on screen, and hook values are
      // restored so a partial render cannot corrupt state.
      constants = previous.constants
      appData = previous.appData
      for (const [key, value] of snapshot) {
        const slot = slots.get(key)
        if (slot !== undefined) slot.value = value
      }
      lastError = describeError(error)
      return { ok: false, error: lastError, generation }
    }
  }

  function dispatch(payload) {
    const fn = fnByHandlerId.get(payload.handler)
    if (typeof fn !== 'function') {
      return { ok: false, error: { name: 'Error', message: `unknown handler fn#${payload.handler}` }, generation }
    }
    try {
      fn(...(Array.isArray(payload.args) ? payload.args : [payload.args]))
    } catch (error) {
      lastError = describeError(error)
      return { ok: false, error: lastError, generation }
    }
    return settle(false)
  }

  /**
   * Render until the tree stops asking to render again, then encode one batch.
   * Every pass shares one string table and one op log, so a cascaded update
   * rides the same wire message as the interaction that caused it.
   */
  function settle(asFirstRender) {
    dirty = false
    const strings = new StringTable()
    const ops = []
    const first = renderInto(asFirstRender, strings, ops)
    if (!first.ok) return { ...first, generation }
    let passes = 0
    while (dirty && passes < MAX_SETTLE_PASSES) {
      dirty = false
      passes += 1
      const previousSnapshot = previousTree
      const next = renderInto(false, strings, ops)
      if (!next.ok) { previousTree = previousSnapshot; break }
    }
    dirty = false
    return { ok: true, generation, ops, strings: strings.values, stats: stats(), passes }
  }

  function renderInto(asFirstRender, strings, ops) {
    if (program === null) return { ok: false, error: { name: 'Error', message: 'no program loaded' } }
    try {
      renderRoot = null
      hookCursor = 0
      pendingEffects.length = 0
      program(__dil, DIL, composites)
    } catch (error) {
      lastError = describeError(error)
      return { ok: false, error: lastError }
    }
    try {
      encodeTree(asFirstRender, strings, ops)
    } catch (error) {
      lastError = describeError(error)
      return { ok: false, error: lastError }
    }
    return { ok: true }
  }

  function encodeTree(asFirstRender, strings, ops) {
    const element = renderRoot
    const tree = element === null ? null : walk(element, 0)

    if (asFirstRender) {
      generation += 1
      nodes.clear()
      previousTree = null
    }
    if (tree === null) { previousTree = null; return }

    const rootDescriptor = { type: '#root', props: NO_PROPS, children: tree.type === '#fragment' ? tree.children : [tree] }
    previousTree = diffNode(previousTree, rootDescriptor, ROOT_ID, 0, ops, strings)

    for (const effect of pendingEffects.splice(0)) {
      try { effect() } catch { /* an effect failure must not break the render */ }
    }
  }

  function stats() {
    return { nodes: nodes.size, hooks: slots.size, handlers: fnByHandlerId.size }
  }

  /** Walk the rendered element tree into descriptors. */
  function walk(element, depth) {
    if (element === null || element === undefined || typeof element === 'boolean') return null
    if (typeof element === 'string') return { type: '#text', props: NO_PROPS, children: [], text: element }
    if (typeof element === 'number') return { type: '#text', props: NO_PROPS, children: [], text: String(element) }
    if (Array.isArray(element)) {
      const inner = flatten(element.map((child) => walk(child, depth + 1)).filter((child) => child !== null))
      return { type: '#fragment', props: NO_PROPS, children: inner, text: null }
    }
    if (typeof element !== 'object') return null
    if (depth > MAX_DEPTH) return { type: '#unsupported', props: { why: 'nesting-too-deep' }, children: [], text: null }

    const type = element.type
    const props = element.props && typeof element.props === 'object' ? element.props : NO_PROPS
    const children = Array.isArray(element.children) ? element.children : []
    if (type === FRAGMENT) {
      const inner = flatten(children.map((child) => walk(child, depth + 1)).filter((child) => child !== null))
      return { type: '#fragment', props: NO_PROPS, children: inner, text: null }
    }
    if (typeof type === 'function') {
      let produced
      try {
        produced = type({ ...props, children })
      } catch (error) {
        return { type: '#error', props: { message: describeError(error).message }, children: [], text: null }
      }
      return walk(produced, depth + 1)
    }
    if (typeof type !== 'string') return { type: '#unsupported', props: { why: String(type) }, children: [], text: null }

    const composite = Object.prototype.hasOwnProperty.call(composites, type) ? composites[type] : undefined
    if (typeof composite === 'function') {
      let produced
      // Composites are pure: their hook reads must not perturb the body's cursor.
      const savedCursor = hookCursor
      try {
        produced = composite({ ...props, children })
      } catch (error) {
        return { type: '#error', props: { message: describeError(error).message, component: type }, children: [], text: null }
      } finally {
        hookCursor = savedCursor
      }
      return walk(produced, depth + 1)
    }

    const walked = flatten(children.map((child) => walk(child, depth + 1)).filter((child) => child !== null))
    return { type, props, children: walked, text: null }
  }

  function childKey(child) {
    const key = child.props?.key
    return key === undefined || key === null ? null : `k:${String(key)}`
  }

  function sameValue(left, right) {
    if (Object.is(left, right)) return true
    if (typeof left === 'function' || typeof right === 'function') return false
    if (left !== null && right !== null && typeof left === 'object' && typeof right === 'object') {
      try { return JSON.stringify(left) === JSON.stringify(right) } catch { return false }
    }
    return false
  }

  function dropSubtree(node) {
    if (node === null || node === undefined) return
    nodes.delete(node.id)
    if (Array.isArray(node.children)) {
      for (const child of node.children) dropSubtree(child)
    }
  }

  /** Diff one node against its previous incarnation and append operations. */
  function diffNode(previous, next, parentId, index, ops, strings) {
    const reusable = previous !== null && previous !== undefined && previous.type === next.type
    let id
    if (reusable) {
      id = previous.id
    } else {
      if (previous !== null && previous !== undefined) {
        ops.push([OP.REMOVE, previous.id])
        dropSubtree(previous)
      }
      id = nextNodeId
      nextNodeId += 1
      ops.push([OP.CREATE, id, strings.add(next.type)])
      ops.push([OP.PLACE, id, parentId, index])
    }

    if (next.type === '#text') {
      if (!reusable || previous.text !== next.text) ops.push([OP.TEXT, id, strings.add(next.text ?? '')])
      const descriptor = { id, type: next.type, props: NO_PROPS, children: [], text: next.text }
      nodes.set(id, descriptor)
      return descriptor
    }

    if (next.type === '#error') {
      if (!reusable || previous.props.message !== next.props.message) {
        ops.push([OP.SET, id, strings.add('message'), encodeValue(next.props.message, strings, collectHandler)])
      }
      const descriptor = { id, type: next.type, props: next.props, children: [], text: null }
      nodes.set(id, descriptor)
      return descriptor
    }

    const previousProps = reusable ? previous.props : NO_PROPS
    for (const [name, value] of Object.entries(next.props)) {
      if (name === 'children') continue
      if (reusable && sameValue(previousProps[name], value)) continue
      ops.push([OP.SET, id, strings.add(name), encodeValue(value, strings, collectHandler)])
    }
    if (reusable) {
      for (const name of Object.keys(previousProps)) {
        if (name === 'children') continue
        if (!Object.prototype.hasOwnProperty.call(next.props, name)) ops.push([OP.SET, id, strings.add(name), [VAL.VOID, 0]])
      }
    }

    const previousChildren = reusable ? previous.children ?? [] : []
    const byKey = new Map()
    const leftovers = []
    for (const child of previousChildren) {
      const key = childKey(child)
      if (key !== null && !byKey.has(key)) byKey.set(key, child)
      else leftovers.push(child)
    }

    const used = new Set()
    const matched = []
    let leftoverCursor = 0
    for (const child of next.children) {
      const key = childKey(child)
      let match = null
      if (key !== null && byKey.has(key) && !used.has(byKey.get(key))) match = byKey.get(key)
      else {
        while (leftoverCursor < leftovers.length && used.has(leftovers[leftoverCursor])) leftoverCursor += 1
        const candidate = leftovers[leftoverCursor]
        if (candidate !== undefined && candidate.type === child.type) { match = candidate; leftoverCursor += 1 }
      }
      if (match !== null) used.add(match)
      matched.push({ match, child })
    }

    // Remove unmatched previous children BEFORE placing/inserting so client
    // child indices match `currentOrder` exactly when siblings are added/moved.
    const currentOrder = []
    for (const child of previousChildren) {
      if (used.has(child)) {
        currentOrder.push(child.id)
      } else {
        ops.push([OP.REMOVE, child.id])
        dropSubtree(child)
      }
    }

    const nextChildren = []
    let position = 0
    for (const { match, child } of matched) {
      const descriptor = diffNode(match, child, id, position, ops, strings)
      const isExisting = match !== null && match.type === child.type
      if (isExisting) {
        const curIdx = currentOrder.indexOf(descriptor.id)
        if (curIdx !== position) {
          ops.push([OP.PLACE, descriptor.id, id, position])
          if (curIdx !== -1) currentOrder.splice(curIdx, 1)
          currentOrder.splice(position, 0, descriptor.id)
        }
      } else {
        if (match !== null) {
          const oldIdx = currentOrder.indexOf(match.id)
          if (oldIdx !== -1) currentOrder.splice(oldIdx, 1)
        }
        currentOrder.splice(position, 0, descriptor.id)
      }
      nextChildren.push(descriptor)
      position += 1
    }

    const descriptor = { id, type: next.type, props: next.props, children: nextChildren, text: null }
    nodes.set(id, descriptor)
    return descriptor
  }

  return {
    loadProgram,
    dispatch,
    settle,
    describeError,
    /** A batch only when a render was actually pending. */
    tick() {
      if (!dirty) return null
      dirty = false
      const batch = settle(false)
      return batch.ok ? batch : null
    },
    get generation() { return generation },
    get lastError() { return lastError },
    get nodeCount() { return nodes.size },
    get hookCount() { return slots.size },
  }
}
