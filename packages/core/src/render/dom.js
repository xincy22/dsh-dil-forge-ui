/**
 * DIL — element construction and class vocabulary.
 *
 * The renderer never imports React: the element factory is injected as
 * `ctx.h` so this module can run outside a browser. Every helper here takes that
 * context and returns an element; none of them reads global state.
 *
 * Class rules: `dil-el` goes on every element, a component class names the
 * component, and a token class (dil-pad-N, dil-tone-brand) carries the look.
 * theme.css owns the values, so a colour never appears inline.
 *
 * @module dil-core/render/dom
 */
import {
  SPACE, FINE,
  cx, pad, gap, marginY, radiusClass, sizeClass, weightClass,
  toneClass, fillClass, edgeClass, strokeClass, badgeToneClass,
  surfaceClass, alignClass, justifyClass, widthClass, textAlignClass,
  gridClass, kvClass, galleryClass,
} from '../theme/index.js'
import { lookup } from './registry.js'

/* ---- element construction ---- */

/**
 * Tags React renders as a single self-closing element.
 *
 * React refuses any `children` prop on these — present at all, not merely
 * non-empty — so `el(ctx, 'input', props, [])` throws error #137 the moment the
 * card mounts. The list is React's own; the renderer emits only `input` and
 * `img` today, but a helper that knows the rule should not need teaching twice.
 */
const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
])

/**
 * Tags that take no child element, only their own value.
 *
 * `textarea` is not a void tag, but it trips the same React rule by another
 * name: a textarea with children is read as `defaultValue`, and a textarea with
 * both `value` and `defaultValue` throws. Passing an empty children array is
 * enough to count, so a bound field failed the same way the slider did.
 */
const VALUE_TAGS = new Set(['textarea'])

/** Whether a children argument means "this element has no content". */
function vacant(children) {
  if (children === undefined || children === null || children === '') return true
  return Array.isArray(children) && children.length === 0
}

/**
 * The one element factory this module uses.
 *
 * \`options\` is a prop object with an optional className; the style it carries is
 * the dynamic part of the design (geometry, state), never the visual language.
 */
export function el(ctx, tag, options, children, key) {
  const props = options === undefined || options === null ? {} : options
  const merged = key === undefined ? props : Object.assign({}, props, { key })
  /* A void element takes no children argument at all: React rejects `[]` the
   * same way it rejects a string, and an empty array is what a caller who has
   * nothing to say naturally writes. A value tag is the same trade: its text is
   * its `value`, never a child. The key still rides in props. */
  if (VOID_TAGS.has(tag)) return ctx.h(tag, merged)
  if (VALUE_TAGS.has(tag)) return vacant(children) ? ctx.h(tag, merged) : ctx.h(tag, merged, children)
  const list = Array.isArray(children) ? children : [children]
  return ctx.h(tag, merged, list)
}

/**
 * An SVG element.
 *
 * SVG takes geometry as attributes - \`viewBox\`, \`points\`,
 * \`preserveAspectRatio\` - and an attribute folded into \`style\` is silently
 * ignored, which draws an empty box. CSS words are the exception: they go in
 * \`style\` like anywhere else, and a colour is a class (theme.css owns the
 * paint so a tone flip does not need a second inline value).
 */
export function svgEl(ctx, tag, attributes, children) {
  const props = {}
  const style = {}
  for (const [name, value] of Object.entries(attributes === undefined ? {} : attributes)) {
    if (value === undefined || value === null) continue
    if (name === 'style' && typeof value === 'object') Object.assign(style, value)
    else if (STYLE_WORDS.has(name)) style[name] = value
    else props[name] = value
  }
  if (Object.keys(style).length > 0) props.style = style
  return ctx.h(tag, props, children === undefined ? [] : children)
}

/** Attribute names that are really CSS, so \`svgEl\` routes them to \`style\`. */
const STYLE_WORDS = new Set([
  'fill', 'fillOpacity', 'stroke', 'strokeOpacity', 'strokeWidth', 'strokeLinecap', 'strokeLinejoin',
  'opacity', 'display', 'color', 'fontSize', 'fontWeight', 'fontFamily', 'margin', 'maxWidth',
])

