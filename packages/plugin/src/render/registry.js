/**
 * DIL — the renderer registry.
 *
 * The table of component renderers lives here so that every layer can read it
 * without owning it: draw/ modules fill it, render/index.js drives it, and
 * board/ consults it when a panel has to be drawn inside a placed box. The one
 * function that must not be imported directly is renderNode itself — it reads
 * this table, the table's entries may call back into drawing, and a direct
 * import would make that a cycle.
 *
 * The lookup is deliberately late: a module that wrote `import { renderNode }`
 * at load time would capture `undefined` while the table is still being built.
 *
 * @module dil-plugin/render/registry
 */

/** @type {Record<string, (node: object, props: object, ctx: object) => unknown>} */
export const RENDERERS = {}

/** @type {{ renderNode: ((node: object, ctx: object) => unknown) | null }} */
const runtime = { renderNode: null }

/**
 * Register a family of renderers.
 * @param {Record<string, Function>} table - component name to drawing function.
 */
export function register(table) {
  Object.assign(RENDERERS, table)
}

/** The public per-node entry, once render/index.js has installed it. */
export function installRenderNode(fn) {
  runtime.renderNode = fn
}

/** @returns {(node: object, ctx: object) => unknown} */
export function lookup() {
  return runtime.renderNode
}
