/**
 * DIL — board layout engines.
 *
 * A board is a graph of panels, and where those panels go is a decision separate
 * from what they contain. D2 makes the same split for the same reason: one
 * grammar, several engines, each trading speed against expressiveness. The
 * default here is the layered engine at the bottom of this file; a host may
 * register another one under its own name, and a board picks one by name.
 *
 * An engine is a pure function:
 *
 *   layout(nodes, edges, options) -> { width, height, positions: Map<id, box> }
 *
 * Nodes carry { id, width, height } and may carry a pinned x/y. Nothing here
 * touches the DOM, reads text or measures anything: the sizes it is given are
 * the sizes the caller decided.
 *
 * @module dil-core/layout
 */

const CROSS_GAP = 32
const RANK_GAP = 80

/** The engine a board gets when it names none. */
export const DEFAULT_ENGINE = 'layered'

/** Registered engines, by name. */
const ENGINES = new Map()

/**
 * Register a layout engine.
 * @param {string} name - the value a board writes in its layout prop.
 * @param {(nodes: object[], edges: object[], options: object) => object} engine
 * @returns a disposer that removes it again.
 */
export function registerLayout(name, engine) {
  if (typeof name !== 'string' || name === '') throw new TypeError('layout: a name is required')
  if (typeof engine !== 'function') throw new TypeError('layout: an engine must be a function')
  ENGINES.set(name, engine)
  return () => { if (ENGINES.get(name) === engine) ENGINES.delete(name) }
}

/** The engines a board can ask for. */
export function layoutNames() {
  return [...ENGINES.keys()]
}

/**
 * Run one engine by name.
 *
 * An unknown name is not an error: a board that names an engine this host does
 * not ship should still draw, so it falls back to the default. Which engines a
 * deployment installs is a host fact, not something a document can know.
 */
export function layoutWith(name, nodes, edges, options) {
  const engine = ENGINES.get(name) ?? ENGINES.get(DEFAULT_ENGINE)
  if (engine === undefined) return { width: 0, height: 0, positions: new Map() }
  return engine(nodes, edges, options === undefined ? {} : options)
}

/* ------------------------------------------------------------------ engines */

/**
 * The layered engine: a flow reads left to right, ranks follow the longest path.
 *
 *   1. rank every panel by the longest chain of edges reaching it;
 *   2. inside a rank, order panels by declaration, which keeps a fan-out in the
 *      order it was written;
 *   3. place each rank as a column (or row) and centre it across the flow.
 *
 * Cycles are drawn rather than refused: a node left unranked because the graph
 * loops is placed in a rank after the longest chain. A picture of a cycle is
 * still a picture.
 */
