/**
 * DIL — the node model.
 *
 * Four node kinds, and nothing else: a component instance, a static text run, a
 * JavaScript expression, and a LaTeX run. `emit` walks exactly these; `parse`
 * produces exactly these.
 *
 * @module dil-core/parse/nodes
 */

/* ------------------------------------------------------------------ *
 * Node model
 * ------------------------------------------------------------------ */

/** `{ kind: 'el', tag, props, children }` — one component instance. */
export function element(tag, props, children) {
  return { kind: 'el', tag, props, children }
}

/** `{ kind: 'text', text }` — static text; lands in the constants table. */
export function textNode(text) {
  return { kind: 'text', text }
}

/** `{ kind: 'expr', code }` — a JavaScript expression evaluated at render time. */
export function exprNode(code) {
  return { kind: 'expr', code }
}

/** `{ kind: 'math', tex, display }` — a LaTeX run, rendered by the host. */
export function mathNode(tex, display) {
  return { kind: 'math', tex, display }
}
