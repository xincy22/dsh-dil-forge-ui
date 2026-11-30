/**
 * DIL — the board.
 *
 * A board is a canvas of absolutely placed panels joined by edges, with
 * built-in support for horizontal/vertical swimlanes (`<lane>`), multi-track
 * time/pipeline bars (`layout="timeline"`), and sequence lifelines
 * (`layout="sequence"`).
 *
 * @module dil-core/render/board
 */
import { DEFAULT_ENGINE, layoutWith, routeEdge } from '../../layout.js'
import { SPACE, cx, toneClass, edgeClass, surfaceClass } from '../../theme/index.js'
import { el, svgEl, kids } from '../dom.js'
import { lookup } from '../registry.js'
import { renderIconSvg } from '../icons.js'
import { nodeHeight } from './measure.js'
import { edgePath, edgeLabel, readLinks, missingEdgeTargets } from './edges.js'

/** A renderer result is one element or a list; the caller wants a list. */
function asList(value) {
  if (value === null || value === undefined) return []
  return Array.isArray(value) ? value.flat() : [value]
}

/** A spacing token that is absent falls back to its step, not to `undefined`. */
function nz(value, fallback) {
  return typeof value === 'number' ? value : (fallback === undefined ? 0 : fallback)
}

/** Read explicit width/height bounds from a backdrop `<svg>` viewBox or attrs. */
function svgBackdropSize(svgNode) {
  const props = svgNode && svgNode.props ? svgNode.props : {}
  let w = Number(props.width) || 0
  let h = Number(props.height) || 0
  if ((!w || !h) && typeof props.viewBox === 'string') {
    const parts = props.viewBox.trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && parts.every(Number.isFinite)) {
      if (!w && parts[2] > 0) w = parts[2]
      if (!h && parts[3] > 0) h = parts[3]
    }
  }
  return { width: w, height: h }
}

/** Whether a node carries visible child elements/text beyond its title prop. */
function hasVisibleChildren(node) {
  if (!node || !Array.isArray(node.children)) return false
  return node.children.some((c) => {
    if (c === null || c === undefined) return false
    if (c.type === '#text') return String(c.text || '').trim() !== ''
    return true
  })
}

/** Shared arrowhead marker definitions scoped per board instance. */
function arrowDefs(ctx, markers) {
  return svgEl(ctx, 'defs', { key: 'board-defs' }, [
    svgEl(ctx, 'marker', {
      key: 'm-head',
      id: markers.head,
      viewBox: '0 0 10 10',
      refX: 9,
      refY: 5,
      markerWidth: 6,
      markerHeight: 6,
      orient: 'auto-start-reverse',
      markerUnits: 'strokeWidth',
    }, [svgEl(ctx, 'path', { key: 'p-head', d: 'M 0 0 L 10 5 L 0 10 z', fill: 'context-stroke' }, [])]),
    svgEl(ctx, 'marker', {
      key: 'm-tail',
      id: markers.tail,
      viewBox: '0 0 10 10',
      refX: 1,
      refY: 5,
      markerWidth: 6,
      markerHeight: 6,
      orient: 'auto-start-reverse',
      markerUnits: 'strokeWidth',
    }, [svgEl(ctx, 'path', { key: 'p-tail', d: 'M 10 0 L 0 5 L 10 10 z', fill: 'context-stroke' }, [])]),
  ])
}