/** Turn the css escape hatch into style entries; it stays inline on purpose. */
export function mergeCss(css) {
  if (typeof css !== 'string' || css.trim() === '') return undefined
  const out = {}
  for (const pair of css.split(';')) {
    const at = pair.indexOf(':')
    if (at === -1) continue
    const key = pair.slice(0, at).trim()
    const value = pair.slice(at + 1).trim()
    if (key === '' || value === '') continue
    out[key.replace(/-([a-z])/g, (match, letter) => letter.toUpperCase())] = value
  }
  return Object.keys(out).length === 0 ? undefined : out
}

/** A missing token must degrade to the first step, not to an empty attribute. */
export function step(value, fallback) {
  return value === undefined ? fallback : value
}

/** Resolve one inset token to a literal px value. */
export function insetPx(value) {
  if (typeof value === 'number' && Object.prototype.hasOwnProperty.call(SPACE, value)) return SPACE[value] + 'px'
  if (typeof value === 'string' && Object.prototype.hasOwnProperty.call(FINE, value)) return FINE[value] + 'px'
  return undefined
}

/** Object inset values paint four sides inline; uniform values keep their class. */
export function insetStyle(value, property) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined
  const out = {}
  const set = (part, name) => {
    const px = insetPx(value[part])
    if (px !== undefined) out[name] = px
  }
  if (value.x !== undefined) { set('x', property + 'Left'); set('x', property + 'Right') }
  if (value.y !== undefined) { set('y', property + 'Top'); set('y', property + 'Bottom') }
  set('top', property + 'Top')
  set('right', property + 'Right')
  set('bottom', property + 'Bottom')
  set('left', property + 'Left')
  return Object.keys(out).length === 0 ? undefined : out
}

/** Merge inline geometry fragments; an empty result stays undefined. */
export function styleOf(...parts) {
  const out = {}
  for (const part of parts) if (part !== undefined && part !== null) Object.assign(out, part)
  return Object.keys(out).length === 0 ? undefined : out
}

/** The inline half of a container: the css escape hatch plus object insets. */
export function surfaceStyle(props) {
  return styleOf(mergeCss(props.css), insetStyle(props.padding, 'padding'), insetStyle(props.gap, 'gap'))
}


/* ---- class vocabulary ---- */
/** Class names for the layout containers, from the props the catalog validates. */
export function surfaceClassNames(props, base) {
  return cx(
    'dil-el',
    base,
    pad(props.padding),
    gap(props.gap),
    props.radius === undefined ? undefined : radiusClass(props.radius, 'sm'),
    props.border === true ? 'dil-outline' : undefined,
    props.background === undefined ? undefined : surfaceClass(props.background),
    props.align === undefined ? undefined : alignClass(props.align),
    props.justify === undefined ? undefined : justifyClass(props.justify),
    props.wrap === true ? 'dil-row-wrap' : undefined,
    props.grow === true ? 'dil-grow' : undefined,
    widthClass(props.width),
  )
}

/** Class names for the two typography bearers, title and text. */
export function textClassNames(props, fallbackSize, base) {
  return cx(
    'dil-el',
    base,
    props.size === undefined ? sizeClass(fallbackSize) : sizeClass(props.size, fallbackSize),
    props.tone === undefined ? undefined : toneClass(props.tone),
    props.weight === undefined ? undefined : weightClass(props.weight),
    props.align === undefined ? undefined : textAlignClass(props.align),
    props.mono === true ? 'dil-mono' : undefined,
  )
}

/**
 * Render a node's children.
 *
 * The registry is a seam, not an indirection: board/ and draw/layout both need
 * renderNode, and neither may import render/index.js without a cycle. Looking
 * the renderer up at call time keeps the dependency graph a tree.
 */
export function kids(node, ctx) {
  return node.children.map((child) => lookup()(child, ctx))
}

export function str(value, fallback) {
  if (value === undefined || value === null) return fallback === undefined ? '' : fallback
  return String(value)
}

/** React accepts nested arrays, but an empty fence must read as empty. */
export function flatten(list, out = []) {
  for (const item of list) {
    if (Array.isArray(item)) flatten(item, out)
    else if (item !== null && item !== undefined) out.push(item)
  }
  return out
}
