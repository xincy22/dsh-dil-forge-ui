/**
 * The one shipped theme: a clean, high-clarity editorial surface system
 * aligned with ChatGPT's light (#ffffff / #f4f5f6 / #e2e5e9) and dark
 * (#1b1b1d / #222224 / #2d2d30 / #424247) canvases.
 *
 * Colour architecture:
 *   1. Neutral canvases stay pure and glare-free — white cards with crisp 1px
 *      hairline borders in light mode, neutral graphite in dark mode;
 *   2. Graphical fills (--dil-accent-*) are separated from text inks
 *      (--dil-badge-*-ink): fills use bright, harmonious mid-tone chroma so
 *      charts, progress bars, bit-fields and SVG diagrams look vivid without
 *      turning muddy or gloomy, while text inks stay darker/brighter for clear
 *      reading contrast;
 *   3. Elevation stays crisp and restrained; small controls (buttons, knobs,
 *      segmented thumbs, pills, diagnostic marks) stay flat.
 *
 * tokens.light keeps the --dsw-* host aliases as outer fallbacks. tokens.dark
 * deliberately does not: a DSH-published light alias must not overwrite the
 * tuned dark palette. Both token sets have exactly the same keys.
 */

export const version = 1

/**
 * Light material: 100% aligned with ChatGPT (#ffffff page & cards, #f4f5f6
 * soft tracks, #e2e5e9 1px borders), with one clean neutral soft shadow
 * strictly on outermost cards.
 */
const light = {
  '--dil-surface-page': 'var(--dsw-alias-bg-base, #ffffff)',
  '--dil-surface-default': 'var(--dsw-alias-bg-layer-1, var(--dsw-alias-card-fill, #ffffff))',
  '--dil-surface-sunken': '#f4f5f6',
  '--dil-surface-raised': '#ffffff',
  '--dil-surface-overlay': '#ffffff',
  '--dil-panel-radius': '15px',
  '--dil-radius-lg': '14px',
  '--dil-radius-xl': '15px',
  '--dil-radius-md': '10px',
  '--dil-tile-radius': '12px',
  '--dil-border-subtle': 'var(--dsw-alias-border-l2, #e2e5e9)',
  '--dil-border-strong': 'var(--dsw-alias-border-l3, #cfd5dc)',
  '--dil-text-primary': 'var(--dsw-alias-label-primary, #222222)',
  '--dil-text-secondary': 'var(--dsw-alias-label-secondary, #5a6270)',
  '--dil-text-faint': 'var(--dsw-alias-label-tertiary, #6b7280)',
  '--dil-text-on-ink': '#ffffff',
  '--dil-text-on-status': '#ffffff',
  /* Outermost card ONLY: one clean neutral soft drop shadow. */
  '--dil-elevation-card': '0 2px 10px rgb(15 23 42 / 6%), 0 1px 2px rgb(15 23 42 / 4%)',
  '--dil-elevation-sunken': 'inset 0 0 0 1px #e2e5e9, 0 0 0 0 rgb(0 0 0 / 0%)',
  '--dil-elevation-raised': '0 1px 2px rgb(16 24 40 / 4%), 0 0 0 1px #e2e5e9',
  '--dil-elevation-overlay': '0 6px 20px rgb(16 24 40 / 10%), 0 0 0 1px #d8dde3',
  /* Flat rings for nested surfaces and small controls. */
  '--dil-ring': 'inset 0 0 0 1px #e2e5e9',
  '--dil-knob-shadow': '0 1px 2px rgb(16 24 40 / 16%)',
  '--dil-segmented-thumb-shadow': '0 1px 2px rgb(16 24 40 / 10%)',
  '--dil-edge-sheen': 'none',
  '--dil-focus-ring': 'var(--dsw-focus-ring-color, #6499d4)',
  /* Bright, harmonious mid-tone graphical fills (charts, bars, SVG, swatches). */
  '--dil-accent-brand': '#6499d4',
  '--dil-accent-success': '#76a947',
  '--dil-accent-warning': '#d8a24e',
  '--dil-accent-danger': '#d97777',
  '--dil-accent-info': '#58a3b8',
  '--dil-chart-1': '#6499d4',
  '--dil-chart-2': '#76a947',
  '--dil-chart-3': '#d8a24e',
  '--dil-chart-4': '#d97777',
  '--dil-chart-5': '#8e7cc3',
  '--dil-chart-6': '#58a3b8',
  /* Five semantic text inks & clean pastel washes. */
  '--dil-badge-success-ink': '#397545',
  '--dil-badge-warning-ink': '#9a681c',
  '--dil-badge-danger-ink': '#b04444',
  '--dil-badge-info-ink': '#2d7288',
  '--dil-badge-brand-ink': '#3870b2',
  '--dil-badge-success-wash': '#eef6e9',
  '--dil-badge-warning-wash': '#fcf4e3',
  '--dil-badge-danger-wash': '#fcedec',
  '--dil-badge-info-wash': '#eaf5f8',
  '--dil-badge-brand-wash': '#edf4fb',
  /* The 16px diagnostic mark: clean danger wash, same-hue ink, 1px ring. */
  '--dil-diag-bg': '#fcedec',
  '--dil-diag-ink': '#b04444',
  '--dil-diag-shadow': 'inset 0 0 0 1px rgb(176 68 68 / 26%)',
  '--dil-diag-radius': '999px',
  '--dil-diag-mark-size': '10px',
  '--dil-diag-blur': 'none',
  /* The diagnostic panel keeps the overlay elevation. */
  '--dil-diag-panel-bg': '#ffffff',
  '--dil-diag-panel-ink': '#222222',
  '--dil-diag-panel-shadow': 'var(--dil-elevation-overlay)',
  '--dil-diag-panel-radius': '12px',
  '--dil-diag-title-ink': '#5a6270',
  '--dil-diag-note-ink': '#5a6270',
  '--dil-diag-rule': '#e2e5e9',
  '--dil-segmented-track': 'var(--dil-surface-sunken)',
  '--dil-callout-wash': '#fafbfc',
}

