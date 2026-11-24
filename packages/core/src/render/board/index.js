/**
 * DIL — the board.
 *
 * A board is a canvas of absolutely placed panels joined by edges. Three things
 * happen here and nowhere else: the boxes are measured (./measure.js), the
 * engine places them, and the edges are routed once every panel has landed
 * (./edges.js). Drawing a panel's contents is not this layer's job — it calls
 * back through the registry like any other container would.
 *
 * There is no diagram type: the layout takes a list of boxes and a list of
 * connections, so the same board draws a flow, a dependency graph or a mind-map
 * without the renderer knowing which one it is.
 *
 * @module dil-core/render/board
 */
import { DEFAULT_ENGINE, layoutWith, routeEdge } from '../../layout.js'
import { SPACE, cx, gap, toneClass, surfaceClass } from '../../theme/index.js'
import { el, svgEl, kids } from '../dom.js'
import { lookup } from '../registry.js'
import { nodeHeight } from './measure.js'
import { edgePath, readLinks, missingEdgeTargets } from './edges.js'

/** A renderer result is one element or a list; the caller wants a list. */
function asList(value) {
  if (value === null || value === undefined) return []
  return Array.isArray(value) ? value.flat() : [value]
}

/** A spacing token that is absent falls back to its step, not to `undefined`. */
function nz(value, fallback) {
  return typeof value === 'number' ? value : (fallback === undefined ? 0 : fallback)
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
  const panels = children.filter((child) => child !== null && child !== undefined && child.type === 'node')
  const edgeNodes = children.filter((child) => child !== null && child !== undefined && child.type === 'edge')
  const loose = children.filter((child) => child !== null && child !== undefined && child.type !== 'node' && child.type !== 'edge')

  const gapStep = props.gap === undefined ? 8 : nz(SPACE[props.gap])
  const direction = props.direction === undefined ? 'right' : String(props.direction)
  const curve = props.curve === undefined ? 'bezier' : String(props.curve)
  const padding = props.padding === undefined ? 16 : nz(SPACE[props.padding])

  /* A node's box comes from the props it declared. Measuring real text here
   * would need the DOM, and the renderer is a pure function of the wire; what
   * measure.js can promise is that the same node always yields the same box. */
  const boxes = panels.map((child, index) => {
    const id = String(child.props.id === undefined ? 'node-' + index : child.props.id)
    const width = Number(child.props.width) > 0 ? Number(child.props.width) : 220
    const measured = nodeHeight(child, width)
    return {
      id,
      width,
      height: measured.height,
      // Carried through so the panel can mark itself. A measurement nobody acts
      // on is the same silent clip the measurement was added to prevent.
      overflowed: measured.overflowed === true,
      x: typeof child.props.x === 'number' ? child.props.x : undefined,
      y: typeof child.props.y === 'number' ? child.props.y : undefined,
    }
  })

  const links = readLinks(edgeNodes)

  /* An edge that names a panel the board does not have would otherwise vanish:
   * the route lookup below simply finds nothing. Report it on the render result
   * instead, in the shape a compile-time diagnostic already has. */
  const ids = new Set(boxes.map((box) => box.id))
  const diagnostics = ctx.diagnostics === undefined ? [] : ctx.diagnostics
  for (const diagnostic of missingEdgeTargets(links, ids)) diagnostics.push(diagnostic)

  const laid = layoutWith(
    props.layout === undefined ? DEFAULT_ENGINE : String(props.layout),
    boxes,
    links,
    {
      direction,
      gap: gapStep + 16,
      rankGap: Number(props.spacing) > 0 ? Number(props.spacing) : undefined,
    },
  )

  const placed = boxes.map((box, index) => {
    const child = panels[index]
    const at = laid.positions.get(box.id)
    if (at === undefined) return null
    const place = {
      position: 'absolute',
      left: at.x + 'px',
      top: at.y + 'px',
      width: at.width + 'px',
      minHeight: at.height + 'px',
    }
    return el(ctx, 'div', {
      key: 'board-node-' + box.id,
      className: cx('dil-el', 'dil-board-node', child.props.tone === undefined ? undefined : toneClass(child.props.tone)),
    }, [
      el(ctx, 'div', { className: cx('dil-el', 'dil-board-node-inner'), style: place }, [
        ...asList(lookup()(child, ctx)),
        // The marker is positioned by theme.css against .dil-node-body, so it
        // costs the layout nothing and appears only when the estimate fell short.
        box.overflowed
          ? el(ctx, 'div', {
            key: 'board-node-overflow-' + box.id,
            className: cx('dil-el', 'dil-node-overflow'),
          }, [])
          : null,
      ]),
    ])
  })

  const drawn = []
  for (const link of links) {
    const fromBox = laid.positions.get(link.from)
    const toBox = laid.positions.get(link.to)
    if (fromBox === undefined || toBox === undefined) continue
    const route = routeEdge(fromBox, toBox, {
      curve: link.props.curve === undefined ? curve : String(link.props.curve),
      fromPort: link.props.fromPort,
      toPort: link.props.toPort,
    })
    drawn.push(edgePath(ctx, link, route))
  }

  /* No floor on the canvas: a board is embedded anywhere, and one that refused
   * to be small would push a scrollbar onto a narrow cell. The renderer only
   * guarantees a non-zero size so a single node still draws. */
  const width = Math.max(1, Math.ceil(laid.width + padding * 2))
  const height = Math.max(1, Math.ceil(laid.height + padding * 2))

  return el(ctx, 'div', {
    className: cx('dil-el', 'dil-board', props.bordered === true ? 'dil-board-grid' : undefined, surfaceClass(props.background, 'none')),
    style: props.height === undefined ? undefined : { height: Number(props.height) + 'px' },
  }, [
    el(ctx, 'div', {
      className: cx('dil-el', 'dil-board-canvas'),
      style: { width, height, transform: props.fit === true ? 'scale(var(--dil-board-fit, 1))' : undefined, transformOrigin: 'top left' },
    }, [
      drawn.length === 0 ? null : svgEl(ctx, 'svg', {
        className: 'dil-board-edges',
        viewBox: '0 0 ' + width + ' ' + height,
        width,
        height,
        'aria-hidden': 'true',
      }, [
        /* One marker pair for the whole board. context-stroke makes the head
         * take the colour of the line it terminates, so a toned edge needs no
         * second definition. */
        svgEl(ctx, 'defs', {}, [
          svgEl(ctx, 'marker', {
            id: 'arrowHead',
            viewBox: '0 0 10 10',
            refX: 9,
            refY: 5,
            markerWidth: 6,
            markerHeight: 6,
            orient: 'auto-start-reverse',
            markerUnits: 'strokeWidth',
          }, [svgEl(ctx, 'path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: 'context-stroke' }, [])]),
          svgEl(ctx, 'marker', {
            id: 'arrowTail',
            viewBox: '0 0 10 10',
            refX: 1,
            refY: 5,
            markerWidth: 6,
            markerHeight: 6,
            orient: 'auto-start-reverse',
            markerUnits: 'strokeWidth',
          }, [svgEl(ctx, 'path', { d: 'M 10 0 L 0 5 L 10 10 z', fill: 'context-stroke' }, [])]),
        ]),
        ...drawn,
      ]),
      ...placed,
      ...loose.map((child, index) => el(ctx, 'div', {
        key: 'board-loose-' + index,
        className: cx('dil-el', 'dil-board-node'),
        style: { position: 'absolute', left: padding + 'px', top: (laid.height + padding * 2 + index * 8) + 'px' },
      }, lookup()(child, ctx))),
    ]),
  ])
}

/**
 * Draw one panel on a board.
 *
 * The board owns the position; this draws the panel's box and hands the body to
 * the ordinary path. When the content needs more room than the height the
 * layout reserved, a marker says so — a clipped panel with no label is far
 * harder to diagnose than a labelled one.
 *
 * @param {object} node
 * @param {object} props
 * @param {object} ctx - { h, nodes, diagnostics }.
 * @returns {object} the panel element.
 */
export function pane(node, props, ctx) {
  const width = Number(props.width) > 0 ? Number(props.width) : 220
  const overflowed = nodeHeight(node, width).overflow
  return el(ctx, 'div', {
    className: cx('dil-el', 'dil-node', props.tone === undefined ? undefined : toneClass(props.tone), props.accent === true ? 'dil-node-accent' : undefined),
  }, [
    props.title === undefined ? null : el(ctx, 'div', { className: cx('dil-el', 'dil-node-title') }, [
      props.icon === undefined ? null : el(ctx, 'span', { className: cx('dil-el', 'dil-node-icon', 'dil-tone-' + (props.tone === undefined ? 'brand' : props.tone)) }, String(props.icon)),
      el(ctx, 'span', undefined, String(props.title)),
    ]),
    el(ctx, 'div', { className: cx('dil-el', 'dil-node-body') }, [
      kids(node, ctx),
      overflowed ? el(ctx, 'div', { className: cx('dil-el', 'dil-node-overflow') }, []) : null,
    ]),
  ])
}

/** An edge draws nothing itself: the board collects them and routes once it
 * knows where every panel landed. */
export function edge() {
  return null
}
