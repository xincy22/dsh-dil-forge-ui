/**
 * DIL — the host renderer.
 *
 * The runtime emits operations, never elements: CREATE/SET/TEXT/PLACE/REMOVE
 * against integer node ids plus one string table per batch. This package is the
 * third layer of the README's boundary table: it decodes that wire (./decode.js)
 * and paints the catalog as elements (./draw/*). It holds no evaluator and no
 * parser, so a consumer that only wants to paint a card never loads the
 * compiler by itself.
 *
 * The visual layer lives in theme.css and its vocabulary in theme.js: every
 * element carries `dil-el` plus component and token classes, and only the values
 * that are data (a progress width, a chart coordinate, an avatar diameter) stay
 * inline. A class the renderer emits but theme.css does not define is caught by
 * test/theme.test.mjs, so the two cannot drift.
 *
 * The composite components (statRow, pricingCard, productCard, choiceCard) are
 * expanded inside the runtime, so they arrive as the trees they produced and
 * never as component names. A name this file does not know is drawn as a
 * visible placeholder rather than dropped: a missing element with no label is
 * far harder to diagnose than a labelled one.
 *
 * The element factory is injected as option.h, so this module never imports
 * React and can be exercised outside a browser.
 *
 * Public surface — the whole of it:
 *   renderBatch(batch, { h, nodes?, onHandler?, diagnostics?, source? })
 *     -> { nodes, root, element, diagnostics, problems }
 *   decodeBatch(batch, nodes?, options?)           -> { nodes, root }
 *   componentNames()                               -> string[]
 *
 * @module dil-core/render
 */
import { COMPONENTS } from 'dil-core'
import { cx } from '../theme/index.js'
import { el, str, kids, flatten } from './dom.js'
import { decodeBatch } from './decode.js'
export { decodeBatch } from './decode.js'
import { weakProblems, locateProblems, diagnosticsBadge } from './diagnostics.js'
import { RENDERERS, installRenderNode } from './registry.js'

/* The families register themselves on import; the order is the catalog's, and
 * a name registered twice is the same function twice, which cannot happen here
 * because each family owns its own components. */
import './draw/layout.js'
import './draw/text.js'
import './draw/controls.js'
import './draw/data.js'
import './draw/media.js'
import './draw/svg.js'
import './draw/chart.js'
import './draw/misc.js'
import { board, pane, edge, lane } from './board/index.js'

Object.assign(RENDERERS, { board, lane, node: pane, edge })

/** The visible placeholder for a component this host cannot draw. */
function placeholder(node, ctx, why) {
  return el(ctx, 'div', {
    className: cx('dil-el', 'dil-placeholder'),
  }, [
    el(ctx, 'span', {
      className: cx('dil-el', 'dil-placeholder-title'),
    }, 'DIL: unsupported component <' + str(node.type) + '>'),
    el(ctx, 'span', undefined, why),
  ])
}

/**
 * Render one decoded node.
 * @param {object} node - a node decoded by core's decodeTree.
 * @param {object} ctx - { h, nodes }.
 */
export function renderNode(node, ctx) {
  if (node === undefined || node === null) return null
  if (node.type === '#text') return str(node.text)
  /* '#root' and '#fragment' are containers the runtime emits for the document
   * body; neither is a catalog component and neither draws a box. */
  if (node.type === '#root' || node.type === '#fragment') return kids(node, ctx)
  if (node.type === '#error') {
    return el(ctx, 'div', {
      className: cx('dil-el', 'dil-error'),
    }, str(node.props.message, 'DIL component failed'))
  }
  if (node.type === '#unsupported') {
    return placeholder(node, ctx, 'nesting depth exceeded: ' + str(node.props.why))
  }
  const renderer = Object.prototype.hasOwnProperty.call(RENDERERS, node.type) ? RENDERERS[node.type] : undefined
  if (renderer === undefined) {
    const known = Object.prototype.hasOwnProperty.call(COMPONENTS, node.type)
    return placeholder(node, ctx, known
      ? 'the catalog knows this component; this host has no renderer for it yet'
      : 'not in the dil-core catalog')
  }
  const produced = renderer(node, node.props === undefined ? {} : node.props, ctx)
  if (produced !== null && typeof produced === 'object' && 'spacer' in produced) {
    return el(ctx, 'div', {
      className: cx('dil-el', 'dil-spacer'),
      style: { height: produced.spacer },
    }, [])
  }
  return produced
}

installRenderNode(renderNode)

/**
 * Render one runtime batch.
 *
 * @param {object} batch - { ops, strings } as the runtime emitted it; an
 *   optional onHandler resolves handler ids into callables.
 * @param {object} options - { h, nodes?, onHandler?, diagnostics?, source? }; h
 *   is the element factory (React.createElement in the web shell, a stub in a
 *   test), `diagnostics` is the compile report to badge and `source` the text
 *   it was compiled from. Both are optional: a paint of an already-decoded tree
 *   has no report, and a card with no weak problem is exactly that.
 *   `onHandler` resolves a wire handler id into a callable and is forwarded to
 *   the decoder; when it is given it takes precedence over `batch.onHandler`,
 *   because the caller owns the channel the ids came from. Dropping it here
 *   leaves every onChange/onClick/onSubmit undefined — the card paints and
 *   cannot be operated.
 * @returns {{ nodes: Map, root: object, element: Array, diagnostics: Array,
 *   problems: Array }} `problems` is the located weak list, empty when clean.
 *   When it is not empty the element list gains one corner badge, appended
 *   after the card's own content: the fence is the badge's containing block, so
 *   the mark sits in its corner without taking a row of the card's layout.
 */
export function renderBatch(batch, options) {
  const h = options === undefined ? undefined : options.h
  if (typeof h !== 'function') throw new Error('dil-core/render: a createElement function is required')
  const nodes = options.nodes === undefined ? new Map() : options.nodes
  const diagnostics = []
  const decoded = decodeBatch(batch, nodes, { onHandler: options.onHandler })
  const ctx = { h, nodes: decoded.nodes, diagnostics }
  const content = flatten(kids(decoded.root, ctx))
  const problems = weakIn(options)
  const badge = diagnosticsBadge(problems, ctx)
  const element = badge === null ? content : content.concat([badge])
  return { nodes: decoded.nodes, root: decoded.root, element, diagnostics, problems }
}

/**
 * The weak problems a paint should badge, with their source lines.
 *
 * The policy — which codes are weak, and what happens to them — lives in
 * ./diagnostics.js; this is only where the report enters the paint. A missing
 * report is not an error: it means the caller paints a tree it already has.
 */
function weakIn(options) {
  const report = options === undefined ? undefined : options.diagnostics
  if (!Array.isArray(report)) return []
  return locateProblems(weakProblems(report), options.source)
}

/** Component names the catalog knows; a host can report coverage with it. */
export function componentNames() {
  return Object.keys(COMPONENTS)
}