/** Dark material: ChatGPT neutral graphite (#1b1b1d / #222224 / #2d2d30), with one clean neutral edge shadow on outermost cards. */
const dark = {
  '--dil-surface-page': '#1b1b1d',
  '--dil-surface-default': '#222224',
  '--dil-surface-sunken': '#1a1a1d',
  '--dil-surface-raised': '#28292d',
  '--dil-surface-overlay': '#303136',
  '--dil-panel-radius': '15px',
  '--dil-radius-lg': '14px',
  '--dil-radius-xl': '15px',
  '--dil-radius-md': '10px',
  '--dil-tile-radius': '12px',
  '--dil-border-subtle': '#424247',
  '--dil-border-strong': '#56565d',
  '--dil-text-primary': '#eeeeee',
  '--dil-text-secondary': '#b4b5ba',
  '--dil-text-faint': '#a6a7ab',
  '--dil-text-on-ink': '#14161b',
  '--dil-text-on-status': '#14161b',
  '--dil-elevation-card': '0 4px 14px rgb(0 0 0 / 34%), 0 1px 2px rgb(0 0 0 / 24%)',
  '--dil-elevation-sunken': 'inset 0 0 0 1px #424247, 0 0 0 0 rgb(0 0 0 / 0%)',
  '--dil-elevation-raised': '0 1px 2px rgb(0 0 0 / 22%), 0 0 0 1px #424247',
  '--dil-elevation-overlay': '0 8px 24px rgb(0 0 0 / 48%), 0 0 0 1px #525259',
  '--dil-ring': 'inset 0 0 0 1px #424247',
  '--dil-knob-shadow': '0 1px 2px rgb(0 0 0 / 40%)',
  '--dil-segmented-thumb-shadow': '0 1px 2px rgb(0 0 0 / 32%)',
  '--dil-edge-sheen': 'none',
  '--dil-focus-ring': '#74a8e2',
  /* Bright, crisp dark-mode fills matched to the same hue family. */
  '--dil-accent-brand': '#6fa4de',
  '--dil-accent-success': '#82b655',
  '--dil-accent-warning': '#e0ae5a',
  '--dil-accent-danger': '#e08282',
  '--dil-accent-info': '#6bb4c9',
  '--dil-chart-1': '#6fa4de',
  '--dil-chart-2': '#82b655',
  '--dil-chart-3': '#e0ae5a',
  '--dil-chart-4': '#e08282',
  '--dil-chart-5': '#a290d4',
  '--dil-chart-6': '#6bb4c9',
  /* High-legibility dark-mode text inks & translucent washes. */
  '--dil-badge-success-ink': '#9acc86',
  '--dil-badge-warning-ink': '#ebbf76',
  '--dil-badge-danger-ink': '#ef9797',
  '--dil-badge-info-ink': '#86cce0',
  '--dil-badge-brand-ink': '#8dbcf0',
  '--dil-badge-success-wash': 'rgb(130 182 85 / 16%)',
  '--dil-badge-warning-wash': 'rgb(224 174 90 / 16%)',
  '--dil-badge-danger-wash': 'rgb(224 130 130 / 18%)',
  '--dil-badge-info-wash': 'rgb(107 180 201 / 16%)',
  '--dil-badge-brand-wash': 'rgb(111 164 222 / 16%)',
  '--dil-diag-bg': 'rgb(224 130 130 / 20%)',
  '--dil-diag-ink': '#ef9797',
  '--dil-diag-shadow': 'inset 0 0 0 1px rgb(239 151 151 / 24%)',
  '--dil-diag-radius': '999px',
  '--dil-diag-mark-size': '10px',
  '--dil-diag-blur': 'none',
  '--dil-diag-panel-bg': '#28282b',
  '--dil-diag-panel-ink': '#eeeeee',
  '--dil-diag-panel-shadow': 'var(--dil-elevation-overlay)',
  '--dil-diag-panel-radius': '12px',
  '--dil-diag-title-ink': '#b4b5ba',
  '--dil-diag-note-ink': '#b4b5ba',
  '--dil-diag-rule': '#424247',
  '--dil-segmented-track': 'var(--dil-surface-sunken)',
  '--dil-callout-wash': '#262629',
}

