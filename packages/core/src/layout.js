/**
 * DIL — board layout engines.
 *
 * A board is a graph of panels, and where those panels go is a decision separate
 * from what they contain. D2 makes the same split for the same reason: one
 * grammar, several engines, each trading speed against expressiveness.
 *
 * Three built-in engines share the same `<board>` + `<lane>` + `<node>` + `<edge>`
 * grammar:
 *
 *   - `layered` (default): topological flow, with optional horizontal/vertical
 *     swimlane bands when `<lane>` children are declared;
 *   - `timeline`: multi-track time/pipeline swimlanes where each `<node>` spans
 *     `[start, end]` along a shared tick axis with automatic overlap packing;
 *   - `sequence`: participant lifelines (`<lane>`) joined by chronological
 *     horizontal message arrows (`<edge>`), self-call loops, and activation bars.
 *
 * Every engine is a pure function with zero DOM access:
 *   layout(nodes, edges, options) -> { width, height, positions: Map<id, box>, ... }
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

/* ------------------------------------------------------------------ helpers */

const WIDE_GLYPH = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\ufe10-\ufe6f\uff00-\uffef]/

function visualChars(text) {
  const s = String(text === undefined || text === null ? '' : text)
  let n = 0
  for (let i = 0; i < s.length; i += 1) n += WIDE_GLYPH.test(s[i]) ? 1.85 : 1
  return n
}

function widthOf(node) {
  return typeof node.width === 'number' && Number.isFinite(node.width) && node.width > 0 ? node.width : 240
}

function heightOf(node) {
  return typeof node.height === 'number' && Number.isFinite(node.height) && node.height > 0 ? node.height : 96
}

function isPinned(node) {
  return typeof node.x === 'number' && Number.isFinite(node.x) && typeof node.y === 'number' && Number.isFinite(node.y)
}

function finiteNum(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed === '') return null
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

