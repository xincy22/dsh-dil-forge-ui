/**
 * DIL - theme tokens and class names.
 *
 * The token tables stay in dil-core's catalog: this module does not invent new
 * token names, it maps the names the catalog already validates to
 *   * the CSS custom properties theme.css declares (SPACE, RADIUS, SIZE, WEIGHT),
 *   * the utility class names the renderer emits (dil-pad-N, dil-radius-lg, ...).
 *
 * The host owns what a token is worth. Core ships defaults; the design system
 * retunes exactly one of them - RADIUS - because the shipped ladder is
 * 6 / 10 / 12 / 14 / 20 and core's default (8 / 12 / 16 / 20 / 28) is one
 * host's opinion, not the vocabulary. Every key still comes from scaleTable,
 * so a token added in core is a missing class here rather than a silent gap.
 *
 * theme/structure.css is the visual half: plain CSS, no @import, no external font, so a
 * Node script (the CLI and the preview) can concatenate it into a page.
 */

import { scaleTable, FINE_SPACE, FINE_SIZE } from '../catalog/index.js'

const coreSpace = scaleTable('space')
const coreRadius = scaleTable('radius')
const coreSize = scaleTable('size')
const coreWeight = scaleTable('weight')

/** Spacing steps in px, as the catalog defines them (4px grid). */
export const SPACE = Object.freeze(
  Object.fromEntries(Object.keys(coreSpace).map((key) => [key, Number(coreSpace[key])])),
)

/** Fine px tokens, additional to the 4px ladder; keys are written as "17px". */
export const FINE = Object.freeze(
  Object.fromEntries(Object.keys(FINE_SPACE).map((key) => [key, Number(FINE_SPACE[key])])),
)

/** Fine type tokens, written as "17px" / "21px" / "29px". */
export const FINE_TYPE = Object.freeze(
  Object.fromEntries(Object.keys(FINE_SIZE).map((key) => [key, key])),
)

/**
 * The host's radius ladder. Keys are core's; the values are the design system's
 * 6 / 10 / 12 / 14 / 20 ladder, with `panel` as the large panel step and
 * `full` for pills.
 */
const RADIUS_LADDER = Object.freeze({
  none: '0px', sm: '6px', md: '10px', lg: '12px', xl: '14px', panel: '20px', full: '999px',
})
export const RADIUS = Object.freeze(
  Object.fromEntries(Object.keys(coreRadius).map((key) => [key, RADIUS_LADDER[key] ?? String(coreRadius[key])])),
)

/** The type scale: 11 / 12 / 14 / 16 / 20 / 26 / 34. */
export const SIZE = Object.freeze(
  Object.fromEntries(Object.keys(coreSize).map((key) => [key, String(coreSize[key])])),
)

/** Font weights. */
export const WEIGHT = Object.freeze(
  Object.fromEntries(Object.keys(coreWeight).map((key) => [key, Number(coreWeight[key])])),
)

/**
 * Three-layer token architecture: global raw values (theme.css) -> semantic
 * roles (below) -> component tokens (COMPONENT_TOKENS). A style overrides the
 * semantic layer only; component rules read a role and never a raw colour.
 *
 * Each name maps a semantic role to the CSS custom property that carries it.
 */
export const SEMANTIC_TOKENS = Object.freeze({
  surface: Object.freeze({
    page: '--dil-surface-page',
    default: '--dil-surface-default',
    sunken: '--dil-surface-sunken',
    raised: '--dil-surface-raised',
    overlay: '--dil-surface-overlay',
  }),
  border: Object.freeze({
    subtle: '--dil-border-subtle',
    strong: '--dil-border-strong',
  }),
  text: Object.freeze({
    primary: '--dil-text-primary',
    secondary: '--dil-text-secondary',
    faint: '--dil-text-faint',
    onInk: '--dil-text-on-ink',
    onStatus: '--dil-text-on-status',
  }),
  elevation: Object.freeze({
    card: '--dil-elevation-card',
    sunken: '--dil-elevation-sunken',
    raised: '--dil-elevation-raised',
    overlay: '--dil-elevation-overlay',
  }),
  focus: Object.freeze({ ring: '--dil-focus-ring' }),
})

/** Component tokens and the semantic role each one derives from. */
export const COMPONENT_TOKENS = Object.freeze({
  'panel-bg': '--dil-surface-sunken',
  'panel-tile-bg': '--dil-surface-raised',
  'tile-bg': '--dil-surface-raised',
  track: '--dil-surface-sunken',
  thumb: '--dil-text-primary',
  'badge-success-wash': '--dil-badge-success-soft',
  'badge-warning-wash': '--dil-badge-warning-soft',
  'badge-danger-wash': '--dil-badge-danger-soft',
  'badge-info-wash': '--dil-badge-info-soft',
  'badge-brand-wash': '--dil-badge-brand-soft',
})

