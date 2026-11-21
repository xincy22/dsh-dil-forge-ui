/**
 * DIL — the wire, decoded.
 *
 * core/src/ops.js owns the operation encoding and its decoder. This module adds
 * only what the host has to keep across batches: the per-card root container,
 * because decodeTree takes the root as an argument and never stores it in the
 * node map. A later batch still has to place children under the root the earlier
 * one filled, so the root travels with the node map.
 *
 * Nothing here draws. The contract is one direction: decodeBatch turns a batch
 * into a node tree and returns it, and no renderer is imported by this file.
 *
 * @module dil-plugin/render/decode
 */
import { ROOT_ID, decodeTree } from 'dil-core/ops'

const roots = new WeakMap()

function rootFor(nodes) {
  let root = roots.get(nodes)
  if (root === undefined) {
    root = { id: ROOT_ID, type: '#root', props: {}, childrenOrder: [], children: [], parent: undefined }
    roots.set(nodes, root)
  }
  return root
}

/**
 * Apply one batch to a node map.
 *
 * A thin wrapper: core's decodeTree does the work, this only supplies the root
 * container that decodeTree expects from the caller.
 *
 * A handler property travels on the wire as an id, and becomes a callable only
 * when a resolver is supplied. There are two possible sources for that resolver
 * and they are not equal:
 *
 *   * `options.onHandler` — injected by the caller (the host that owns the
 *     channel). It is the trusted, live one: it posts the interaction back to
 *     the runtime that produced the ids.
 *   * `batch.onHandler` — travelling with the batch itself. Useful for a
 *     self-contained message, but it arrives over the same wire the ids did.
 *
 * **The caller's resolver wins.** When both are present it is used for every
 * handler id in the batch, and the batch's own is not called at all: a stale or
 * substituted one must never override the channel the host controls.
 *
 * @param {object} batch - { ops, strings, onHandler? } as the runtime emitted it.
 * @param {Map} [nodes] - node map to update across batches.
 * @param {object} [options] - { onHandler? } — the caller's resolver, which
 *   takes precedence over `batch.onHandler`.
 * @returns {{ nodes: Map, root: object }}
 */
export function decodeBatch(batch, nodes = new Map(), options = undefined) {
  const root = rootFor(nodes)
  const input = batch === undefined || batch === null ? { ops: [], strings: [] } : batch
  const onHandler = options === undefined || options === null || options.onHandler === undefined
    ? input.onHandler
    : options.onHandler
  decodeTree(input, { nodes, root, onHandler })
  return { nodes, root }
}