/**
 * Motion and finishing rules. Interaction only changes transform, opacity or
 * border contrast; prefers-reduced-motion removes all of it.
 */
export const rules = `
/* Nested cards stay flat 1px hairlines without stacking neumorphic shadows. */
.dil-el .dil-card .dil-card,
.dil-el .dil-node .dil-card,
.dil-el .dil-surface-layer-2 .dil-card {
  background-image: none;
  box-shadow: none;
}

/* Interactive transitions: cards stay completely steady on mount and state
 * updates (no float-up / fade-in re-entry flash). Only deliberate hover/press
 * micro-feedback transitions. */
.dil-el .dil-node {
  transition: transform 160ms ease-out, box-shadow 160ms ease-out;
}

.dil-el .dil-node:hover {
  transform: translateY(-1px);
  box-shadow: var(--dil-elevation-overlay);
}

.dil-el .dil-card:focus-visible,
.dil-el .dil-button:focus-visible {
  outline: 2px solid var(--dil-focus-ring);
  outline-offset: 2px;
}

/* Buttons stay flat: subtle hover and 1px inset ring on press. */
.dil-el .dil-button {
  transition: transform 150ms ease, background-color 150ms ease, box-shadow 150ms ease;
}
.dil-el .dil-button:not(:disabled):hover {
  transform: translateY(-1px);
}
.dil-el .dil-button:not(:disabled):active {
  transform: translateY(0);
  box-shadow: inset 0 0 0 1px var(--dil-border-strong);
}

@media (prefers-reduced-motion: reduce) {
  .dil-el .dil-node,
  .dil-el .dil-button { transition: none; }
  .dil-el .dil-node:hover,
  .dil-el .dil-button:not(:disabled):hover { transform: none; }
}
`

export const theme = Object.freeze({
  name: 'neumorphic',
  tokens: Object.freeze({ light: Object.freeze(light), dark: Object.freeze(dark) }),
  rules,
})