/** Render one swimlane band (shared by layered swimlanes and timeline tracks). */
function renderLaneBand(ctx, laneBox, padOffset) {
  const toned = laneBox.tone !== undefined && laneBox.tone !== 'neutral' && laneBox.tone !== 'muted'
  const isHoriz = laneBox.orientation !== 'vertical'
  const laneIcon = laneBox.icon !== undefined ? renderIconSvg(ctx, laneBox.icon, 'sm') : null
  const headStyle = isHoriz
    ? { width: laneBox.headerSize + 'px' }
    : { height: laneBox.headerSize + 'px' }
  return el(ctx, 'div', {
    key: 'board-lane-' + laneBox.id,
    className: cx(
      'dil-el', 'dil-lane',
      isHoriz ? 'dil-lane-horizontal' : 'dil-lane-vertical',
      toned ? cx('dil-lane-toned', edgeClass(laneBox.tone)) : undefined,
    ),
    style: {
      left: (laneBox.x + padOffset) + 'px',
      top: (laneBox.y + padOffset) + 'px',
      width: laneBox.width + 'px',
      height: laneBox.height + 'px',
    },
  }, [
    el(ctx, 'div', { className: cx('dil-el', 'dil-lane-head'), style: headStyle }, [
      el(ctx, 'div', { className: cx('dil-el', 'dil-lane-title') }, [
        laneBox.icon === undefined ? null : el(ctx, 'span', {
          className: cx('dil-el', 'dil-lane-icon'),
        }, laneIcon !== null ? laneIcon : String(laneBox.icon)),
        el(ctx, 'span', undefined, laneBox.title || laneBox.id),
      ]),
      laneBox.subtitle
        ? el(ctx, 'span', { className: cx('dil-el', 'dil-lane-sub') }, laneBox.subtitle)
        : null,
    ]),
  ])
}

/** Render one proportional interval bar inside `layout="timeline"`. */
function renderTimelineBar(ctx, child, at, fallbackTone) {
  const tone = child.props.tone !== undefined ? child.props.tone : (fallbackTone || 'brand')
  const body = hasVisibleChildren(child) ? kids(child, ctx) : null
  return el(ctx, 'div', {
    key: 'board-bar-' + at.id,
    className: cx('dil-el', 'dil-board-bar', edgeClass(tone)),
    style: {
      left: at.x + 'px',
      top: at.y + 'px',
      width: at.width + 'px',
      height: at.height + 'px',
    },
  }, [
    child.props.title === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-board-bar-title'),
    }, String(child.props.title)),
    body === null ? null : el(ctx, 'div', {
      className: cx('dil-el', 'dil-board-bar-body'),
    }, body),
  ])
}

/**
 * Draw a board.
 *
 * @param {object} node - the decoded board node.
 * @param {object} props
 * @param {object} ctx - { h, nodes, diagnostics }.
 * @returns {object} the board element.
 */