export function layoutBoard(nodes, edges, options = {}) {
  const direction = options.direction ?? 'right'
  const horizontal = direction === 'right' || direction === 'left'
  const reversed = direction === 'left' || direction === 'up'
  const crossGap = options.gap ?? CROSS_GAP
  const rankGap = options.rankGap ?? RANK_GAP

  const pinned = nodes.filter((node) => typeof node.x === 'number' && typeof node.y === 'number')
  const floating = nodes.filter((node) => !pinned.includes(node))

  // Adjacency over the floating set only: a pinned panel is where the author put
  // it, and routing around it is the renderer's job, not the ranker's.
  const outgoing = new Map(floating.map((node) => [node.id, []]))
  const indegree = new Map(floating.map((node) => [node.id, 0]))
  for (const edge of edges) {
    if (!outgoing.has(edge.from) || !indegree.has(edge.to)) continue
    outgoing.get(edge.from).push(edge.to)
    indegree.set(edge.to, indegree.get(edge.to) + 1)
  }

  const rank = new Map(floating.map((node) => [node.id, 0]))
  const ready = floating.filter((node) => indegree.get(node.id) === 0).map((node) => node.id)
  const visited = new Set()
  while (ready.length > 0) {
    const id = ready.shift()
    if (visited.has(id)) continue
    visited.add(id)
    for (const next of outgoing.get(id)) {
      rank.set(next, Math.max(rank.get(next), rank.get(id) + 1))
      indegree.set(next, indegree.get(next) - 1)
      if (indegree.get(next) === 0) ready.push(next)
    }
  }
  const lastRank = Math.max(0, ...[...rank.values()])
  for (const node of floating) {
    if (!visited.has(node.id)) rank.set(node.id, lastRank + 1)
  }

  const ranks = new Map()
  for (const node of floating) {
    const at = rank.get(node.id)
    if (!ranks.has(at)) ranks.set(at, [])
    ranks.get(at).push(node)
  }
  const order = [...ranks.keys()].sort((a, b) => a - b)

  const widthOf = (node) => (typeof node.width === 'number' && node.width > 0 ? node.width : 240)
  const heightOf = (node) => (typeof node.height === 'number' && node.height > 0 ? node.height : 96)

  const rankExtent = new Map()
  let crossSize = 0
  for (const at of order) {
    const members = ranks.get(at)
    const extent = horizontal
      ? Math.max(...members.map(widthOf))
      : members.reduce((sum, node) => sum + heightOf(node), 0) + crossGap * Math.max(0, members.length - 1)
    rankExtent.set(at, extent)
    const cross = horizontal
      ? members.reduce((sum, node) => sum + heightOf(node), 0) + crossGap * Math.max(0, members.length - 1)
      : Math.max(...members.map(widthOf))
    crossSize = Math.max(crossSize, cross)
  }

  const positions = new Map()
  let flow = 0
  for (const at of order) {
    const members = ranks.get(at)
    const extent = rankExtent.get(at)
    const total = horizontal
      ? members.reduce((sum, node) => sum + heightOf(node), 0) + crossGap * Math.max(0, members.length - 1)
      : members.reduce((sum, node) => sum + widthOf(node), 0) + crossGap * Math.max(0, members.length - 1)
    let cursor = (crossSize - total) / 2
    for (const node of members) {
      const width = widthOf(node)
      const height = heightOf(node)
      if (horizontal) {
        positions.set(node.id, { x: flow + (extent - width) / 2, y: cursor, width, height })
        cursor += height + crossGap
      } else {
        positions.set(node.id, { x: cursor, y: flow + (extent - height) / 2, width, height })
        cursor += width + crossGap
      }
    }
    flow += extent + rankGap
  }

  for (const node of pinned) {
    positions.set(node.id, { x: node.x, y: node.y, width: widthOf(node), height: heightOf(node) })
  }

  if (reversed) {
    const totalFlow = flow - rankGap
    for (const [id, box] of positions) {
      positions.set(id, horizontal
        ? { ...box, x: totalFlow - box.x - box.width }
        : { ...box, y: totalFlow - box.y - box.height })
    }
  }

  let width = 0
  let height = 0
  for (const box of positions.values()) {
    width = Math.max(width, box.x + box.width)
    height = Math.max(height, box.y + box.height)
  }
  return { width, height, positions }
}

/* ------------------------------------------------------------------ routing */

/**
 * Route one edge between two boxes.
 * @returns { path, from, to } where path is an SVG path and the points are where
 *   the line meets each box.
 */
export function routeEdge(fromBox, toBox, options = {}) {
  const curve = options.curve ?? 'bezier'
  const from = anchorPoint(fromBox, options.fromPort, toBox)
  const to = anchorPoint(toBox, options.toPort, fromBox)

  if (curve === 'straight') {
    return { path: 'M ' + round(from.x) + ' ' + round(from.y) + ' L ' + round(to.x) + ' ' + round(to.y), from, to }
  }

  if (curve === 'orthogonal') {
    // One elbow: leave horizontally, arrive horizontally. It is the shape a flow
    // diagram reads most easily, and it never crosses its own boxes.
    const midX = (from.x + to.x) / 2
    return {
      path: 'M ' + round(from.x) + ' ' + round(from.y)
        + ' L ' + round(midX) + ' ' + round(from.y)
        + ' L ' + round(midX) + ' ' + round(to.y)
        + ' L ' + round(to.x) + ' ' + round(to.y),
      from,
      to,
    }
  }

  const handle = Math.max(40, Math.abs(to.x - from.x) * 0.45)
  const c1 = { x: from.x + (to.x >= from.x ? handle : -handle), y: from.y }
  const c2 = { x: to.x - (to.x >= from.x ? handle : -handle), y: to.y }
  return {
    path: 'M ' + round(from.x) + ' ' + round(from.y)
      + ' C ' + round(c1.x) + ' ' + round(c1.y)
      + ', ' + round(c2.x) + ' ' + round(c2.y)
      + ', ' + round(to.x) + ' ' + round(to.y),
    from,
    to,
  }
}

/** Where an edge meets a box: a named port, or the side facing the other box. */
function anchorPoint(box, port, other) {
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const ox = other.x + other.width / 2
  const oy = other.y + other.height / 2
  const side = port ?? (Math.abs(ox - cx) >= Math.abs(oy - cy) ? (ox >= cx ? 'r' : 'l') : (oy >= cy ? 'b' : 't'))
  switch (side[0]) {
    case 't': return { x: cx, y: box.y }
    case 'b': return { x: cx, y: box.y + box.height }
    case 'l': return { x: box.x, y: cy }
    default: return { x: box.x + box.width, y: cy }
  }
}

function round(value) {
  return Math.round(value * 10) / 10
}

registerLayout('layered', layoutBoard)
