/**
 * DIL — the component catalog.
 *
 * One source of truth for three consumers:
 *
 *   * the compiler validates every literal property against it and drops what
 *     does not fit, recording a diagnostic;
 *   * the host renders with it;
 *   * the prompt generator prints it for the model.
 *
 * Runtime-neutral: no DOM, no Node builtins. A host turns the token names into
 * real values; this module only names them.
 *
 * This entry re-exports only. `entries.js` owns the table, `contracts.js` the
 * descriptor vocabulary, `tokens.js` the scales, `prompt.js` the prompt text.
 *
 * @module dil-core/catalog
 */

export { SPACE, FINE_SPACE, FINE_SIZE, RADIUS, SIZE, WEIGHT, TONE, JUSTIFY, ALIGN, BACKGROUND } from './tokens.js'
export { scaleTable, scaleNames, literalFits, describeExpected, describeLiteral } from './contracts.js'
export { COMPONENTS, validateProps, componentPropNames, isComponent, componentNames } from './entries.js'
export { catalogText } from './prompt.js'