/** Compute longest-path topological rank over floating nodes (cycles safe). */
function rankFloating(floating, edges) {
  const outgoing = new Map(floating.map((node) => [node.id, []]))
  const indegree = new Map(floating.map((node) => [node.id, 0]))
  for (const edge of edges) {
    if (edge.from === edge.to) continue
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
  return rank
}

/* ------------------------------------------------------------------ engines */

/**
 * The layered engine: a flow reads left to right (or top to bottom), ranks
 * follow the longest path. When `options.lanes` is supplied, every floating
 * node is placed inside its declared horizontal or vertical swimlane band.
 */
export function layoutBoard(nodes, edges, options = {}) {
  const direction = options.direction ?? 'right'
  const horizontal = direction === 'right' || direction === 'left'
  const reversed = direction === 'left' || direction === 'up'
  const laneSpecs = Array.isArray(options.lanes) ? options.lanes : []

  if (laneSpecs.length > 0) {
    return layoutLayeredLanes(nodes, edges, laneSpecs, {
      horizontal,
      reversed,
      crossGap: options.gap ?? 18,
      rankGap: options.rankGap ?? (horizontal ? 56 : 40),
    })
  }

  const crossGap = options.gap ?? CROSS_GAP
  const rankGap = options.rankGap ?? RANK_GAP

  const pinned = nodes.filter(isPinned)
  const floating = nodes.filter((node) => !pinned.includes(node))
  const rank = rankFloating(floating, edges)

  const ranks = new Map()
  for (const node of floating) {
    const at = rank.get(node.id)
    if (!ranks.has(at)) ranks.set(at, [])
    ranks.get(at).push(node)
  }
  const order = [...ranks.keys()].sort((a, b) => a - b)

  const rankExtent = new Map()
  let crossSize = 0
  for (const at of order) {
    const members = ranks.get(at)
    const extent = horizontal
      ? Math.max(...members.map(widthOf))
      : Math.max(...members.map(heightOf))
    rankExtent.set(at, extent)
    const cross = horizontal
      ? members.reduce((sum, node) => sum + heightOf(node), 0) + crossGap * Math.max(0, members.length - 1)
      : members.reduce((sum, node) => sum + widthOf(node), 0) + crossGap * Math.max(0, members.length - 1)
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

  if (reversed) {
    const totalFlow = Math.max(0, flow - rankGap)
    for (const [id, box] of positions) {
      positions.set(id, horizontal
        ? { ...box, x: totalFlow - box.x - box.width }
        : { ...box, y: totalFlow - box.y - box.height })
    }
  }

  for (const node of pinned) {
    positions.set(node.id, { x: node.x, y: node.y, width: widthOf(node), height: heightOf(node) })
  }

  let width = 0
  let height = 0
  for (const box of positions.values()) {
    width = Math.max(width, box.x + box.width)
    height = Math.max(height, box.y + box.height)
  }
  return { width, height, positions }
}

/**
 * Layered swimlane layout: horizontal rows (`direction="right"|"left"`) or
 * vertical BPMN columns (`direction="down"|"up"`).
 */
function layoutLayeredLanes(nodes, edges, laneSpecs, { horizontal, reversed, crossGap, rankGap }) {
  const pinned = nodes.filter(isPinned)
  const floating = nodes.filter((node) => !pinned.includes(node))

  const lanes = laneSpecs.map((spec, index) => ({
    id: String(spec.id === undefined || spec.id === '' ? 'lane-' + index : spec.id),
    title: spec.title === undefined ? '' : String(spec.title),
    subtitle: spec.subtitle === undefined ? '' : String(spec.subtitle),
    tone: spec.tone,
    icon: spec.icon,
  }))
  const laneIds = new Set(lanes.map((lane) => lane.id))
  for (const node of floating) {
    const lid = node.lane !== undefined ? String(node.lane) : lanes[0].id
    if (!laneIds.has(lid)) {
      lanes.push({ id: lid, title: lid, subtitle: '', tone: undefined, icon: undefined })
      laneIds.add(lid)
    }
  }

  const rank = rankFloating(floating, edges)
  const ranks = new Map()
  for (const node of floating) {
    const at = rank.get(node.id)
    if (!ranks.has(at)) ranks.set(at, [])
    ranks.get(at).push(node)
  }
  const order = [...ranks.keys()].sort((a, b) => a - b)

  const lanePad = 18
  const laneGap = 14
  const hasSubtitle = lanes.some((lane) => lane.subtitle !== '')
  const headerSize = horizontal
    ? Math.max(112, Math.min(168, Math.ceil(Math.max(...lanes.map((l) => Math.max(visualChars(l.title), visualChars(l.subtitle)))) * 7.5) + 28))
    : (hasSubtitle ? 56 : 42)

  // Per-rank extent along the flow axis.
  const rankExtent = new Map()
  for (const at of order) {
    const members = ranks.get(at)
    rankExtent.set(at, horizontal
      ? Math.max(...members.map(widthOf))
      : Math.max(...members.map(heightOf)))
  }

  // Group cells by (laneId, rank) so same-rank siblings in one lane never collide.
  const cellNodes = (laneId, at) => (ranks.get(at) || []).filter((n) => (n.lane !== undefined ? String(n.lane) : lanes[0].id) === laneId)

  const laneInnerCross = new Map()
  for (const lane of lanes) {
    let maxCross = horizontal ? 74 : 180
    for (const at of order) {
      const members = cellNodes(lane.id, at)
      if (members.length === 0) continue
      const span = horizontal
        ? members.reduce((s, n) => s + heightOf(n), 0) + crossGap * Math.max(0, members.length - 1)
        : members.reduce((s, n) => s + widthOf(n), 0) + crossGap * Math.max(0, members.length - 1)
      maxCross = Math.max(maxCross, span)
    }
    laneInnerCross.set(lane.id, maxCross)
  }

  const flowBodySpan = order.length === 0
    ? 180
    : order.reduce((sum, at) => sum + rankExtent.get(at), 0) + rankGap * Math.max(0, order.length - 1)
  const totalFlowSize = headerSize + lanePad * 2 + flowBodySpan

  const placedLanes = []
  const laneCrossOrigin = new Map()
  let crossCursor = 0
  for (const lane of lanes) {
    const inner = laneInnerCross.get(lane.id)
    const outer = inner + lanePad * 2
    laneCrossOrigin.set(lane.id, crossCursor + lanePad)
    placedLanes.push(horizontal
      ? { ...lane, x: 0, y: crossCursor, width: totalFlowSize, height: outer, headerSize, orientation: 'horizontal' }
      : { ...lane, x: crossCursor, y: 0, width: outer, height: totalFlowSize, headerSize, orientation: 'vertical' })
    crossCursor += outer + laneGap
  }
  const totalCrossSize = Math.max(0, crossCursor - laneGap)

  const positions = new Map()
  let flowCursor = headerSize + lanePad
  for (const at of order) {
    const extent = rankExtent.get(at)
    for (const lane of lanes) {
      const members = cellNodes(lane.id, at)
      if (members.length === 0) continue
      const inner = laneInnerCross.get(lane.id)
      const origin = laneCrossOrigin.get(lane.id)
      const total = horizontal
        ? members.reduce((s, n) => s + heightOf(n), 0) + crossGap * Math.max(0, members.length - 1)
        : members.reduce((s, n) => s + widthOf(n), 0) + crossGap * Math.max(0, members.length - 1)
      let c = origin + (inner - total) / 2
      for (const node of members) {
        const w = widthOf(node)
        const h = heightOf(node)
        if (horizontal) {
          positions.set(node.id, { x: flowCursor + (extent - w) / 2, y: c, width: w, height: h })
          c += h + crossGap
        } else {
          positions.set(node.id, { x: c, y: flowCursor + (extent - h) / 2, width: w, height: h })
          c += w + crossGap
        }
      }
    }
    flowCursor += extent + rankGap
  }

  if (reversed) {
    const bodyStart = headerSize + lanePad
    const bodyEnd = bodyStart + flowBodySpan
    for (const [id, box] of positions) {
      positions.set(id, horizontal
        ? { ...box, x: bodyEnd - (box.x - bodyStart) - box.width }
        : { ...box, y: bodyEnd - (box.y - bodyStart) - box.height })
    }
  }

  for (const node of pinned) {
    positions.set(node.id, { x: node.x, y: node.y, width: widthOf(node), height: heightOf(node) })
  }

  let width = horizontal ? totalFlowSize : totalCrossSize
  let height = horizontal ? totalCrossSize : totalFlowSize
  for (const box of positions.values()) {
    width = Math.max(width, box.x + box.width)
    height = Math.max(height, box.y + box.height)
  }
  return { width, height, positions, lanes: placedLanes, mode: 'layered' }
}

/**
 * Multi-track time / pipeline swimlane engine (`layout="timeline"`).
 *
 * Places every `<node start={...} end={...}>` proportionally along a shared
 * horizontal axis inside its `<lane>` track, stacking overlapping intervals
 * into sub-rows so bars never collide.
 */
export function layoutTimeline(nodes, edges, options = {}) {
  const laneSpecs = Array.isArray(options.lanes) ? options.lanes : []
  const lanes = laneSpecs.map((spec, index) => ({
    id: String(spec.id === undefined || spec.id === '' ? 'lane-' + index : spec.id),
    title: spec.title === undefined ? '' : String(spec.title),
    subtitle: spec.subtitle === undefined ? '' : String(spec.subtitle),
    tone: spec.tone,
    icon: spec.icon,
  }))
  const laneIds = new Set(lanes.map((lane) => lane.id))
  for (const node of nodes) {
    const lid = node.lane !== undefined ? String(node.lane) : (lanes[0] ? lanes[0].id : 'track-0')
    if (!laneIds.has(lid)) {
      lanes.push({ id: lid, title: lid === 'track-0' ? 'Timeline' : lid, subtitle: '', tone: undefined, icon: undefined })
      laneIds.add(lid)
    }
  }
  if (lanes.length === 0) {
    lanes.push({ id: 'track-0', title: 'Timeline', subtitle: '', tone: undefined, icon: undefined })
  }

  const rawRegions = Array.isArray(options.regions) ? options.regions.filter(Boolean) : []
  const rawTicks = Array.isArray(options.ticks) ? options.ticks : []

  // Collect finite numeric data extents from nodes and highlight regions.
  const values = []
  for (const node of nodes) {
    const s = finiteNum(node.start)
    const e = finiteNum(node.end)
    if (s !== null) values.push(s)
    if (e !== null && (s === null || e >= s)) values.push(e)
  }
  for (const region of rawRegions) {
    const rs = finiteNum(region.start)
    const re = finiteNum(region.end)
    if (rs !== null) values.push(rs)
    if (re !== null) values.push(re)
  }
  let dataMin = values.length > 0 ? Math.min(...values) : 0
  let dataMax = values.length > 0 ? Math.max(...values) : Math.max(1, rawTicks.length - 1, nodes.length)

  // Build axis tick descriptors `{ value, label }` and numeric domain.
  let domainMin = dataMin
  let domainMax = dataMax > dataMin ? dataMax : dataMin + 1
  let tickDefs = []

  if (rawTicks.length === 1) {
    const one = rawTicks[0]
    const label = one !== null && typeof one === 'object' ? String(one.label ?? one.value ?? '') : String(one)
    const val = one !== null && typeof one === 'object' ? finiteNum(one.value) : finiteNum(one)
    const v = val !== null ? val : domainMin
    tickDefs = [{ value: v, label }]
    domainMin = Math.min(domainMin, v)
    domainMax = Math.max(domainMax, v + 1)
  } else if (rawTicks.length >= 2) {
    const allObjects = rawTicks.every((t) => t !== null && typeof t === 'object' && finiteNum(t.value) !== null)
    if (allObjects) {
      tickDefs = rawTicks.map((t) => ({ value: finiteNum(t.value), label: String(t.label ?? t.value) }))
      const tv = tickDefs.map((t) => t.value)
      domainMin = Math.min(domainMin, ...tv)
      domainMax = Math.max(domainMax, ...tv)
    } else {
      const parsedNums = rawTicks.map(finiteNum)
      const allNumeric = parsedNums.every((n) => n !== null)
      if (allNumeric) {
        tickDefs = rawTicks.map((t, i) => ({ value: parsedNums[i], label: String(t) }))
        domainMin = Math.min(domainMin, ...parsedNums)
        domainMax = Math.max(domainMax, ...parsedNums)
      } else if (values.length === 0 || (dataMin >= 0 && dataMax <= rawTicks.length - 1 + 1e-6)) {
        domainMin = 0
        domainMax = rawTicks.length - 1
        tickDefs = rawTicks.map((t, i) => ({ value: i, label: String(t) }))
      } else {
        const span = Number.isFinite(domainMax - domainMin) ? domainMax - domainMin : 1
        tickDefs = rawTicks.map((t, i) => ({
          value: domainMin + (i / (rawTicks.length - 1)) * span,
          label: String(t),
        }))
      }
    }
  } else {
    const count = 5
    const span = Number.isFinite(domainMax - domainMin) ? domainMax - domainMin : 1
    for (let i = 0; i <= count; i += 1) {
      const v = domainMin + (i / count) * span
      const label = Math.abs(v - Math.round(v)) < 1e-6 ? String(Math.round(v)) : String(Math.round(v * 10) / 10)
      tickDefs.push({ value: v, label })
    }
  }
  if (!Number.isFinite(domainMax - domainMin) || domainMax <= domainMin) {
    domainMin = 0
    domainMax = 1
  }

  const labelColWidth = Math.max(118, Math.min(176, Math.ceil(Math.max(...lanes.map((l) => Math.max(visualChars(l.title), visualChars(l.subtitle)))) * 7.6) + 28))
  const plotWidth = Math.min(720, Math.max(540, tickDefs.length * 104))
  const totalWidth = labelColWidth + plotWidth
  const plotLeft = labelColWidth + 16
  const plotRight = totalWidth - 18
  const innerPlotW = Math.max(120, plotRight - plotLeft)
  const axisHeight = 28
  const plotTop = axisHeight + 8
  const lanePadY = 12
  const laneGap = 10
  const rowGap = 8
  const minBarW = 44

  const domainSpan = domainMax - domainMin
  const xOf = (val) => {
    const ratio = Math.max(0, Math.min(1, (val - domainMin) / domainSpan))
    return plotLeft + ratio * innerPlotW
  }

  const placedTicks = tickDefs.map((tick) => ({
    value: tick.value,
    label: tick.label,
    x: round(xOf(tick.value)),
  }))

  const positions = new Map()
  const placedLanes = []
  let cursorY = plotTop

  for (const lane of lanes) {
    const laneNodes = nodes
      .filter((n) => (n.lane !== undefined ? String(n.lane) : lanes[0].id) === lane.id)
      .map((n, idx) => {
        const s = finiteNum(n.start)
        const e = finiteNum(n.end)
        const start = s !== null ? s : domainMin + idx
        const fallbackSpan = domainSpan * 0.18
        const end = e !== null && e > start ? e : start + fallbackSpan
        const rawX1 = xOf(Math.max(domainMin, Math.min(domainMax, start)))
        const rawX2 = xOf(Math.max(domainMin, Math.min(domainMax, end)))
        const w = Math.max(minBarW, Math.min(innerPlotW, rawX2 - rawX1))
        const x1 = Math.max(plotLeft, Math.min(plotRight - w, rawX1))
        return { node: n, start, end, x1, x2: x1 + w, w }
      })
      .sort((a, b) => a.x1 - b.x1 || a.x2 - b.x2)

    const hasDetail = laneNodes.some((entry) => entry.node.hasBody === true)
    const barHeight = hasDetail ? 52 : 38

    // Greedy interval packing in rendered pixel coordinates so adjacent short
    // bars widened to `minBarW` never visually collide.
    const rowPixelEnds = []
    const assigned = []
    for (const entry of laneNodes) {
      let row = rowPixelEnds.findIndex((lastRight) => lastRight <= entry.x1 + 1e-6)
      if (row === -1) {
        row = rowPixelEnds.length
        rowPixelEnds.push(entry.x2 + 6)
      } else {
        rowPixelEnds[row] = entry.x2 + 6
      }
      assigned.push({ ...entry, row })
    }

    const rowCount = Math.max(1, rowPixelEnds.length)
    const laneHeight = rowCount * barHeight + Math.max(0, rowCount - 1) * rowGap + lanePadY * 2
    placedLanes.push({
      ...lane,
      x: 0,
      y: cursorY,
      width: totalWidth,
      height: laneHeight,
      headerSize: labelColWidth,
      orientation: 'horizontal',
    })

    for (const item of assigned) {
      const y = cursorY + lanePadY + item.row * (barHeight + rowGap)
      positions.set(item.node.id, {
        x: round(item.x1),
        y: round(y),
        width: round(item.w),
        height: barHeight,
        bar: true,
      })
    }

    cursorY += laneHeight + laneGap
  }

  const plotBottom = Math.max(plotTop + 40, cursorY - laneGap)
  const hasRegionLabel = rawRegions.some((r) => r.label !== undefined && String(r.label) !== '')
  const placedRegions = rawRegions.map((region, index) => {
    const rs = finiteNum(region.start)
    const re = finiteNum(region.end)
    const s = rs !== null ? Math.max(domainMin, Math.min(domainMax, rs)) : domainMin
    const e = re !== null ? Math.max(s, Math.min(domainMax, re)) : domainMax
    const x1 = xOf(s)
    const x2 = xOf(e)
    return {
      key: 'region-' + index,
      x: round(x1),
      y: plotTop - 4,
      width: round(Math.max(8, x2 - x1)),
      height: round(plotBottom - plotTop + 8),
      label: region.label === undefined ? '' : String(region.label),
      tone: region.tone || 'warn',
    }
  })

  const totalHeight = plotBottom + (hasRegionLabel ? 28 : 8)
  return {
    width: totalWidth,
    height: totalHeight,
    positions,
    lanes: placedLanes,
    ticks: placedTicks,
    regions: placedRegions,
    axisHeight,
    plotTop,
    plotBottom,
    mode: 'timeline',
  }
}

/**
 * Sequence lifeline engine (`layout="sequence"`).
 *
 * Each `<lane>` becomes a participant header + vertical dashed lifeline, and
 * each `<edge>` draws a chronological horizontal message arrow (or right-hand
 * self-call loop when `from === to`), with automatic activation bars.
 */
export function layoutSequence(nodes, edges, options = {}) {
  const laneSpecs = Array.isArray(options.lanes) ? options.lanes : []
  const rawActors = laneSpecs.length > 0 ? laneSpecs : nodes
  const actorsRaw = rawActors.map((spec, index) => ({
    id: String(spec.id === undefined || spec.id === '' ? 'actor-' + index : spec.id),
    title: spec.title === undefined ? String(spec.id || ('Actor ' + (index + 1))) : String(spec.title),
    subtitle: spec.subtitle === undefined ? '' : String(spec.subtitle),
    tone: spec.tone,
    icon: spec.icon,
  }))
  if (actorsRaw.length === 0) {
    return { width: 1, height: 1, positions: new Map(), actors: [], lifelines: [], activations: [], messages: [], mode: 'sequence' }
  }

  const actorIndex = new Map(actorsRaw.map((a, i) => [a.id, i]))
  const actorWidth = Math.max(132, Math.min(184, Math.ceil(Math.max(...actorsRaw.map((a) => Math.max(visualChars(a.title), visualChars(a.subtitle)))) * 7.6) + 32))
  const hasSubtitle = actorsRaw.some((a) => a.subtitle !== '')
  const actorHeight = hasSubtitle ? 54 : 40

  // Size column pitch generously so message labels between adjacent lifelines never collide.
  let maxAdjLabel = 160
  for (const edge of edges) {
    const fi = actorIndex.get(String(edge.from))
    const ti = actorIndex.get(String(edge.to))
    if (fi === undefined || ti === undefined || fi === ti) continue
    const spanCols = Math.abs(ti - fi)
    const lblW = visualChars(edge.label ?? (edge.props && edge.props.label) ?? '') * 6.8 + 44
    maxAdjLabel = Math.max(maxAdjLabel, lblW / spanCols)
  }
  const colPitch = Math.max(actorWidth + 44, Math.min(268, Math.ceil(maxAdjLabel)))
  const sidePad = 24
  const topPad = 10

  const actors = actorsRaw.map((actor, i) => {
    const cx = sidePad + actorWidth / 2 + i * colPitch
    return {
      ...actor,
      cx: round(cx),
      x: round(cx - actorWidth / 2),
      y: topPad,
      width: actorWidth,
      height: actorHeight,
    }
  })
  const actorById = new Map(actors.map((a) => [a.id, a]))

  const stepGap = 54
  let cursorY = topPad + actorHeight + 40
  let maxRight = sidePad * 2 + actorWidth + Math.max(0, actors.length - 1) * colPitch

  const messages = []
  const activity = new Map() // actorId -> { startY, endY, tone }
  const recordActivity = (id, y, isIncoming, tone) => {
    const cur = activity.get(id)
    if (!cur) {
      if (isIncoming) activity.set(id, { startY: y - 6, endY: y + 18, tone })
    } else {
      cur.endY = Math.max(cur.endY, y + 8)
    }
  }

  for (let i = 0; i < edges.length; i += 1) {
    const edge = edges[i]
    const fromActor = actorById.get(String(edge.from))
    const toActor = actorById.get(String(edge.to))
    if (!fromActor || !toActor) continue
    const label = String(edge.label ?? (edge.props && edge.props.label) ?? '')
    const dash = edge.dash ?? (edge.props && edge.props.dash) ?? 'solid'

    if (fromActor.id === toActor.id) {
      const y = cursorY
      const loopW = 46
      const loopH = 30
      const x0 = fromActor.cx + 5
      const x1 = fromActor.cx + loopW
      const path = 'M ' + round(x0) + ' ' + round(y)
        + ' L ' + round(x1 - 8) + ' ' + round(y)
        + ' Q ' + round(x1) + ' ' + round(y) + ' ' + round(x1) + ' ' + round(y + 8)
        + ' L ' + round(x1) + ' ' + round(y + loopH - 8)
        + ' Q ' + round(x1) + ' ' + round(y + loopH) + ' ' + round(x1 - 8) + ' ' + round(y + loopH)
        + ' L ' + round(x0 + 2) + ' ' + round(y + loopH)
      const mid = { x: round(x1 + 10), y: round(y + loopH / 2) }
      maxRight = Math.max(maxRight, x1 + 24 + visualChars(label) * 7.2)
      recordActivity(fromActor.id, y, true, fromActor.tone)
      recordActivity(fromActor.id, y + loopH, false, fromActor.tone)
      messages.push({ index: i, link: edge, path, mid, label, selfCall: true, y })
      cursorY += stepGap + 14
    } else {
      const y = cursorY
      const goingRight = toActor.cx > fromActor.cx
      const x1 = fromActor.cx + (goingRight ? 5 : -5)
      const x2 = toActor.cx + (goingRight ? -6 : 6)
      const path = 'M ' + round(x1) + ' ' + round(y) + ' L ' + round(x2) + ' ' + round(y)
      const mid = { x: round((x1 + x2) / 2), y: round(y - 14) }
      if (dash !== 'dashed') {
        recordActivity(toActor.id, y, true, toActor.tone)
      } else {
        recordActivity(fromActor.id, y, false, fromActor.tone)
      }
      messages.push({ index: i, link: edge, path, mid, label, selfCall: false, y })
      cursorY += stepGap
    }
  }

  // Optional note/action `<node>` children inside sequence lanes sit neatly on their lifeline.
  const positions = new Map()
  const noteNodes = laneSpecs.length > 0 ? nodes : []
  if (noteNodes.length > 0) {
    cursorY += 4
    for (const node of noteNodes) {
      const actor = actorById.get(String(node.lane ?? '')) ?? actors[0]
      const w = Math.min(actorWidth + 24, widthOf(node))
      const h = heightOf(node)
      const x = Math.max(8, actor.cx - w / 2)
      positions.set(node.id, { x: round(x), y: round(cursorY), width: w, height: h })
      maxRight = Math.max(maxRight, x + w + 12)
      cursorY += h + 16
    }
  }

  const lifelineTop = topPad + actorHeight
  const lifelineBottom = Math.max(lifelineTop + 48, cursorY - 10)
  const lifelines = actors.map((actor) => ({
    id: actor.id,
    x: actor.cx,
    y1: lifelineTop,
    y2: lifelineBottom,
  }))
  const activations = []
  for (const actor of actors) {
    const span = activity.get(actor.id)
    if (!span) continue
    activations.push({
      id: actor.id,
      x: round(actor.cx - 5),
      y: round(span.startY),
      width: 10,
      height: round(Math.max(22, span.endY - span.startY)),
      tone: span.tone || 'brand',
    })
  }

  return {
    width: round(maxRight),
    height: round(lifelineBottom + 14),
    positions,
    actors,
    lifelines,
    activations,
    messages,
    mode: 'sequence',
  }
}

/* ------------------------------------------------------------------ routing */

/** Outward unit vector for each box side, so curves exit and enter cleanly. */
const PORT_DIR = {
  r: { x: 1, y: 0 },
  l: { x: -1, y: 0 },
  b: { x: 0, y: 1 },
  t: { x: 0, y: -1 },
}

/**
 * Route one edge between two boxes.
 * @returns { path, from, to, mid } where path is an SVG path, `from`/`to` are
 *   where the line meets each box, and `mid` is the label anchor on the curve.
 */
export function routeEdge(fromBox, toBox, options = {}) {
  const curve = options.curve ?? 'bezier'
  const sameBox = fromBox === toBox
    || (fromBox.x === toBox.x && fromBox.y === toBox.y && fromBox.width === toBox.width && fromBox.height === toBox.height)
  if (sameBox) {
    const x0 = fromBox.x + fromBox.width
    const y0 = fromBox.y + fromBox.height * 0.3
    const y1 = fromBox.y + fromBox.height * 0.7
    const out = 34
    return {
      path: 'M ' + round(x0) + ' ' + round(y0)
        + ' C ' + round(x0 + out) + ' ' + round(y0)
        + ', ' + round(x0 + out) + ' ' + round(y1)
        + ', ' + round(x0) + ' ' + round(y1),
      from: { x: x0, y: y0 },
      to: { x: x0, y: y1 },
      mid: { x: round(x0 + out * 0.75), y: round((y0 + y1) / 2) },
    }
  }
  const flowPorts = defaultFlowPorts(fromBox, toBox, options.direction)
  const normPort = (p) => (typeof p === 'string' && p.trim() !== '' ? p.trim() : undefined)
  const from = anchorPoint(fromBox, normPort(options.fromPort) ?? flowPorts.from, toBox)
  const to = anchorPoint(toBox, normPort(options.toPort) ?? flowPorts.to, fromBox)
  const fromPt = { x: from.x, y: from.y }
  const toPt = { x: to.x, y: to.y }

  if (curve === 'straight') {
    return {
      path: 'M ' + round(from.x) + ' ' + round(from.y) + ' L ' + round(to.x) + ' ' + round(to.y),
      from: fromPt,
      to: toPt,
      mid: { x: round((from.x + to.x) / 2), y: round((from.y + to.y) / 2) },
    }
  }

  if (curve === 'orthogonal') {
    const fromVert = from.side === 't' || from.side === 'b'
    const toVert = to.side === 't' || to.side === 'b'
    if (fromVert !== toVert) {
      const corner = fromVert ? { x: from.x, y: to.y } : { x: to.x, y: from.y }
      return {
        path: 'M ' + round(from.x) + ' ' + round(from.y)
          + ' L ' + round(corner.x) + ' ' + round(corner.y)
          + ' L ' + round(to.x) + ' ' + round(to.y),
        from: fromPt,
        to: toPt,
        mid: { x: round(corner.x), y: round(corner.y) },
      }
    }
    if (fromVert) {
      const midY = (from.y + to.y) / 2
      return {
        path: 'M ' + round(from.x) + ' ' + round(from.y)
          + ' L ' + round(from.x) + ' ' + round(midY)
          + ' L ' + round(to.x) + ' ' + round(midY)
          + ' L ' + round(to.x) + ' ' + round(to.y),
        from: fromPt,
        to: toPt,
        mid: { x: round((from.x + to.x) / 2), y: round(midY) },
      }
    }
    const midX = (from.x + to.x) / 2
    return {
      path: 'M ' + round(from.x) + ' ' + round(from.y)
        + ' L ' + round(midX) + ' ' + round(from.y)
        + ' L ' + round(midX) + ' ' + round(to.y)
        + ' L ' + round(to.x) + ' ' + round(to.y),
      from: fromPt,
      to: toPt,
      mid: { x: round(midX), y: round((from.y + to.y) / 2) },
    }
  }

  const d1 = PORT_DIR[from.side] ?? PORT_DIR.r
  const d2 = PORT_DIR[to.side] ?? PORT_DIR.l
  const spanX = Math.abs(to.x - from.x)
  const spanY = Math.abs(to.y - from.y)
  const h1 = (from.side === 't' || from.side === 'b') ? Math.max(24, spanY * 0.45) : Math.max(24, spanX * 0.45)
  const h2 = (to.side === 't' || to.side === 'b') ? Math.max(24, spanY * 0.45) : Math.max(24, spanX * 0.45)
  const c1 = { x: from.x + d1.x * h1, y: from.y + d1.y * h1 }
  const c2 = { x: to.x + d2.x * h2, y: to.y + d2.y * h2 }
  // Exact cubic Bézier midpoint at t = 0.5.
  const mid = {
    x: round(0.125 * from.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * to.x),
    y: round(0.125 * from.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * to.y),
  }
  return {
    path: 'M ' + round(from.x) + ' ' + round(from.y)
      + ' C ' + round(c1.x) + ' ' + round(c1.y)
      + ', ' + round(c2.x) + ' ' + round(c2.y)
      + ', ' + round(to.x) + ' ' + round(to.y),
    from: fromPt,
    to: toPt,
    mid,
  }
}

/** Follow the board's flow axis when target lies cleanly downstream, even on wide fan-outs. */
function defaultFlowPorts(fromBox, toBox, direction) {
  if (direction === 'down' && toBox.y >= fromBox.y + fromBox.height - 2) return { from: 'b', to: 't' }
  if (direction === 'up' && fromBox.y >= toBox.y + toBox.height - 2) return { from: 't', to: 'b' }
  if (direction === 'right' && toBox.x >= fromBox.x + fromBox.width - 2) return { from: 'r', to: 'l' }
  if (direction === 'left' && fromBox.x >= toBox.x + toBox.width - 2) return { from: 'l', to: 'r' }
  return { from: undefined, to: undefined }
}

/** Where an edge meets a box: a named port, or the side facing the other box. */
function anchorPoint(box, port, other) {
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const ox = other.x + other.width / 2
  const oy = other.y + other.height / 2
  const side = port ?? (Math.abs(ox - cx) >= Math.abs(oy - cy) ? (ox >= cx ? 'r' : 'l') : (oy >= cy ? 'b' : 't'))
  switch (side[0]) {
    case 't': return { x: cx, y: box.y, side: 't' }
    case 'b': return { x: cx, y: box.y + box.height, side: 'b' }
    case 'l': return { x: box.x, y: cy, side: 'l' }
    default: return { x: box.x + box.width, y: cy, side: 'r' }
  }
}

function round(value) {
  return Math.round(value * 10) / 10
}

registerLayout('layered', layoutBoard)
registerLayout('timeline', layoutTimeline)
registerLayout('sequence', layoutSequence)
