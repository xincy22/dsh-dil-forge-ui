/**
 * DIL — statement rewriting.
 *
 * A `{@body …}` line is model-written JavaScript that runs before the render.
 * This module decides what survives: an unsupported scope is dropped with a
 * diagnostic, a state declaration gets a stable key so a stream does not reset
 * it, and a derived binding is wrapped so one throwing expression costs one
 * value instead of the whole card.
 *
 * The statement text itself is never executed here.
 *
 * @module dil-core/emit/statements
 */

import { readBalanced, isBalanced, splitTopLevel } from '../scan.js'
import { isLiteralExpression } from '../parse/literal.js'

/* ------------------------------------------------------------------ *
 * Statement rewriting
 * ------------------------------------------------------------------ */

function safeParenStmt(code) {
  return code.includes('//') ? `(${code}\n)` : `(${code})`
}

/** Give each `DIL.useState` / `DIL.useReducer` call a stable key. */
export function withStateKey(statement) {
  const match = /^\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*|\[[^\]]*\]|\{[\s\S]*?\})\s*=\s*(DIL\.use(State|Reducer))\s*\(/.exec(statement)
  if (match === null) return statement
  const declaration = match[1]
  const hookKind = match[3]
  let key = null
  if (declaration.startsWith('[')) {
    const first = declaration.slice(1, -1).split(',')[0].trim()
    if (/^[A-Za-z_$][\w$]*$/.test(first)) key = first
  } else if (!declaration.startsWith('{')) {
    key = declaration
  }
  if (key === null) return statement

  const openIndex = match.index + match[0].length - 1
  const call = readBalanced(statement, openIndex, '(', ')')
  if (call === null) return statement
  const args = splitTopLevel(call.text).filter((a) => a.trim() !== '')
  if (hookKind === 'State') {
    if (args.length > 1) return statement
    const insertion = args.length === 0
      ? `undefined, { key: ${JSON.stringify(key)} }`
      : `, { key: ${JSON.stringify(key)} }`
    return `${statement.slice(0, call.end - 1)}${insertion}${statement.slice(call.end - 1)}`
  }
  // DIL.useReducer(reducer, initial) takes 2 arguments before optional `{ key }`.
  if (args.length !== 2) return statement
  return `${statement.slice(0, call.end - 1)}, { key: ${JSON.stringify(key)} }${statement.slice(call.end - 1)}`
}

/**
 * Wrap a derived binding so an expression that throws removes one value instead
 * of aborting the whole render.
 */
export function withSafeInitializer(statement, diagnostics) {
  if (/\bDIL\.use[A-Z]/.test(statement)) return statement
  if (/^\s*(const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/.test(statement) === false) {
    if (/^\s*(const|let|var|async\s+function|function|class|for|while|do\b|if|switch|try|throw\b|\/\/|\/\*)/.test(statement)) return statement
    if (/^\s*return\b/.test(statement)) {
      diagnostics.push({ code: 'dropped_return', text: statement.slice(0, 40) })
      return null
    }
    if (!isBalanced(statement)) return statement
    const stripped = stripTrailingSemicolon(statement)
    if (splitTopLevel(stripped, ';').length > 1) return statement
    return `__dilSafe(() => ${safeParenStmt(stripped)}, undefined);`
  }
  const match = /^\s*(const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([\s\S]*?);?\s*$/.exec(statement)
  if (match === null) return statement
  const initializer = match[3]
  if (isLiteralExpression(initializer)) return statement
  // Multi-declarator (`const a = 1, b = 2`) or multi-statement (`const a = 1; const b = 2`)
  // cannot be safely wrapped as a single expression initializer.
  if (splitTopLevel(initializer, ';').length > 1 || splitTopLevel(initializer, ',').length > 1) return statement
  return `${match[1]} ${match[2]} = __dilSafe(() => ${safeParenStmt(initializer)}, undefined);`
}

export function stripTrailingSemicolon(text) {
  return text.trim().replace(/;\s*$/, '')
}

/**
 * Turn parsed statements into the body of the generated function.
 *
 * Shared by a document and a composite: the two differ in what they wrap the
 * body in, never in which statements survive.
 *
 * @param {string[]} statements - raw statement text from the parse layer.
 * @param {Array} diagnostics - collected in place.
 * @returns {string[]} one terminated statement per entry.
 */
export function lowerStatements(statements, diagnostics) {
  const body = []
  for (const raw of statements) {
    let statement = raw.trim()
    if (statement === '') continue
    const scope = /^@([A-Za-z_$][\w$]*)\s*/.exec(statement)
    if (scope !== null) {
      if (scope[1] !== 'body') {
        diagnostics.push({ code: 'unsupported_scope', text: statement.slice(0, 32) })
        continue
      }
      statement = statement.slice(scope[0].length)
    }
    if (statement === '') continue
    const safe = withSafeInitializer(withStateKey(statement), diagnostics)
    if (safe === null) continue
    body.push(/;\s*$/.test(safe) ? safe : `${safe};`)
  }
  return body
}
