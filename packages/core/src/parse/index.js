/**
 * DIL — the parse entry.
 *
 * `parseDocument` is the whole public surface of this layer: source string in,
 * `{ children, statements, diagnostics }` out. A half-written document is a
 * valid input, and every input produces a result rather than a throw.
 *
 * The deeper names are exported because they are pure functions of their own
 * (a literal, a tag head, a run of prose, a block list) and a caller may want
 * exactly one of them; a consumer that wants a document calls `parseDocument`.
 *
 * @module dil-core/parse
 */

export { scanDocument } from './blocks.js'
export { parseDocument } from './document.js'
export { parseInline } from './inline.js'
export { parseMarkup, readMath } from './tags.js'
export { parseLiteral, isLiteralExpression } from './literal.js'
export { element, textNode, exprNode, mathNode } from './nodes.js'
