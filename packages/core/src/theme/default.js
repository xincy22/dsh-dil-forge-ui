/**
 * The one shipped theme: a single-source neumorphic material.
 *
 * Design rules behind every value here (reference: zhuanlan.zhihu.com/p/166325419):
 *   1. one light source at the top-left: every sculpted pair puts the dark
 *      offset first and the white highlight second; no opposing directions;
 *   2. low contrast between component and page, with a fine diagonal sheen on
 *      large surfaces so the low-contrast material does not blur into the page;
 *   3. sculpting is reserved for carrying surfaces. Badges, marks, knobs,
 *      step numbers, icons and progress parts read flat: a wash, a same-hue ink
 *      and a 1px ring. No small component consumes --dil-elevation-*;
 *   4. the selected state is the concave one; a button's default is flat and
 *      its inset is press feedback only.
 *
 * tokens.light keeps the --dsw-* host aliases as outer fallbacks. tokens.dark
 * deliberately does not: a DSH-published light alias must not overwrite the
 * tuned dark board. Both token sets have exactly the same keys.
 */

export const version = 1

/** Light material: neutral #E5E5E5 board, reference drop 8/20 and inner 5/12, 80% white highlight. */
const light = {
  '--dil-surface-page': 'var(--dsw-alias-bg-base, #E5E5E5)',
  '--dil-surface-default': 'var(--dsw-alias-bg-layer-1, var(--dsw-alias-card-fill, #E5E5E5))',
  '--dil-surface-sunken': '#E5E5E5',
  '--dil-surface-raised': '#E5E5E5',
  '--dil-surface-overlay': '#E5E5E5',
  '--dil-panel-radius': '20px',
  '--dil-radius-lg': '20px',
  '--dil-radius-xl': '22px',
  '--dil-radius-md': '14px',
  '--dil-tile-radius': '16px',
  '--dil-border-subtle': 'var(--dsw-alias-border-l2, rgb(140 154 178 / 45%))',
  '--dil-border-strong': 'var(--dsw-alias-border-l3, rgb(140 154 178 / 70%))',
  '--dil-text-primary': 'var(--dsw-alias-label-primary, #1f2430)',
  '--dil-text-secondary': 'var(--dsw-alias-label-secondary, #4a5060)',
  '--dil-text-faint': 'var(--dsw-alias-label-tertiary, #6b7280)',
  '--dil-text-on-status': '#ffffff',
  /* Sculpted pairs: dark down-right first, white up-left second. */
  '--dil-elevation-card': '8px 8px 20px rgb(120 120 120 / 25%), -8px -8px 20px rgb(255 255 255 / 80%)',
  '--dil-elevation-sunken': 'inset 5px 5px 12px rgb(120 120 120 / 30%), inset -5px -5px 12px rgb(255 255 255 / 80%)',
  '--dil-elevation-raised': '5px 5px 12px rgb(120 120 120 / 25%), -5px -5px 12px rgb(255 255 255 / 80%)',
  '--dil-elevation-overlay': '10px 10px 24px rgb(120 120 120 / 30%), -10px -10px 24px rgb(255 255 255 / 80%)',
  /* Flat rings for nested surfaces and small controls. */
  '--dil-ring': 'inset 0 0 0 1px rgb(160 160 160 / 35%)',
  '--dil-knob-shadow': '0 1px 2px rgb(31 36 48 / 18%)',
  '--dil-segmented-thumb-shadow': '0 1px 2px rgb(31 36 48 / 14%)',
  '--dil-edge-sheen': 'rgb(255 255 255 / 55%)',
  '--dil-focus-ring': 'var(--dsw-focus-ring-color, #1f2430)',
  /* Five semantic washes: low-saturation same-hue, not the old uniform grey. */
  '--dil-badge-success-ink': '#245b45',
  '--dil-badge-warning-ink': '#7a4a08',
  '--dil-badge-danger-ink': '#8b3029',
  '--dil-badge-info-ink': '#1c5468',
  '--dil-badge-brand-ink': '#2857a8',
  '--dil-badge-success-wash': '#e2f0e8',
  '--dil-badge-warning-wash': '#f9efd8',
  '--dil-badge-danger-wash': '#f8e6e3',
  '--dil-badge-info-wash': '#e4eff4',
  '--dil-badge-brand-wash': '#e6ecf9',
  /* The 16px diagnostic mark: low-saturation danger wash, same-hue ink, 1px ring. */
  '--dil-diag-bg': '#f8e6e3',
  '--dil-diag-ink': '#8b3029',
  '--dil-diag-shadow': 'inset 0 0 0 1px rgb(139 48 41 / 26%)',
  '--dil-diag-radius': '999px',
  '--dil-diag-mark-size': '10px',
  '--dil-diag-blur': 'none',
  /* The diagnostic panel is a large surface, so it keeps the sculpted pair. */
  '--dil-diag-panel-bg': '#E5E5E5',
  '--dil-diag-panel-ink': '#1f2430',
  '--dil-diag-panel-shadow': 'var(--dil-elevation-overlay)',
  '--dil-diag-panel-radius': '18px',
  '--dil-diag-title-ink': '#4a5060',
  '--dil-diag-note-ink': '#4a5060',
  '--dil-diag-rule': 'rgb(140 154 178 / 45%)',
  '--dil-segmented-track': 'var(--dil-surface-sunken)',
  '--dil-callout-wash': 'transparent',
}