/** Legacy CSS names -> semantic role names, for consumers not yet migrated. */
export const TOKEN_ALIASES = Object.freeze({
  '--dil-page': '--dil-surface-page',
  '--dil-canvas': '--dil-surface-default',
  '--dil-surface-layer-2': '--dil-surface-sunken',
  '--dil-surface-strong': '--dil-surface-sunken',
  '--dil-border': '--dil-border-subtle',
  '--dil-border-strong': '--dil-border-strong',
  '--dil-ink': '--dil-text-primary',
  '--dil-muted': '--dil-text-secondary',
  '--dil-faint': '--dil-text-faint',
  '--dil-on-status': '--dil-text-on-status',
  '--dil-focus': '--dil-focus-ring',
  '--dil-shadow': '--dil-elevation-card',
  '--dil-ring': '--dil-elevation-raised',
})

/** Semantic colour roles, in the order the catalog lists them. */
export const TONES = Object.freeze(['neutral', 'muted', 'brand', 'success', 'warn', 'error', 'info'])

/** Surfaces, from the page base to the overlay layer. */
export const SURFACES = Object.freeze(['none', 'base', 'layer-1', 'layer-2', 'layer-3', 'overlay'])

/** Cross-axis alignment. */
export const ALIGNS = Object.freeze(['start', 'center', 'end', 'stretch', 'baseline'])

/** Main-axis distribution. */
export const JUSTIFIES = Object.freeze(['start', 'center', 'end', 'between', 'around'])

/** Relative widths. `auto` means "leave the component default alone". */
export const WIDTHS = Object.freeze(['auto', 'full', 'half', 'third', 'twothirds'])

/** Text alignment (`start`/`end` are valid CSS, so they pass through). */
export const TEXT_ALIGNS = Object.freeze(['start', 'center', 'end'])

/**
 * Join class names, dropping everything falsy or not a string.
 * Returns undefined for an empty result, so an element without tokens does not
 * carry an empty className attribute.
 * @param {...(string|false|undefined|null)} names
 * @returns {string|undefined}
 */
export function cx(...names) {
  let out = ''
  for (const name of names) {
    if (typeof name !== 'string' || name === '') continue
    out = out === '' ? name : out + ' ' + name
  }
  return out === '' ? undefined : out
}

/* Space tokens arrive as numbers (`padding={4}`), radius/size/weight as strings.
 * Object keys are strings either way, so the check accepts both: a guard that
 * only took strings silently degraded every padding to 0. */
const has = (table, name) => (typeof name === 'string' || typeof name === 'number')
  && Object.prototype.hasOwnProperty.call(table, name)

/** A fine token's class fragment: `"17px"` -> `px17`. */
const fineFragment = (name) => (typeof name === 'string' && has(FINE, name) ? 'px' + name.slice(0, -2) : undefined)

/** Uniform inset token -> class fragment. Object sides are painted inline. */
const insetFragment = (name) => {
  if (typeof name === 'object' && name !== null) return undefined
  return has(SPACE, name) ? String(name) : fineFragment(name) ?? '0'
}

const insetClass = (prefix, name) => {
  if (name === undefined || name === null) return undefined
  const fragment = insetFragment(name)
  return fragment === undefined ? undefined : prefix + fragment
}

/** `padding={3}` -> `dil-pad-3`. A missing token means 0, never "leave it to CSS". */
export const pad = (name) => insetClass('dil-pad-', name)

/** `gap={2}` -> `dil-gap-2`. */
export const gap = (name) => insetClass('dil-gap-', name)

/** A block margin on the spacing scale, used by the divider and text family. */
export const marginY = (name) => insetClass('dil-my-', name)

/** A full outer margin, used by `card`. Object sides are painted inline. */
export const marginClass = (name) => insetClass('dil-margin-', name)

/** Radius token -> class. An unknown token degrades to the fallback step. */
export const radiusClass = (name, fallback = 'sm') => 'dil-radius-' + (has(RADIUS, name) ? name : fallback)

/** Type token -> class. Fine px tokens extend the ladder without renaming it. */
export const sizeClass = (name, fallback = 'md') => 'dil-size-' + (has(SIZE, name) ? name : (has(FINE_TYPE, name) ? name : fallback))

/** Weight token -> class. */
export const weightClass = (name, fallback = 'regular') => 'dil-weight-' + (has(WEIGHT, name) ? name : fallback)

const TONES_SET = new Set(TONES)
/** Tone -> text colour class. */
export const toneClass = (name, fallback = 'neutral') => 'dil-tone-' + (TONES_SET.has(name) ? name : fallback)

/** Tone -> solid fill class (progress fill, timeline dot, step number). */
export const fillClass = (name, fallback = 'brand') => 'dil-fill-' + (TONES_SET.has(name) ? name : fallback)

/** Tone -> a 3px accent rule (callout and toned cards). */
export const edgeClass = (name, fallback = 'info') => 'dil-edge-' + (TONES_SET.has(name) ? name : fallback)

/** Tone -> SVG stroke class (sparklines and lines). */
export const strokeClass = (name, fallback = 'brand') => 'dil-stroke-' + (TONES_SET.has(name) ? name : fallback)

