/**
 * DIL — lexical scanning helpers.
 *
 * Every function here is pure and dependency-free, because the same code runs
 * on three surfaces: the Node CLI, the browser fence layer, and the sandboxed
 * Worker. No Node builtins, no DOM, no dynamic evaluation.
 *
 * The scanner does not understand DIL. It understands exactly as much JavaScript
 * as it needs to: where a string ends, where a bracket closes, where a comment
 * starts. That is what lets the compiler carry `{@body}` statements and
 * `{expressions}` through to the runtime as source text.
 *
 * @module dil-core/scan
 */

/**
 * Read a balanced open/close pair starting at `start`, respecting strings,
 * template literals, comments, and nesting.
 *
 * @param {string} src - source text.
 * @param {number} start - index of the opening character.
 * @param {string} open - opening character.
 * @param {string} close - closing character.
 * @param {{comments?: boolean}} [options] - `comments: false` disables `//` and
 *   `/*` handling, which prose needs because a URL contains `//`.
 * @returns {{ text: string, end: number } | null} inner text and the index just
 *   past the closing character, or null when the input ends first (a partial
 *   response).
 */
export function readBalanced(src, start, open, close, options) {
  if (src[start] !== open) return null
  const comments = options === undefined || options.comments !== false
  const strings = options === undefined || options.strings !== false
  let depth = 0
  let i = start
  while (i < src.length) {
    const ch = src[i]
    if (strings && (ch === '"' || ch === "'" || ch === '`')) {
      const end = skipString(src, i)
      if (end === -1) return null
      i = end
      continue
    }
    if (comments && ch === '/' && src[i + 1] === '/') {
      const nl = src.indexOf('\n', i)
      i = nl === -1 ? src.length : nl
      continue
    }
    if (comments && ch === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2)
      if (end === -1) return null
      i = end + 2
      continue
    }
    if (strings && comments && ch === '/' && src[i + 1] !== '/' && src[i + 1] !== '*' && mayStartRegex(src, i)) {
      const end = skipRegex(src, i)
      if (end !== -1) { i = end; continue }
    }
    if (ch === open) depth += 1
    else if (ch === close) {
      depth -= 1
      if (depth === 0) return { text: src.slice(start + 1, i), end: i + 1 }
    }
    i += 1
  }
  return null
}

function mayStartRegex(src, index) {
  let j = index - 1
  while (j >= 0 && /\s/.test(src[j])) j -= 1
  if (j < 0) return true
  const prev = src[j]
  if ('([{:;,=!?&|+-*%^~<>'.includes(prev)) return true
  const before = src.slice(Math.max(0, j - 10), j + 1)
  return /\b(?:return|typeof|void|delete|in|of|case|throw|yield|await)$/.test(before)
}

function skipRegex(src, start) {
  let i = start + 1
  let inClass = false
  while (i < src.length) {
    const ch = src[i]
    if (ch === '\\') { i += 2; continue }
    if (ch === '\n' || ch === '\r') return -1
    if (ch === '[') { inClass = true; i += 1; continue }
    if (ch === ']' && inClass) { inClass = false; i += 1; continue }
    if (ch === '/' && !inClass) {
      i += 1
      while (i < src.length && /[a-z]/i.test(src[i])) i += 1
      return i
    }
    i += 1
  }
  return -1
}

/**
 * Index just past a string literal starting at `start`, or -1 when it is
 * unterminated (which during a stream is normal, not an error).
 */
export function skipString(src, start) {
  const quote = src[start]
  let i = start + 1
  while (i < src.length) {
    const ch = src[i]
    if (ch === '\\') { i += 2; continue }
    if (quote === '`' && ch === '$' && src[i + 1] === '{') {
      const inner = readBalanced(src, i + 1, '{', '}')
      if (inner === null) return -1
      i = inner.end
      continue
    }
    if (ch === quote) return i + 1
    if (ch === '\n' && quote !== '`') return -1
    i += 1
  }
  return -1
}

/** Whether every bracket in `text` balances, outside strings and comments. */
export function isBalanced(text) {
  const pairs = { '(': ')', '[': ']', '{': '}' }
  const stack = []
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '"' || ch === "'" || ch === '`') {
      const end = skipString(text, i)
      if (end === -1) return false
      i = end
      continue
    }
    if (ch === '/' && text[i + 1] === '/') {
      const nl = text.indexOf('\n', i)
      i = nl === -1 ? text.length : nl
      continue
    }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2)
      if (end === -1) return false
      i = end + 2
      continue
    }
    if (pairs[ch] !== undefined) stack.push(pairs[ch])
    else if (ch === ')' || ch === ']' || ch === '}') {
      if (stack.pop() !== ch) return false
    }
    i += 1
  }
  return stack.length === 0
}

/** Split on top-level separators, ignoring those inside brackets and strings. */
export function splitTopLevel(text, separator = ',') {
  const parts = []
  let depth = 0
  let current = ''
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '"' || ch === "'" || ch === '`') {
      const end = skipString(text, i)
      if (end === -1) { current += text.slice(i); break }
      current += text.slice(i, end)
      i = end
      continue
    }
    if ('([{'.includes(ch)) depth += 1
    else if (')]}'.includes(ch)) depth -= 1
    if (ch === separator && depth === 0) { parts.push(current); current = ''; i += 1; continue }
    current += ch
    i += 1
  }
  if (current.trim() !== '' || parts.length > 0) parts.push(current)
  return parts
}

/**
 * Characters a backslash may escape in prose.
 *
 * Borrowed from CommonMark's escapable set, and deliberately narrow. Native
 * DIL carries LaTeX inline (\`\\(x\\)\`), where a backslash precedes any letter:
 * \`\\frac\`, \`\\lambda\`, \`\\cdot\`. Escaping every following character, the
 * way a plain-markdown parser would, silently eats those commands — \`\\f\`
 * becomes a form feed and \`\\frac{a}{b}\` is destroyed before any renderer sees
 * it. Only the punctuation below is treated as an escape; everything else
 * keeps its backslash as a literal byte.
 */
export const ESCAPABLE = new Set([
  '\\', '`', '*', '_', '{', '}', '[', ']', '(', ')', '#', '+', '-', '.', '!', '|',
  '~', '^', '$', '<', '>', '"', "'", ':', '/', '=',
])

/** Whether `\\` plus the next character is a prose escape rather than literal text. */
export function isEscape(src, i) {
  return src[i] === '\\' && i + 1 < src.length && ESCAPABLE.has(src[i + 1])
}