/** Dark board derived from the same material logic, with no host alias. */
const dark = {
  '--dil-surface-page': '#252a34',
  '--dil-surface-default': '#2b3242',
  '--dil-surface-sunken': '#252a34',
  '--dil-surface-raised': '#2b3242',
  '--dil-surface-overlay': '#2b3242',
  '--dil-panel-radius': '20px',
  '--dil-radius-lg': '20px',
  '--dil-radius-xl': '22px',
  '--dil-radius-md': '14px',
  '--dil-tile-radius': '16px',
  '--dil-border-subtle': 'rgb(140 156 184 / 40%)',
  '--dil-border-strong': 'rgb(140 156 184 / 68%)',
  '--dil-text-primary': '#e7ebf2',
  '--dil-text-secondary': 'rgb(231 235 242 / 68%)',
  '--dil-text-faint': 'rgb(231 235 242 / 48%)',
  '--dil-text-on-status': '#14161b',
  '--dil-elevation-card': '8px 8px 20px rgb(0 0 0 / 50%), -8px -8px 20px rgb(255 255 255 / 12%)',
  '--dil-elevation-sunken': 'inset 5px 5px 12px rgb(0 0 0 / 55%), inset -5px -5px 12px rgb(255 255 255 / 12%)',
  '--dil-elevation-raised': '5px 5px 12px rgb(0 0 0 / 45%), -5px -5px 12px rgb(255 255 255 / 12%)',
  '--dil-elevation-overlay': '10px 10px 24px rgb(0 0 0 / 55%), -10px -10px 24px rgb(255 255 255 / 12%)',
  '--dil-ring': 'inset 0 0 0 1px rgb(140 156 184 / 40%)',
  '--dil-knob-shadow': '0 1px 2px rgb(0 0 0 / 45%)',
  '--dil-segmented-thumb-shadow': '0 1px 2px rgb(0 0 0 / 40%)',
  '--dil-edge-sheen': 'rgb(255 255 255 / 6%)',
  '--dil-focus-ring': '#e7ebf2',
  '--dil-badge-success-ink': '#8fd3b2',
  '--dil-badge-warning-ink': '#e6c27c',
  '--dil-badge-danger-ink': '#f0a39b',
  '--dil-badge-info-ink': '#8fcbdd',
  '--dil-badge-brand-ink': '#9fbaff',
  '--dil-badge-success-wash': 'rgb(80 180 130 / 16%)',
  '--dil-badge-warning-wash': 'rgb(220 170 80 / 16%)',
  '--dil-badge-danger-wash': 'rgb(230 110 100 / 18%)',
  '--dil-badge-info-wash': 'rgb(110 190 210 / 16%)',
  '--dil-badge-brand-wash': 'rgb(126 168 255 / 16%)',
  '--dil-diag-bg': 'rgb(159 58 51 / 26%)',
  '--dil-diag-ink': '#f0a39b',
  '--dil-diag-shadow': 'inset 0 0 0 1px rgb(240 163 155 / 22%)',
  '--dil-diag-radius': '999px',
  '--dil-diag-mark-size': '10px',
  '--dil-diag-blur': 'none',
  '--dil-diag-panel-bg': '#2b3242',
  '--dil-diag-panel-ink': '#e7ebf2',
  '--dil-diag-panel-shadow': 'var(--dil-elevation-overlay)',
  '--dil-diag-panel-radius': '18px',
  '--dil-diag-title-ink': 'rgb(231 235 242 / 68%)',
  '--dil-diag-note-ink': 'rgb(231 235 242 / 68%)',
  '--dil-diag-rule': 'rgb(140 156 184 / 40%)',
  '--dil-segmented-track': 'var(--dil-surface-sunken)',
  '--dil-callout-wash': 'transparent',
}