/** Tone -> badge palette class (soft tint plus same-hue ink). */
export const badgeToneClass = (name, fallback = 'neutral') => 'dil-badge-tone-' + (TONES_SET.has(name) ? name : fallback)

const SURFACES_SET = new Set(SURFACES)
/** Surface token -> background class. */
export const surfaceClass = (name, fallback = 'none') => 'dil-surface-' + (SURFACES_SET.has(name) ? name : fallback)

const ALIGNS_SET = new Set(ALIGNS)
/** Cross-axis alignment -> class. */
export const alignClass = (name, fallback = 'start') => 'dil-align-' + (ALIGNS_SET.has(name) ? name : fallback)

const JUSTIFIES_SET = new Set(JUSTIFIES)
/** Main-axis distribution -> class. */
export const justifyClass = (name, fallback = 'start') => 'dil-justify-' + (JUSTIFIES_SET.has(name) ? name : fallback)

const WIDTHS_SET = new Set(WIDTHS)
/** Relative width -> class; "auto" and unknown values mean "no class". */
export const widthClass = (name) => (WIDTHS_SET.has(name) && name !== 'auto' ? 'dil-width-' + name : undefined)

const TEXT_ALIGNS_SET = new Set(TEXT_ALIGNS)
/** Text alignment -> class. */
export const textAlignClass = (name) => (TEXT_ALIGNS_SET.has(name) ? 'dil-ta-' + name : undefined)

/** A 1-6 column grid -> `dil-grid-N`. */
export const gridClass = (columns) => {
  const count = Number(columns)
  const step = Number.isFinite(count) ? Math.max(1, Math.min(Math.round(count), 6)) : 1
  return 'dil-grid-' + step
}

/** The kv grid's 1-3 column layout. */
export const kvClass = (columns) => {
  const count = Number(columns)
  const step = Number.isFinite(count) ? Math.max(1, Math.min(Math.round(count), 3)) : 1
  return 'dil-kv-cols-' + step
}

/** A 1-4 column gallery -> `dil-gallery-N` (2 is the renderer's default). */
export const galleryClass = (columns) => {
  const count = Number(columns)
  const step = Number.isFinite(count) ? Math.max(1, Math.min(Math.round(count), 4)) : 2
  return 'dil-gallery-' + step
}

/** Radius token -> css value, for the rare inline geometry that needs one. */
export const radiusValue = (name, fallback = 'sm') => RADIUS[has(RADIUS, name) ? name : fallback]

/**
 * Every class name the token helpers can produce.
 *
 * The contract test compares this list with theme.css: a token added to the
 * catalog and mapped here is a class theme.css must define before it ships.
 */
export const TOKEN_CLASSES = Object.freeze([
  ...Object.keys(SPACE).map((key) => 'dil-pad-' + key),
  ...Object.keys(SPACE).map((key) => 'dil-gap-' + key),
  ...Object.keys(SPACE).map((key) => 'dil-my-' + key),
  ...Object.keys(SPACE).map((key) => 'dil-margin-' + key),
  ...Object.keys(FINE).map((key) => 'dil-pad-px' + key.slice(0, -2)),
  ...Object.keys(FINE).map((key) => 'dil-gap-px' + key.slice(0, -2)),
  ...Object.keys(FINE).map((key) => 'dil-my-px' + key.slice(0, -2)),
  ...Object.keys(FINE).map((key) => 'dil-margin-px' + key.slice(0, -2)),
  ...Object.keys(RADIUS).map((key) => 'dil-radius-' + key),
  ...Object.keys(SIZE).map((key) => 'dil-size-' + key),
  ...Object.keys(FINE_TYPE).map((key) => 'dil-size-' + key),
  ...Object.keys(WEIGHT).map((key) => 'dil-weight-' + key),
  ...TONES.map((name) => 'dil-tone-' + name),
  ...TONES.map((name) => 'dil-fill-' + name),
  ...TONES.map((name) => 'dil-edge-' + name),
  ...TONES.map((name) => 'dil-stroke-' + name),
  ...TONES.map((name) => 'dil-area-' + name),
  ...TONES.map((name) => 'dil-badge-tone-' + name),
  ...SURFACES.map((name) => 'dil-surface-' + name),
  ...ALIGNS.map((name) => 'dil-align-' + name),
  ...JUSTIFIES.map((name) => 'dil-justify-' + name),
  ...WIDTHS.filter((name) => name !== 'auto').map((name) => 'dil-width-' + name),
  ...TEXT_ALIGNS.map((name) => 'dil-ta-' + name),
  ...[1, 2, 3, 4, 5, 6].map((count) => 'dil-grid-' + count),
  ...[1, 2, 3].map((count) => 'dil-kv-cols-' + count),
  ...[1, 2, 3, 4].map((count) => 'dil-gallery-' + count),
  'dil-avatar-sm',
  'dil-avatar-md',
  'dil-avatar-lg',
])