export function board(node, props, ctx) {
  const children = node.children === undefined ? [] : node.children
  const laneNodes = []
  const panels = []
  const panelMeta = []
  const edgeNodes = []
  const backdrops = []
  const loose = []

  for (const child of children) {
    if (child === null || child === undefined) continue
    if (child.type === 'lane') {
      const laneIndex = laneNodes.length
      const laneProps = child.props || {}
      const laneId = String(laneProps.id === undefined || laneProps.id === '' ? 'lane-' + laneIndex : laneProps.id)
      const laneTone = laneProps.tone
      laneNodes.push({
        id: laneId,
        title: laneProps.title === undefined ? laneId : String(laneProps.title),
        subtitle: laneProps.subtitle === undefined ? '' : String(laneProps.subtitle),
        tone: laneTone,
        icon: laneProps.icon,
      })
      for (const grand of child.children === undefined ? [] : child.children) {
        if (grand === null || grand === undefined) continue
        if (grand.type === 'node') {
          panels.push(grand)
          panelMeta.push({ lane: laneId, laneTone })
        } else if (grand.type === 'edge') {
          edgeNodes.push(grand)
        }
      }
    } else if (child.type === 'node') {
      panels.push(child)
      panelMeta.push({
        lane: child.props && child.props.lane !== undefined ? String(child.props.lane) : undefined,
        laneTone: undefined,
      })
    } else if (child.type === 'edge') {
      edgeNodes.push(child)
    } else if (child.type === 'svg') {
      backdrops.push(child)
    } else if (!(child.type === '#text' && String(child.text || '').trim() === '')) {
      loose.push(child)
    }
  }

  const boardSuffix = node && node.id !== undefined ? '-' + String(node.id) : ''
  const markers = { head: 'arrowHead' + boardSuffix, tail: 'arrowTail' + boardSuffix }

  const gapStep = props.gap === undefined ? 8 : nz(SPACE[props.gap])
  const direction = props.direction === undefined ? 'right' : String(props.direction)
  const curve = props.curve === undefined ? 'bezier' : String(props.curve)
  const padding = props.padding === undefined ? 16 : nz(SPACE[props.padding])
  const layoutName = props.layout === undefined ? DEFAULT_ENGINE : String(props.layout)
  const hasLanes = laneNodes.length > 0
  const defaultNodeWidth = hasLanes ? 184 : 220

  const boxes = panels.map((child, index) => {
    const id = String(child.props.id === undefined ? 'node-' + index : child.props.id)
    const width = Number(child.props.width) > 0 ? Number(child.props.width) : defaultNodeWidth
    const measured = nodeHeight(child, width)
    const meta = panelMeta[index]
    return {
      id,
      width,
      height: measured.height,
      lane: meta.lane,
      laneTone: meta.laneTone,
      title: child.props.title,
      tone: child.props.tone,
      start: typeof child.props.start === 'number' ? child.props.start : undefined,
      end: typeof child.props.end === 'number' ? child.props.end : undefined,
      hasBody: hasVisibleChildren(child),
      x: typeof child.props.x === 'number' ? child.props.x : undefined,
      y: typeof child.props.y === 'number' ? child.props.y : undefined,
    }
  })

  const links = readLinks(edgeNodes)

  const validIds = new Set(boxes.map((box) => box.id))
  if (layoutName === 'sequence') {
    for (const laneItem of laneNodes) validIds.add(laneItem.id)
  }
  const diagnostics = ctx.diagnostics === undefined ? [] : ctx.diagnostics
  for (const diagnostic of missingEdgeTargets(links, validIds)) diagnostics.push(diagnostic)

  const laid = layoutWith(
    layoutName,
    boxes,
    links,
    {
      direction,
      gap: gapStep + 16,
      rankGap: Number(props.spacing) > 0 ? Number(props.spacing) : undefined,
      lanes: hasLanes ? laneNodes : undefined,
      ticks: Array.isArray(props.ticks) ? props.ticks : undefined,
      regions: Array.isArray(props.regions) ? props.regions : undefined,
    },
  )

  const padOffset = backdrops.length === 0 ? padding : 0
  const shiftBox = (box) => padOffset === 0
    ? box
    : { ...box, x: box.x + padOffset, y: box.y + padOffset }

  const backdropSizes = backdrops.map(svgBackdropSize)
  const backdropW = backdropSizes.reduce((m, s) => Math.max(m, s.width), 0)
  const backdropH = backdropSizes.reduce((m, s) => Math.max(m, s.height), 0)
  const width = Math.max(1, Math.ceil(Math.max(laid.width + padding * 2, backdropW)))
  const height = Math.max(1, Math.ceil(Math.max(laid.height + padding * 2, backdropH)))

  /* ---- 1. Sequence diagram rendering (`layout="sequence"`) ---- */
  if (laid.mode === 'sequence') {
    const actors = laid.actors || []
    const lifelines = laid.lifelines || []
    const activations = laid.activations || []
    const messages = laid.messages || []

    const svgChildren = [
      arrowDefs(ctx, markers),
      ...lifelines.map((line) => svgEl(ctx, 'line', {
        key: 'seq-life-' + line.id,
        x1: line.x + padOffset,
        y1: line.y1 + padOffset,
        x2: line.x + padOffset,
        y2: line.y2 + padOffset,
        className: 'dil-seq-lifeline',
      }, [])),
      ...messages.map((msg) => {
        const shiftedPath = padOffset === 0 ? msg.path : shiftSvgPath(msg.path, padOffset, padOffset)
        return edgePath(ctx, msg.link, { path: shiftedPath }, msg.index, markers)
      }),
    ]

    const labelChips = messages
      .map((msg) => edgeLabel(ctx, msg.link, { x: msg.mid.x + padOffset, y: msg.mid.y + padOffset }, msg.index, msg.selfCall))
      .filter(Boolean)

    const actorEls = actors.map((actor) => {
      const toned = actor.tone !== undefined && actor.tone !== 'neutral' && actor.tone !== 'muted'
      const actorIcon = actor.icon !== undefined ? renderIconSvg(ctx, actor.icon, 'sm') : null
      return el(ctx, 'div', {
        key: 'seq-actor-' + actor.id,
        className: cx('dil-el', 'dil-seq-actor', toned ? cx('dil-seq-actor-toned', edgeClass(actor.tone)) : undefined),
        style: {
          left: (actor.x + padOffset) + 'px',
          top: (actor.y + padOffset) + 'px',
          width: actor.width + 'px',
          height: actor.height + 'px',
        },
      }, [
        el(ctx, 'div', { className: cx('dil-el', 'dil-seq-actor-title') }, [
          actor.icon === undefined ? null : el(ctx, 'span', {
            className: cx('dil-el', 'dil-lane-icon'),
          }, actorIcon !== null ? actorIcon : String(actor.icon)),
          el(ctx, 'span', undefined, actor.title),
        ]),
        actor.subtitle ? el(ctx, 'span', { className: cx('dil-el', 'dil-seq-actor-sub') }, actor.subtitle) : null,
      ])
    })

    const activationEls = activations.map((act) => el(ctx, 'div', {
      key: 'seq-act-' + act.id,
      className: cx('dil-el', 'dil-seq-activation', edgeClass(act.tone)),
      style: {
        left: (act.x + padOffset) + 'px',
        top: (act.y + padOffset) + 'px',
        width: act.width + 'px',
        height: act.height + 'px',
      },
    }, []))

    const notePanels = boxes.map((box, index) => {
      const rawAt = laid.positions.get(box.id)
      if (rawAt === undefined) return null
      const at = shiftBox(rawAt)
      return el(ctx, 'div', {
        key: 'board-node-' + index + '-' + box.id,
        className: cx('dil-el', 'dil-board-node', panels[index].props.tone === undefined ? undefined : toneClass(panels[index].props.tone)),
      }, [
        el(ctx, 'div', {
          className: cx('dil-el', 'dil-board-node-inner'),
          style: { position: 'absolute', left: at.x + 'px', top: at.y + 'px', width: at.width + 'px', minHeight: at.height + 'px' },
        }, asList(lookup()(panels[index], ctx))),
      ])
    })

    return wrapBoard(ctx, props, width, height, [
      svgEl(ctx, 'svg', { key: 'board-edges-svg', className: 'dil-board-edges', viewBox: '0 0 ' + width + ' ' + height, width, height, 'aria-hidden': 'true' }, svgChildren),
      ...activationEls,
      ...actorEls,
      ...notePanels,
      labelChips.length === 0 ? null : el(ctx, 'div', { key: 'board-edge-labels', className: cx('dil-el', 'dil-board-edge-labels') }, labelChips),
    ])
  }

  /* ---- 2. Layered (with/without swimlanes) & Timeline multi-track rendering ---- */
  const laneBoxes = Array.isArray(laid.lanes) ? laid.lanes : []
  const timelineTicks = laid.mode === 'timeline' && Array.isArray(laid.ticks) ? laid.ticks : []
  const timelineRegions = laid.mode === 'timeline' && Array.isArray(laid.regions) ? laid.regions : []

  const placed = boxes.map((box, index) => {
    const child = panels[index]
    const rawAt = laid.positions.get(box.id)
    if (rawAt === undefined) return null
    const at = shiftBox(rawAt)
    if (at.bar === true) {
      return renderTimelineBar(ctx, child, { ...at, id: index + '-' + box.id }, box.laneTone)
    }
    const place = {
      position: 'absolute',
      left: at.x + 'px',
      top: at.y + 'px',
      width: at.width + 'px',
      minHeight: at.height + 'px',
    }
    return el(ctx, 'div', {
      key: 'board-node-' + index + '-' + box.id,
      className: cx('dil-el', 'dil-board-node', child.props.tone === undefined ? undefined : toneClass(child.props.tone)),
    }, [
      el(ctx, 'div', { className: cx('dil-el', 'dil-board-node-inner'), style: place }, asList(lookup()(child, ctx))),
    ])
  })

  const drawn = []
  const labelChips = []
  for (let i = 0; i < links.length; i += 1) {
    const link = links[i]
    const rawFrom = laid.positions.get(link.from)
    const rawTo = laid.positions.get(link.to)
    if (rawFrom === undefined || rawTo === undefined) continue
    const route = routeEdge(shiftBox(rawFrom), shiftBox(rawTo), {
      curve: link.props.curve === undefined ? curve : String(link.props.curve),
      direction: laid.mode === 'timeline' ? 'right' : direction,
      fromPort: link.props.fromPort,
      toPort: link.props.toPort,
    })
    drawn.push(edgePath(ctx, link, route, i, markers))
    const chip = edgeLabel(ctx, link, route.mid, i, false)
    if (chip !== null) labelChips.push(chip)
  }

  const gridlines = timelineTicks.map((tick, index) => svgEl(ctx, 'line', {
    key: 'tl-grid-' + index,
    x1: tick.x + padOffset,
    y1: (laid.plotTop || 34) + padOffset - 4,
    x2: tick.x + padOffset,
    y2: (laid.plotBottom || laid.height) + padOffset + 4,
    className: 'dil-board-gridline',
  }, []))

  const hasEdgesSvg = drawn.length > 0 || gridlines.length > 0

  return wrapBoard(ctx, props, width, height, [
    backdrops.length === 0 ? null : el(ctx, 'div', {
      key: 'board-backdrop',
      className: cx('dil-el', 'dil-board-backdrop'),
      'aria-hidden': 'true',
    }, backdrops.map((child, index) => el(ctx, 'div', {
      key: 'board-backdrop-' + index,
      className: cx('dil-el', 'dil-board-backdrop-item'),
    }, lookup()(child, ctx)))),
    laneBoxes.length === 0 ? null : el(ctx, 'div', {
      key: 'board-lanes',
      className: cx('dil-el', 'dil-board-lanes'),
    }, laneBoxes.map((laneBox) => renderLaneBand(ctx, laneBox, padOffset))),
    timelineRegions.length === 0 ? null : el(ctx, 'div', {
      key: 'board-regions',
      className: cx('dil-el', 'dil-board-lanes'),
    }, timelineRegions.map((region) => el(ctx, 'div', {
      key: region.key,
      className: cx('dil-el', 'dil-board-region', edgeClass(region.tone)),
      style: {
        left: (region.x + padOffset) + 'px',
        top: (region.y + padOffset) + 'px',
        width: region.width + 'px',
        height: region.height + 'px',
      },
    }, region.label === '' ? [] : [
      el(ctx, 'span', { className: cx('dil-el', 'dil-board-region-label') }, region.label),
    ]))),
    timelineTicks.length === 0 ? null : el(ctx, 'div', {
      key: 'board-axis',
      className: cx('dil-el', 'dil-board-axis'),
    }, timelineTicks.map((tick, index) => el(ctx, 'span', {
      key: 'tl-tick-' + index,
      className: cx('dil-el', 'dil-board-tick'),
      style: { left: (tick.x + padOffset) + 'px', top: (padOffset + 4) + 'px' },
    }, tick.label))),
    !hasEdgesSvg ? null : svgEl(ctx, 'svg', {
      key: 'board-edges-svg',
      className: 'dil-board-edges',
      viewBox: '0 0 ' + width + ' ' + height,
      width,
      height,
      'aria-hidden': 'true',
    }, [
      arrowDefs(ctx, markers),
      ...gridlines,
      ...drawn,
    ]),
    ...placed,
    labelChips.length === 0 ? null : el(ctx, 'div', {
      key: 'board-edge-labels',
      className: cx('dil-el', 'dil-board-edge-labels'),
    }, labelChips),
    ...loose.map((child, index) => el(ctx, 'div', {
      key: 'board-loose-' + index,
      className: cx('dil-el', 'dil-board-node'),
      style: { position: 'absolute', left: padding + 'px', top: (laid.height + padding * 2 + index * 8) + 'px' },
    }, lookup()(child, ctx))),
  ])
}