/**
 * Motion and finishing rules, migrated from styles/lively.css so that removing
 * the four style sheets does not remove the animation. The static state is one
 * light/shadow pair; interaction only changes transform, opacity or one shadow.
 * prefers-reduced-motion removes all of it.
 */
export const rules = `
/* A diagonal sheen follows the same top-left source; it is a gradient on the
 * large surfaces only, not an extra box-shadow, so the pair stays a pair. */
.dil-el .dil-card,
.dil-el .dil-callout,
.dil-el .dil-node,
.dil-el .dil-diag-panel {
  background-image: linear-gradient(145deg, var(--dil-edge-sheen), transparent 46%);
}

/* Nested large components do not cast a second sculpted shadow. */
.dil-el .dil-card .dil-card,
.dil-el .dil-node .dil-card,
.dil-el .dil-surface-layer-2 .dil-card {
  background-image: none;
  box-shadow: var(--dil-ring);
}

/* Entry, hover lift and state transitions (from lively.css). */
@keyframes dil-enter {
  from { opacity: 0; transform: translateY(6px) scale(0.995); }
  to { opacity: 1; transform: none; }
}

.dil-el .dil-card {
  animation: dil-enter 340ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.dil-el .dil-card .dil-card { animation-delay: 60ms; }

.dil-el .dil-card,
.dil-el .dil-callout,
.dil-el .dil-node,
.dil-el .dil-stat {
  transition: transform 180ms ease-out, opacity 180ms ease-out, box-shadow 180ms ease-out;
}

.dil-el .dil-card:hover,
.dil-el .dil-node:hover {
  transform: translateY(-2px);
  box-shadow: var(--dil-elevation-overlay);
}

.dil-el .dil-card:focus-visible,
.dil-el .dil-button:focus-visible {
  outline: 2px solid var(--dil-focus-ring);
  outline-offset: 2px;
}

/* Buttons are small controls: no sculpted pair at rest, on hover or on press.
 * Lift is transform only; the pressed state is a flat 1px inset ring, so the
 * feedback still reads as concave without borrowing a large-surface material. */
.dil-el .dil-button {
  transition: transform 160ms ease, background-color 160ms ease, box-shadow 160ms ease;
}
.dil-el .dil-button:not(:disabled):hover {
  transform: translateY(-1px);
}
.dil-el .dil-button:not(:disabled):active {
  transform: translateY(0);
  box-shadow: inset 0 0 0 1px var(--dil-border-strong);
}

@media (prefers-reduced-motion: reduce) {
  .dil-el .dil-card,
  .dil-el .dil-card .dil-card { animation: none; }
  .dil-el .dil-card,
  .dil-el .dil-callout,
  .dil-el .dil-node,
  .dil-el .dil-stat,
  .dil-el .dil-button { transition: none; }
  .dil-el .dil-card:hover,
  .dil-el .dil-node:hover,
  .dil-el .dil-button:not(:disabled):hover { transform: none; }
}
`

export const theme = Object.freeze({
  name: 'neumorphic',
  tokens: Object.freeze({ light: Object.freeze(light), dark: Object.freeze(dark) }),
  rules,
})
