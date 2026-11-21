/**
 * DIL — the operation wire.
 *
 * The runtime never draws. It renders the program's element tree, compares it
 * with the previous one, and emits the differences as this operation stream;
 * a host applies them to whatever component tree it has (React, plain DOM, a
 * terminal). Keeping the wire a plain data structure is what lets one core
 * serve several hosts without any of them knowing about the others.
 *
 * Two properties are load-bearing:
 *
 *   * **Handlers never cross.** A function prop becomes the integer `fn#N`. The
 *     page sends that integer back when the user interacts, so model-written
 *     code is never handed a real DOM object.
 *   * **Strings travel in a side table.** One batch shares one table, so a
 *     streamed update re-sends a few integers rather than the whole document.
 *
 * @module dil-core/ops
 */

/** One op per line on the wire. */
export const OP = Object.freeze({ CREATE: 0, SET: 1, TEXT: 2, PLACE: 3, REMOVE: 4 })

/** Value tags for the per-batch string/primitive table. */
export const VAL = Object.freeze({ VOID: 0, NUMBER: 1, BOOLEAN: 2, STRING: 3, JSON: 4, HANDLER: 5 })

/** Root container id; every op addresses nodes below it. */
export const ROOT_ID = 0

/** Collect strings for one batch so the wire stays a table plus integers. */
export class StringTable {
  constructor() {
    this.values = []
    this.index = new Map()
  }

  add(value) {
    const text = String(value)
    const existing = this.index.get(text)
    if (existing !== undefined) return existing
    const key = this.values.length
    this.values.push(text)
    this.index.set(text, key)
    return key
  }
}

/**
 * Encode one property value into the `[tag, payload]` wire form.
 * @param collectHandler - `(fn) => id`, supplied by the runtime.
 */
export function encodeValue(value, strings, collectHandler) {
  if (value === null || value === undefined) return [VAL.VOID, 0]
  if (typeof value === 'number') return [VAL.NUMBER, Number.isFinite(value) ? value : 0]
  if (typeof value === 'boolean') return [VAL.BOOLEAN, value ? 1 : 0]
  if (typeof value === 'string') return [VAL.STRING, strings.add(value)]
  if (typeof value === 'function') return [VAL.HANDLER, collectHandler(value)]
  try {
    return [VAL.JSON, strings.add(JSON.stringify(value) ?? 'null')]
  } catch {
    return [VAL.VOID, 0]
  }
}

/**
 * Decode one `[tag, payload]` pair back into a value.
 * @param resolveHandler - optional `(id) => fn`, so a page-side handler prop
 *   becomes a callable that posts an interaction back to the runtime.
 */
export function decodeValue(encoded, strings, resolveHandler) {
  if (encoded === undefined || encoded === null) return undefined
  const [tag, payload] = encoded
  switch (tag) {
    case VAL.NUMBER: return payload
    case VAL.BOOLEAN: return payload === 1
    case VAL.STRING: return strings[payload]
    case VAL.JSON:
      try { return JSON.parse(strings[payload]) } catch { return undefined }
    case VAL.HANDLER: return resolveHandler === undefined ? undefined : resolveHandler(payload)
    default: return undefined
  }
}

/**
 * Apply one operation batch to a node map.
 *
 * @param batch - `{ ops, strings }`.
 * @param options - `{ nodes }` (a Map to mutate), `{ root }` (a container to
 *   fill), `{ onHandler }` (resolver for handler ids).
 * @returns the node map, with `children` arrays resolved.
 */
export function decodeTree(batch, options = {}) {
  const nodes = options.nodes ?? new Map()
  const strings = batch.strings ?? []
  const root = options.root ?? null
  const resolve = options.onHandler === undefined ? undefined : (id) => options.onHandler(id)
  const parentOf = (id) => (id === ROOT_ID ? root : nodes.get(id))

  const detach = (node) => {
    const parent = node.parent === undefined ? undefined : parentOf(node.parent)
    if (parent === undefined || parent === null) return
    const order = parent.childrenOrder ?? (parent.childrenOrder = [])
    const at = order.indexOf(node.id)
    if (at !== -1) order.splice(at, 1)
  }

  for (const op of batch.ops ?? []) {
    switch (op[0]) {
      case OP.CREATE:
        nodes.set(op[1], { id: op[1], type: strings[op[2]], props: {}, children: [], childrenOrder: [], parent: ROOT_ID, index: 0, text: null })
        break
      case OP.SET: {
        const node = nodes.get(op[1])
        if (node === undefined) break
        const name = strings[op[2]]
        const value = decodeValue(op[3], strings, resolve)
        if (value === undefined && op[3][0] === VAL.VOID) delete node.props[name]
        else node.props[name] = value
        break
      }
      case OP.TEXT: {
        const node = nodes.get(op[1])
        if (node !== undefined) node.text = strings[op[2]]
        break
      }
      case OP.PLACE: {
        const node = nodes.get(op[1])
        if (node === undefined) break
        detach(node)
        node.parent = op[2]
        node.index = op[3]
        const parent = parentOf(op[2])
        if (parent !== undefined && parent !== null) {
          const order = parent.childrenOrder ?? (parent.childrenOrder = [])
          order.splice(Math.max(0, Math.min(op[3], order.length)), 0, node.id)
        }
        break
      }
      case OP.REMOVE: {
        const stack = [op[1]]
        while (stack.length > 0) {
          const id = stack.pop()
          const node = nodes.get(id)
          if (node === undefined) continue
          detach(node)
          for (const child of node.childrenOrder ?? []) stack.push(child)
          nodes.delete(id)
        }
        break
      }
      default:
        break
    }
  }

  for (const node of nodes.values()) {
    node.children = (node.childrenOrder ?? []).map((id) => nodes.get(id)).filter(Boolean)
  }
  if (root !== null) root.children = (root.childrenOrder ?? []).map((id) => nodes.get(id)).filter(Boolean)
  return nodes
}
