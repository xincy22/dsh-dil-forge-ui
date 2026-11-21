/**
 * DIL — the small vocabularies the drawing code defaults.
 *
 * Each of these maps a prop the catalog lets a model write to the narrow set of
 * values the CSS classes actually carry. A missing or unexpected value degrades
 * to the neutral case rather than to an empty attribute, so a card with a typo
 * still draws.
 *
 * @module dil-plugin/render/misc-helpers
 */

/** A button's variant, restricted to the ones the catalog validates. */
export function buttonVariant(variant) {
  return variant === 'primary' || variant === 'danger' || variant === 'ghost' || variant === 'outline'
    ? variant
    : 'secondary'
}

export function statTrend(trend) {
  return trend === 'down' ? 'down' : trend === 'flat' ? 'flat' : 'up'
}

/** A sparkline tone as one of the tone classes theme.css paints. */
export function sparkTone(tone) {
  return tone === 'neutral' || tone === 'muted' || tone === 'brand' || tone === 'success'
    || tone === 'warn' || tone === 'error' || tone === 'info' ? tone : 'brand'
}