/** Shift M/L/Q path coordinate pairs by `(dx, dy)` for padded sequence canvases. */
function shiftSvgPath(d, dx, dy) {
  return d.replace(/([MLQ])\s*([-\d.]+)\s+([-\d.]+)(?:\s+([-\d.]+)\s+([-\d.]+))?/g, (_, cmd, x1, y1, x2, y2) => {
    const nx1 = Math.round((Number(x1) + dx) * 10) / 10
    const ny1 = Math.round((Number(y1) + dy) * 10) / 10
    if (x2 !== undefined && y2 !== undefined) {
      const nx2 = Math.round((Number(x2) + dx) * 10) / 10
      const ny2 = Math.round((Number(y2) + dy) * 10) / 10
      return cmd + ' ' + nx1 + ' ' + ny1 + ' ' + nx2 + ' ' + ny2
    }
    return cmd + ' ' + nx1 + ' ' + ny1
  })
}

function wrapBoard(ctx, props, width, height, canvasChildren) {
  const explicitNum = props.height !== undefined && Number.isFinite(Number(props.height)) && Number(props.height) > 0
    ? Number(props.height) : undefined
  return el(ctx, 'div', {
    className: cx('dil-el', 'dil-board', props.bordered === true ? 'dil-board-grid' : undefined, surfaceClass(props.background, 'none')),
    'data-dil-height': explicitNum === undefined ? undefined : String(explicitNum),
    style: explicitNum === undefined ? undefined : { height: explicitNum },
  }, [
    el(ctx, 'div', {
      className: cx('dil-el', 'dil-board-canvas'),
      style: { width, height, transform: props.fit === true ? 'scale(var(--dil-board-fit, 1))' : undefined, transformOrigin: 'top left' },
    }, canvasChildren),
  ])
}

