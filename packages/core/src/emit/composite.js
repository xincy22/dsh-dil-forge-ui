/**
 * DIL — composite components.
 *
 * A composite is written in DIL and shipped prebuilt, the way native ChatGPT's
 * image and product components are. Its body compiles into a function
 * expression here; a host instantiates it inside its own sandbox.
 *
 * The body works on `props` and must stay pure: every instance of a composite
 * shares one hook slot, so state belongs to the card that renders it.
 *
 * @module dil-core/emit/composite
 */

import { parseDocument } from '../parse/document.js'
import { Constants } from './constants.js'
import { emitNode } from './codegen.js'
import { lowerStatements } from './statements.js'
import { dedupeDiagnostics } from './diagnostics.js'

/* ------------------------------------------------------------------ *
 * Composite components
 * ------------------------------------------------------------------ */

/**
 * Compile a composite component body into a function expression.
 *
 * Composites are written in DIL and shipped prebuilt, the same relationship
 * native ChatGPT's image and product components have to its catalog. Their body
 * works on `props`, may build dynamic lists with `DIL.h(...)`, and must be
 * pure: a composite that needs state shares one slot across every instance, so
 * state belongs in the card body.
 */
export function compileComposite(source, propNames = []) {
  const diagnostics = []
  const { children, statements } = parseDocument(String(source ?? ''), diagnostics)
  const constants = new Constants(true)
  const state = { diagnostics, nodeCount: 0, expressionCount: 0, mathCount: 0 }

  const body = lowerStatements(statements, diagnostics)

  const rendered = children.map((child) => emitNode(child, constants, state))
  const names = [...new Set(propNames)].filter((name) => {
    return /^(?:[A-Za-z_\$][\w\$]*)$/.test(name)
  })

  const lines = []
  lines.push('function (props) {')
  lines.push('  function __dilSafe(evaluate, failureValue) { try { return evaluate(); } catch { return failureValue; } }')
  if (names.length > 0) lines.push(`  const { ${names.join(', ')} } = props || {};`)
  for (const statement of body) lines.push(`  ${statement}`)
  lines.push(`  return __dil.jsx(__dil.Fragment, null${rendered.length > 0 ? `,\n    ${rendered.join(',\n    ')}` : ''});`)
  lines.push('}')
  return { code: lines.join('\n'), constants: {}, diagnostics: dedupeDiagnostics([...state.diagnostics, ...diagnostics]) }
}
