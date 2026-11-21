/**
 * DIL — the token tables.
 *
 * A host turns these names into real values; this module only names them, so a
 * consumer can validate a token without importing the component table.
 *
 * @module dil-core/catalog/tokens
 */

/** Spacing steps, in 4px units. `padding={3}` is 12px. */
export const SPACE = Object.freeze({ 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48, 8: 64 })

/** Corner radius tokens. Values are the host's to decide; these are the defaults. */
export const RADIUS = Object.freeze({
  none: '0px', sm: '8px', md: '12px', lg: '16px', xl: '20px', panel: '28px', full: '999px',
})

/** Type scale. */
export const SIZE = Object.freeze({
  xs: '11px', sm: '12px', md: '14px', lg: '16px', xl: '20px', '2xl': '26px', '3xl': '34px',
})

/** Font weight scale. */
export const WEIGHT = Object.freeze({ regular: 400, medium: 500, semibold: 600, bold: 700 })

/** Semantic colour roles. A host maps each to a real colour. */
export const TONE = Object.freeze(['neutral', 'muted', 'brand', 'success', 'warn', 'error', 'info'])

/** Main-axis distribution. */
export const JUSTIFY = Object.freeze(['start', 'center', 'end', 'between', 'around'])

/** Cross-axis alignment. */
export const ALIGN = Object.freeze(['start', 'center', 'end', 'stretch', 'baseline'])

/** Surfaces, from the page base to the overlay layer. */
export const BACKGROUND = Object.freeze(['none', 'base', 'layer-1', 'layer-2', 'layer-3', 'overlay'])
