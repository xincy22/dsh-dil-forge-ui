/**
 * DIL — built-in stroke SVG icon registry.
 *
 * Pure inline SVG paths using `stroke="currentColor"`. Zero external icon fonts,
 * zero network requests, automatic light/dark and semantic tone inheritance.
 *
 * @module dil-core/render/icons
 */
import { svgEl } from './dom.js'

/** Each entry is an array of [tag, attrs] in a 24x24 viewBox. */
export const ICONS = Object.freeze({
  cpu: [
    ['rect', { x: 5, y: 5, width: 14, height: 14, rx: 2 }],
    ['rect', { x: 9, y: 9, width: 6, height: 6 }],
    ['path', { d: 'M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3' }],
  ],
  chip: [
    ['rect', { x: 5, y: 5, width: 14, height: 14, rx: 2 }],
    ['rect', { x: 9, y: 9, width: 6, height: 6 }],
    ['path', { d: 'M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3' }],
  ],
  memory: [
    ['rect', { x: 2, y: 6, width: 20, height: 12, rx: 2 }],
    ['path', { d: 'M5 9h4v5H5zm10 0h4v5h-4zM6 18v3m4-3v3m4-3v3m4-3v3' }],
  ],
  network: [
    ['rect', { x: 8, y: 2, width: 8, height: 6, rx: 1 }],
    ['rect', { x: 1, y: 16, width: 8, height: 6, rx: 1 }],
    ['rect', { x: 15, y: 16, width: 8, height: 6, rx: 1 }],
    ['path', { d: 'M12 8v4M5 16v-4h14v4' }],
  ],
  server: [
    ['rect', { x: 2, y: 3, width: 20, height: 8, rx: 2 }],
    ['rect', { x: 2, y: 13, width: 20, height: 8, rx: 2 }],
    ['path', { d: 'M6 7h.01M6 17h.01M10 7h8M10 17h8' }],
  ],
  layers: [
    ['path', { d: 'M12 2L2 7l10 5 10-5-10-5z' }],
    ['path', { d: 'M2 12l10 5 10-5M2 17l10 5 10-5' }],
  ],
  zap: [
    ['path', { d: 'M13 2L3 14h9l-1 8 10-12h-9l1-8z' }],
  ],
  check: [
    ['path', { d: 'M20 6L9 17l-5-5' }],
  ],
  'check-circle': [
    ['circle', { cx: 12, cy: 12, r: 9 }],
    ['path', { d: 'M8.5 12.5l2.3 2.3 4.7-5.1' }],
  ],
  'check-square': [
    ['rect', { x: 3, y: 3, width: 18, height: 18, rx: 4 }],
    ['path', { d: 'M8 12.5l2.7 2.7 5.3-5.7' }],
  ],
  x: [
    ['path', { d: 'M18 6L6 18M6 6l12 12' }],
  ],
  info: [
    ['circle', { cx: 12, cy: 12, r: 9 }],
    ['path', { d: 'M12 16v-4m0-4h.01' }],
  ],
  alert: [
    ['path', { d: 'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z' }],
    ['path', { d: 'M12 9v4m0 4h.01' }],
  ],
  warning: [
    ['path', { d: 'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z' }],
    ['path', { d: 'M12 9v4m0 4h.01' }],
  ],
  search: [
    ['circle', { cx: 11, cy: 11, r: 7 }],
    ['path', { d: 'M21 21l-4.3-4.3' }],
  ],
  sparkle: [
    ['path', { d: 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z' }],
  ],
  code: [
    ['path', { d: 'M16 18l6-6-6-6M8 6l-6 6 6 6' }],
  ],
  terminal: [
    ['path', { d: 'M4 17l6-5-6-5M12 19h8' }],
  ],
  database: [
    ['ellipse', { cx: 12, cy: 5, rx: 8, ry: 3 }],
    ['path', { d: 'M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5' }],
    ['path', { d: 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3' }],
  ],
  globe: [
    ['circle', { cx: 12, cy: 12, r: 9 }],
    ['path', { d: 'M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18' }],
  ],
  link: [
    ['path', { d: 'M10 13a5 5 0 0 0 7.5.5l2.5-2.5a5 5 0 0 0-7.1-7.1L11.5 5.3' }],
    ['path', { d: 'M14 11a5 5 0 0 0-7.5-.5L4 13a5 5 0 0 0 7.1 7.1l1.4-1.4' }],
  ],
  external: [
    ['path', { d: 'M14 4h6v6M10 14L20 4M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5' }],
  ],
  copy: [
    ['rect', { x: 9, y: 9, width: 12, height: 12, rx: 2 }],
    ['path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }],
  ],
  refresh: [
    ['path', { d: 'M21 12a9 9 0 1 1-2.6-6.4L21 8' }],
    ['path', { d: 'M21 3v5h-5' }],
  ],
  'arrow-down': [
    ['path', { d: 'M12 4v16m0 0l-5-5m5 5l5-5' }],
  ],
  'arrow-right': [
    ['path', { d: 'M4 12h16m0 0l-5-5m5 5l-5 5' }],
  ],
  'arrow-up': [
    ['path', { d: 'M12 20V4m0 0l-5 5m5-5l5 5' }],
  ],
  'chevron-left': [
    ['path', { d: 'M15 18l-6-6 6-6' }],
  ],
  'chevron-right': [
    ['path', { d: 'M9 6l6 6-6 6' }],
  ],
  sliders: [
    ['path', { d: 'M4 6h16M4 12h16M4 18h16' }],
    ['circle', { cx: 8, cy: 6, r: 2 }],
    ['circle', { cx: 16, cy: 12, r: 2 }],
    ['circle', { cx: 11, cy: 18, r: 2 }],
  ],
  chart: [
    ['path', { d: 'M3 3v18h18' }],
    ['path', { d: 'M7 15l4-5 4 3 5-7' }],
  ],
  clock: [
    ['circle', { cx: 12, cy: 12, r: 9 }],
    ['path', { d: 'M12 7v5l3 2' }],
  ],
  book: [
    ['path', { d: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20' }],
    ['path', { d: 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z' }],
  ],
  star: [
    ['path', { d: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3z' }],
  ],
  file: [
    ['path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }],
    ['path', { d: 'M14 2v6h6' }],
  ],
  box: [
    ['path', { d: 'M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z' }],
    ['path', { d: 'M3.3 7L12 12l8.7-5M12 22V12' }],
  ],
  grid: [
    ['rect', { x: 3, y: 3, width: 7, height: 7, rx: 1 }],
    ['rect', { x: 14, y: 3, width: 7, height: 7, rx: 1 }],
    ['rect', { x: 3, y: 14, width: 7, height: 7, rx: 1 }],
    ['rect', { x: 14, y: 14, width: 7, height: 7, rx: 1 }],
  ],
  shield: [
    ['path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' }],
  ],
  settings: [
    ['circle', { cx: 12, cy: 12, r: 3 }],
    ['path', { d: 'M19.4 15a1.65 1.65 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.65 1.65 0 0 0-1.8-.3 1.65 1.65 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.65 1.65 0 0 0-1-1.5 1.65 1.65 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.65 1.65 0 0 0 .3-1.8 1.65 1.65 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.65 1.65 0 0 0 1.5-1 1.65 1.65 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.65 1.65 0 0 0 1.8.3h.1a1.65 1.65 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.65 1.65 0 0 0 1 1.5 1.65 1.65 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.65 1.65 0 0 0-.3 1.8v.1a1.65 1.65 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.65 1.65 0 0 0-1.5 1z' }],
  ],
})

const ICON_PX = { xs: 14, sm: 16, md: 18, lg: 22, xl: 26, '2xl': 30, '3xl': 34 }

/** Return a crisp inline SVG element for a known icon name, or null. */
export function renderIconSvg(ctx, name, size, className) {
  const key = typeof name === 'string' ? name.trim().toLowerCase() : ''
  const parts = Object.prototype.hasOwnProperty.call(ICONS, key) ? ICONS[key] : undefined
  if (parts === undefined) return null
  const px = typeof size === 'number' && Number.isFinite(size) && size > 0
    ? size
    : (Object.prototype.hasOwnProperty.call(ICON_PX, size) ? ICON_PX[size] : 18)
  return svgEl(ctx, 'svg', {
    viewBox: '0 0 24 24',
    width: px,
    height: px,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true',
    className: className || 'dil-icon-svg',
  }, parts.map(([tag, attrs], index) => svgEl(ctx, tag, Object.assign({ key: 'ic' + index }, attrs), [])))
}