/**
 * Draw one panel on a board.
 *
 * @param {object} node
 * @param {object} props
 * @param {object} ctx - { h, nodes, diagnostics }.
 * @returns {object} the panel element.
 */
export function pane(node, props, ctx) {
  const width = Number(props.width) > 0 ? Number(props.width) : 220
  const overflowed = nodeHeight(node, width).overflow
  const nodeIcon = props.icon !== undefined ? renderIconSvg(ctx, props.icon, 'sm') : null
  return el(ctx, 'div', {
    className: cx('dil-el', 'dil-node', props.tone === undefined ? undefined : toneClass(props.tone), props.accent === true ? cx('dil-node-accent', edgeClass(props.tone || 'brand')) : undefined),
  }, [
    props.title === undefined ? null : el(ctx, 'div', { className: cx('dil-el', 'dil-node-title') }, [
      props.icon === undefined ? null : el(ctx, 'span', { className: cx('dil-el', 'dil-node-icon', toneClass(props.tone === undefined ? 'brand' : props.tone)) }, nodeIcon !== null ? nodeIcon : String(props.icon)),
      el(ctx, 'span', undefined, String(props.title)),
    ]),
    el(ctx, 'div', { className: cx('dil-el', 'dil-node-body') }, kids(node, ctx)),
    overflowed ? el(ctx, 'div', { className: cx('dil-el', 'dil-node-overflow') }, []) : null,
  ])
}

/** A lane draws nothing itself: the board collects its header and child nodes. */
export function lane() {
  return null
}

/** An edge draws nothing itself: the board collects them and routes once it
 * knows where every panel landed. */
export function edge() {
  return null
}
