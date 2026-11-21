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
 * @param {object} batch - { ops, strings, onHandler } as the runtime emitted it.
 * @param {Map} [nodes] - node map to update across batches.
 * @returns {{ nodes: Map, root: object }}
 */
export function decodeBatch(batch, nodes = new Map()) {
  const root = rootFor(nodes)
  const input = batch === undefined || batch === null ? { ops: [], strings: [] } : batch
  decodeTree(input, { nodes, root, onHandler: input.onHandler })
  return { nodes, root }
}