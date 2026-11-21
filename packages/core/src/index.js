/**
 * DIL — the public entry of the core package.
 *
 * Re-exports only. Every symbol below is owned by its module; this file exists
 * so a consumer names one path instead of five, and so the package `exports`
 * map has a `.` target.
 *
 * The shape is the pre-split one, kept name for name: the compiler surface comes
 * from `emit/`, the AST surface from `parse/`, the catalog from `catalog/`.
 * `lowerDocument` is the old name of `parse/`'s `parseDocument` and stays
 * exported so a caller that used it keeps working.
 *
 * The runtime is deliberately absent: it ships from `./runtime.js`, which the
 * compiler must never need. Re-exporting it here would make every compile-only
 * surface (the CLI, the fence layer) load the runtime module as a side effect.
 *
 * @module dil-core
 */

export {
  compileDil, compileSummary, fallbackMarkdown, compileComposite, constantsSource,
} from './emit/index.js'
export {
  parseDocument, parseInline, parseMarkup, parseLiteral, isLiteralExpression, scanDocument,
} from './parse/index.js'
/* The name the compiler used before the split; one binding, not a second copy. */
export { parseDocument as lowerDocument } from './parse/index.js'
export { readBalanced, splitTopLevel, isBalanced } from './scan.js'
export { COMPONENTS, componentNames, validateProps, catalogText, scaleTable } from './catalog/index.js'
export { COMPOSITE_SOURCES, buildComposites } from './composite.js'
