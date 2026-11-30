/**
 * DIL — board edges.
 *
 * An edge draws nothing on its own: the board collects them, measures where the
 * panels landed and routes each one once. Two things live here, and both are
 * geometry rather than paint: the marker reference a direction asks for, and the
 * SVG path element (plus optional midpoint label) that carries the route.
 *
 * The marker reference is inline because it names an id inside the same SVG
 * document: theme.css must stay free of `url()` so a page can inline it without
 * resolving anything.
 *
 * @module dil-core/render/board/edges
 */
import { cx, strokeClass, toneClass } from '../../theme/index.js'
import { el, svgEl } from '../dom.js'

/** Which ends of an edge carry the arrowhead marker. */
function markerStyle(arrow, markers) {
  const head = markers && markers.head ? markers.head : 'arrowHead'
  const tail = markers && markers.tail ? markers.tail : 'arrowTail'
  if (arrow === 'none') return { markerStart: 'none', markerEnd: 'none' }
  // Marker ids are document fragments, not classes: keeping the dil- prefix off
  // them stops the class contract from reading an id as an undeclared class.
  if (arrow === 'start') return { markerStart: 'url(#' + tail + ')', markerEnd: 'none' }
  if (arrow === 'both') return { markerStart: 'url(#' + tail + ')', markerEnd: 'url(#' + head + ')' }
  return { markerStart: 'none', markerEnd: 'url(#' + head + ')' }
}

/**
 * Draw one routed edge.
 *
 * @param {object} ctx - { h, nodes }.
 * @param {object} link - { from, to, props } as the board read it.
 * @param {{ path: string }} route - the geometry routeEdge returned.
 * @param {number} [index] - stable index so repeated participant pairs keep unique keys.
 * @param {{ head?: string, tail?: string }} [markers] - board-scoped SVG marker ids.
 * @returns {object} the SVG path element.
 */
export function edgePath(ctx, link, route, index = 0, markers) {
  const stroke = link.props.tone === undefined ? undefined : strokeClass(link.props.tone)
  const strokeWidth = Number(link.props.width) > 0 ? Number(link.props.width) : undefined
  const style = Object.assign(
    {},
    markerStyle(link.props.arrow === undefined ? 'end' : String(link.props.arrow), markers),
    strokeWidth === undefined ? undefined : { strokeWidth },
  )
  return svgEl(ctx, 'path', {
    key: 'board-edge-' + index + '-' + link.from + '-' + link.to,
    d: route.path,
    fill: 'none',
    className: cx('dil-edge-line', stroke),
    'data-arrow': link.props.arrow === undefined ? 'end' : String(link.props.arrow),
    'data-dash': link.props.dash === undefined ? 'solid' : String(link.props.dash),
    style,
  }, [])
}

/**
 * Draw one optional midpoint edge label as an HTML chip over the SVG layer.
 *
 * @param {object} ctx
 * @param {object} link
 * @param {{ x: number, y: number }} mid
 * @param {number} index
 * @param {boolean} [selfCall]
 * @returns {object|null}
 */
export function edgeLabel(ctx, link, mid, index, selfCall = false) {
  const text = link && link.props && link.props.label !== undefined ? String(link.props.label).trim() : ''
  if (text === '' || mid === undefined || mid === null) return null
  return el(ctx, 'span', {
    key: 'board-edge-label-' + index,
    className: cx(
      'dil-el', 'dil-edge-label',
      selfCall ? 'dil-edge-label-self' : undefined,
      link.props.tone === undefined ? undefined : toneClass(link.props.tone),
    ),
    style: { left: mid.x + 'px', top: mid.y + 'px' },
  }, text)
}

/**
 * Which node ids an edge names.
 *
 * A board may carry an edge whose endpoint was renamed away, and the runtime
 * cannot know: the ids are strings the model wrote. Reporting them here keeps
 * the check next to the reading of the props instead of in the drawing pass.
 *
 * @param {Array<object>} edges - the edge children of a board node.
 * @returns {Array<{ from: string, to: string, props: object }>}
 */
export function readLinks(edges) {
  return edges.map((child) => ({
    from: String(child.props.from === undefined ? '' : child.props.from),
    to: String(child.props.to === undefined ? '' : child.props.to),
    props: child.props,
    child,
  })).filter((link) => link.from !== '' && link.to !== '')
}

/**
 * Diagnostics for edges that name a node the board does not have.
 *
 * The shape matches a compile-time diagnostic on purpose: a host that already
 * prints `{ code, component, prop }` from the compiler can print this one with
 * the same formatter and no special case.
 *
 * @param {Array<{ from: string, to: string }>} links
 * @param {Set<string>} ids - the ids of the panels or participants on the board.
 * @returns {Array<{ code: 'unknown_edge_target', from: string, to: string, missing: string }>}
 */
export function missingEdgeTargets(links, ids) {
  const out = []
  for (const link of links) {
    if (ids.has(link.from) && ids.has(link.to)) continue
    out.push({
      code: 'unknown_edge_target',
      from: link.from,
      to: link.to,
      missing: ids.has(link.from) ? link.to : link.from,
    })
  }
  return out
}
