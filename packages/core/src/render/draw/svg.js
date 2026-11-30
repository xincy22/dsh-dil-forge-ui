/**
 * DIL — vector primitives.
 *
 * The canvas and its primitives draw through the injected SVG element factory.
 * The catalog whitelist has no event props and no URL props, so a document
 * cannot attach a handler or load a remote resource here. Geometry is literal
 * data; paint references a theme variable, never a hard-coded colour.
 *
 * @module dil-core/render/draw/svg
 */
import { cx, SIZE, WEIGHT } from '../../theme/index.js'
import { svgEl, kids, str } from '../dom.js'
import { register } from '../registry.js'
import { textOf } from '../handlers.js'

const TONE_VAR = {
  neutral: '--dil-ink',
  muted: '--dil-faint',
  brand: '--dil-accent-brand',
  success: '--dil-accent-success',
  warn: '--dil-accent-warning',
  error: '--dil-accent-danger',
  info: '--dil-accent-info',
  surface: '--dil-surface-sunken',
  canvas: '--dil-surface-default',
  'on-status': '--dil-text-on-status',
}

const hasOwn = (obj, key) => obj !== null && obj !== undefined && Object.prototype.hasOwnProperty.call(obj, key)

function paint(tone) {
  return 'var(' + (hasOwn(TONE_VAR, tone) ? TONE_VAR[tone] : TONE_VAR.neutral) + ')'
}

function resolveFill(props) {
  if (props.fill === false || props.fill === 'none') return 'none'
  if (props.fill === undefined) {
    return props.fillOpacity !== undefined ? paint(props.tone) : 'none'
  }
  if (props.fill === true) return paint(props.tone)
  if (typeof props.fill === 'string' && hasOwn(TONE_VAR, props.fill)) return paint(props.fill)
  return paint(props.tone)
}

function resolveStroke(props) {
  if (props.stroke === false || props.stroke === 'none') return 'none'
  if (props.strokeWidth === 0) return 'none'
  if (typeof props.stroke === 'string' && hasOwn(TONE_VAR, props.stroke)) return paint(props.stroke)
  return paint(props.tone)
}

function dash(value) {
  return value === 'dashed' ? '5 4' : value === 'dotted' ? '2 4' : undefined
}

function shapeProps(props, className) {
  const stroke = resolveStroke(props)
  const strokeWidth = stroke === 'none' ? undefined : (props.strokeWidth === undefined ? 1.5 : Number(props.strokeWidth))
  return {
    className: cx('dil-el', className),
    fill: resolveFill(props),
    fillOpacity: props.fillOpacity === undefined ? undefined : Number(props.fillOpacity),
    stroke,
    strokeOpacity: props.strokeOpacity === undefined ? undefined : Number(props.strokeOpacity),
    strokeWidth,
    strokeDasharray: dash(props.dash),
    opacity: props.opacity === undefined ? undefined : Number(props.opacity),
  }
}

register({
  svg: (node, props, ctx) => {
    const alignClass = props.align === 'center' ? 'dil-svg-center' : props.align === 'end' ? 'dil-svg-end' : undefined
    const responsive = props.width === undefined || props.maxWidth !== undefined
    return svgEl(ctx, 'svg', {
      viewBox: str(props.viewBox, '0 0 320 120'),
      width: props.width === undefined ? undefined : Number(props.width),
      height: props.height === undefined ? undefined : Number(props.height),
      maxWidth: props.maxWidth === undefined ? undefined : Number(props.maxWidth) + 'px',
      role: 'img',
      'aria-label': props.ariaLabel === undefined ? undefined : str(props.ariaLabel),
      className: cx('dil-svg', responsive ? 'dil-svg-responsive' : undefined, alignClass, props.className),
    }, kids(node, ctx))
  },

  path: (node, props, ctx) => svgEl(ctx, 'path', Object.assign(shapeProps(props, 'dil-svg-path'), {
    d: str(props.d, ''),
  }), []),

  rect: (node, props, ctx) => svgEl(ctx, 'rect', Object.assign(shapeProps(props, 'dil-svg-rect'), {
    x: Number(props.x) || 0, y: Number(props.y) || 0,
    width: Number(props.width) || 0, height: Number(props.height) || 0,
    rx: props.rx === undefined ? undefined : Number(props.rx),
  }), []),

  circle: (node, props, ctx) => svgEl(ctx, 'circle', Object.assign(shapeProps(props, 'dil-svg-circle'), {
    cx: Number(props.cx) || 0, cy: Number(props.cy) || 0, r: Number(props.r) || 0,
  }), []),

  line: (node, props, ctx) => svgEl(ctx, 'line', Object.assign(shapeProps(props, 'dil-svg-line'), {
    x1: Number(props.x1) || 0, y1: Number(props.y1) || 0,
    x2: Number(props.x2) || 0, y2: Number(props.y2) || 0,
  }), []),

  polygon: (node, props, ctx) => svgEl(ctx, 'polygon', Object.assign(shapeProps(props, 'dil-svg-path'), {
    points: str(props.points, ''),
  }), []),

  polyline: (node, props, ctx) => svgEl(ctx, 'polyline', Object.assign(shapeProps(props, 'dil-svg-path'), {
    points: str(props.points, ''),
  }), []),

  'svg-text': (node, props, ctx) => {
    const numSize = typeof props.size === 'number'
      ? props.size
      : (typeof props.size === 'string' && /^\d+(?:\.\d+)?$/.test(props.size.trim()) ? Number(props.size) : null)
    return svgEl(ctx, 'text', {
      x: Number(props.x) || 0, y: Number(props.y) || 0,
      textAnchor: props.anchor === undefined ? undefined : props.anchor,
      className: cx('dil-el', 'dil-svg-text'),
      fill: paint(props.tone),
      fontSize: numSize !== null ? numSize + 'px' : (hasOwn(SIZE, props.size) ? SIZE[props.size] : SIZE.sm),
      fontWeight: props.weight === undefined ? undefined : (hasOwn(WEIGHT, props.weight) ? WEIGHT[props.weight] : props.weight),
      opacity: props.opacity === undefined ? undefined : Number(props.opacity),
    }, str(props.text, textOf(node)))
  },
})
