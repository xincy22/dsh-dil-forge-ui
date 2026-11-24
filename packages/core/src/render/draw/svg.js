/**
 * DIL — vector primitives.
 *
 * The canvas and its five primitives draw through the injected SVG element
 * factory. The catalog whitelist has no event props and no URL props, so a
 * document cannot attach a handler or load a remote resource here. Geometry is
 * literal data; paint references a theme variable, never a hard-coded colour.
 *
 * @module dil-core/render/draw/svg
 */
import { cx, SIZE } from '../../theme/index.js'
import { el, svgEl, kids, str } from '../dom.js'
import { register } from '../registry.js'
import { textOf } from '../handlers.js'

const TONE_VAR = {
  neutral: '--dil-ink', muted: '--dil-faint', brand: '--dil-brand',
  success: '--dil-badge-success', warn: '--dil-badge-warning',
  error: '--dil-badge-danger', info: '--dil-badge-info',
}
function paint(tone) {
  return 'var(' + (TONE_VAR[tone] === undefined ? TONE_VAR.neutral : TONE_VAR[tone]) + ')'
}
function dash(value) {
  return value === 'dashed' ? '5 4' : value === 'dotted' ? '2 4' : undefined
}
function shapeProps(props, className) {
  const tone = props.tone
  const stroke = props.strokeWidth === undefined ? 1.5 : Number(props.strokeWidth)
  return {
    className: cx('dil-el', className),
    fill: props.fill === true ? paint(tone) : 'none',
    stroke: paint(tone),
    strokeWidth: stroke,
    strokeDasharray: dash(props.dash),
    opacity: props.opacity === undefined ? undefined : Number(props.opacity),
  }
}

register({
  svg: (node, props, ctx) => svgEl(ctx, 'svg', {
    viewBox: str(props.viewBox, '0 0 320 120'),
    width: props.width === undefined ? undefined : Number(props.width),
    height: props.height === undefined ? undefined : Number(props.height),
    role: 'img',
    'aria-label': props.ariaLabel === undefined ? undefined : str(props.ariaLabel),
    className: cx('dil-svg', props.className),
  }, kids(node, ctx)),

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

  'svg-text': (node, props, ctx) => svgEl(ctx, 'text', {
    x: Number(props.x) || 0, y: Number(props.y) || 0,
    textAnchor: props.anchor === undefined ? undefined : props.anchor,
    className: cx('dil-el', 'dil-svg-text'),
    fill: paint(props.tone),
    fontSize: SIZE[props.size] === undefined ? SIZE.sm : SIZE[props.size],
  }, str(props.text, textOf(node))),

})
