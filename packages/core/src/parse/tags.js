/**
 * DIL — JSX-like tag scanning.
 *
 * A `<tag …>` head, its literal and expression props, and the run of children
 * between tags. Never throws and never requires balanced input: a tag still
 * being typed is rolled back and every element still open at the cut is closed
 * automatically, which is what makes a half-written response renderable.
 *
 * The LaTeX run reader lives here too. Markup children and Markdown prose both
 * read formulas through this one function, so a formula is never cut
 * differently in the two paths.
 *
 * @module dil-core/parse/tags
 */

import { readBalanced, skipString } from '../scan.js'
import { parseLiteral, isLiteralExpression } from './literal.js'
import { element, textNode, exprNode, mathNode } from './nodes.js'

/* ------------------------------------------------------------------ *
 * Tag scanning (JSX-like)
 * ------------------------------------------------------------------ */

/** Which character ends a text run inside an element. */
export const TAG_STOP = new Set(['<', '{'])

/** Tags whose body is verbatim text (newlines, `<` and `{` stay literal). */
export const RAW_TEXT_TAGS = new Set(['codeblock'])

/**
 * Locate the closing tag for a raw-text element, e.g. `</codeblock>`.
 * @returns `{ start, end }` or `null` while the block is still open.
 */
export function findRawClose(source, from, tagName) {
  const prefix = '</' + tagName
  let cursor = from
  while (cursor < source.length) {
    const at = source.indexOf(prefix, cursor)
    if (at === -1) return null
    let after = at + prefix.length
    while (after < source.length && /[ \t\r\n]/.test(source[after])) after += 1
    if (source[after] === '>') return { start: at, end: after + 1 }
    cursor = at + prefix.length
  }
  return null
}

/**
 * Strip only the single wrapper newline immediately after `<codeblock>` and
 * the single indentation line immediately before `</codeblock>`, preserving
 * every internal newline and indentation level verbatim.
 */
function normalizeRawBlockText(text) {
  let out = String(text).replace(/\r\n?/g, '\n')
  out = out.replace(/^[ \t]*\n/, '')
  out = out.replace(/\n[ \t]*$/, '')
  return out
}

/**
 * JSX-like whitespace rules for text inside an element: a run that spans a line
 * break is trimmed at its edges and its inner whitespace collapses to one
 * space, and a run that is nothing but the indentation between two child
 * elements disappears entirely.
 */
export function normalizeMarkupText(text) {
  if (!text.includes('\n')) return text
  let out = text
  const hadLeading = /^[ \t]*\n/.test(out)
  if (hadLeading) out = out.replace(/^[ \t]*\n/, '')
  const hadTrailing = /\n[ \t]*$/.test(out)
  if (hadTrailing) out = out.replace(/\n[ \t]*$/, '')
  out = out.replace(/[ \t]*\n[ \t]*/g, ' ')
  if (hadLeading) out = out.replace(/^[ \t]+/, '')
  if (hadTrailing) out = out.replace(/[ \t]+$/, '')
  return out.trim() === '' ? '' : out
}

/**
 * Parse a run of JSX-like markup into nodes.
 *
 * Never throws and never requires balanced input: a tag still being typed is
 * rolled back to the last complete position and every element still open at the
 * cut is closed automatically. That is what makes a half-written response
 * renderable.
 */
export function parseMarkup(source, diagnostics, options) {
  const stopOnRootClose = options !== undefined && options.stopOnRootClose === true
  const root = { children: [] }
  const stack = [root]
  let i = 0
  let lastGood = 0
  const top = () => stack[stack.length - 1].children

  /**
   * Emit a text run, recognising LaTeX inside it.
   *
   * Markup text is not prose, but native DIL puts formulas in `<text>`,
   * `<title>` and `<caption>` as a matter of course. A run is therefore split
   * on `\\(…\\)` / `\\[…\\]` first, and only the residue becomes a text node,
   * so a formula's own braces are never mistaken for `{expressions}`.
   */
  const pushText = (raw) => {
    const text = normalizeMarkupText(raw)
    if (text === '') return
    const list = top()
    let rest = text
    while (rest !== '') {
      const at = findMathStart(rest)
      if (at === -1) { pushPlain(rest); rest = ''; continue }
      if (at > 0) pushPlain(rest.slice(0, at))
      const math = readMath(rest, at)
      if (math === DELIMITER || math === null) { pushPlain(rest.slice(at)); rest = ''; continue }
      list.push(mathNode(math.tex, math.display))
      rest = rest.slice(math.end)
    }
  }

  const pushPlain = (text) => {
    if (text === '') return
    const list = top()
    const previous = list[list.length - 1]
    if (previous !== undefined && previous.kind === 'text') previous.text += text
    else list.push(textNode(text))
  }

  while (i < source.length) {
    const ch = source[i]

    if (ch === '<') {
      if (source[i + 1] === '/') {
        const end = source.indexOf('>', i)
        if (end === -1) break
        const name = source.slice(i + 2, end).trim()
        let depth = stack.length - 1
        while (depth > 0 && stack[depth].tag !== name) depth -= 1
        if (depth === 0) diagnostics.push({ code: 'stray_close_tag', tag: name })
        else stack.length = depth
        i = end + 1
        lastGood = i
        if (stopOnRootClose && stack.length === 1 && root.children.length > 0) break
        continue
      }

      const tag = parseTag(source, i)
      if (tag === null) {
        // Only treat `<` as a streaming partial tag when it begins a tag head
        // reaching EOF; a literal `< 10ms` or `<5` in prose stays plain text.
        const nextCh = source[i + 1]
        if (nextCh !== undefined && !/[A-Za-z/]/.test(nextCh)) {
          pushPlain('<')
          i += 1
          lastGood = i
          continue
        }
        break
      }
      const { name, props, selfClosing, end } = tag
      const node = element(name, props, [])
      top().push(node)
      i = end
      lastGood = i
      if (!selfClosing && RAW_TEXT_TAGS.has(name)) {
        const close = findRawClose(source, i, name)
        const raw = close === null ? source.slice(i) : source.slice(i, close.start)
        const trimmed = raw.trim()
        const expr = !trimmed.includes('\n') && trimmed.startsWith('{') ? readBalanced(trimmed, 0, '{', '}') : null
        const looksLikeJsonObject = expr !== null && /^\s*["'][^"']*["']\s*:/.test(expr.text)
        if (expr !== null && expr.end === trimmed.length && !looksLikeJsonObject) {
          const inner = expr.text.trim()
          if (inner !== '') node.children.push(exprNode(inner))
        } else {
          const text = normalizeRawBlockText(raw)
          if (text !== '') node.children.push(textNode(text))
        }
        if (close === null) {
          stack.push(node)
          i = source.length
          lastGood = i
          break
        }
        i = close.end
        lastGood = i
        if (stopOnRootClose && stack.length === 1 && root.children.length > 0) break
        continue
      }
      if (!selfClosing) stack.push(node)
      else if (stopOnRootClose && stack.length === 1 && root.children.length > 0) break
      continue
    }

    if (ch === '{') {
      const inner = readBalanced(source, i, '{', '}')
      if (inner === null) break
      const content = inner.text.trim()
      if (content.startsWith('@')) diagnostics.push({ code: 'statement_in_markup', text: content.slice(0, 24) })
      else if (content !== '') top().push(exprNode(content))
      i = inner.end
      lastGood = i
      continue
    }

    let end = i
    while (end < source.length && !TAG_STOP.has(source[end])) {
      if (source[end] === '\\' && (source[end + 1] === '(' || source[end + 1] === '[')) break
      end += 1
    }
    if (end === i) {
      // A formula starts here: read it whole so its braces are not mistaken for
      // interpolations, which is exactly what native DIL's markup does.
      const math = readMath(source, i)
      if (math === DELIMITER) {
        diagnostics.push({ code: 'dropped_incomplete', construct: 'math' })
        break
      }
      if (math !== null) {
        top().push(mathNode(math.tex, math.display))
        i = math.end
        lastGood = i
        continue
      }
    }
    pushText(source.slice(i, end))
    i = end
    lastGood = i
  }

  for (let depth = stack.length - 1; depth > 0; depth -= 1) {
    diagnostics.push({ code: 'unclosed_tag', tag: stack[depth].tag, autoClosed: true })
    lastGood = source.length
  }
  if (!stopOnRootClose && lastGood < source.length) diagnostics.push({ code: 'dropped_incomplete', at: lastGood })
  return { children: root.children, consumed: lastGood }
}

/** Parse one `<tag …>` / `<tag … />` head starting at `start`. */
export function parseTag(source, start) {
  let i = start + 1
  const nameMatch = /^[A-Za-z][\w.-]*/.exec(source.slice(i))
  if (nameMatch === null) return null
  const name = nameMatch[0]
  i += name.length
  const props = []

  for (;;) {
    while (i < source.length && /\s/.test(source[i])) i += 1
    if (i >= source.length) return null
    if (source[i] === '>') return { name, props, selfClosing: false, end: i + 1 }
    if (source[i] === '/' && source[i + 1] === '>') return { name, props, selfClosing: true, end: i + 2 }
    if (source[i] === '{') {
      const inner = readBalanced(source, i, '{', '}')
      if (inner === null) return null
      const trimmed = inner.text.trim()
      if (trimmed.startsWith('...')) {
        const expr = trimmed.slice(3).trim()
        if (expr !== '') props.push({ name: '...', kind: 'spread', code: expr })
      }
      i = inner.end
      continue
    }

    const attrMatch = /^[A-Za-z_$][\w$:-]*/.exec(source.slice(i))
    if (attrMatch === null) return null
    const attrName = attrMatch[0]
    i += attrName.length
    while (i < source.length && /\s/.test(source[i])) i += 1

    if (source[i] === '=') {
      i += 1
      while (i < source.length && /\s/.test(source[i])) i += 1
      const next = source[i]
      if (next === '{') {
        const inner = readBalanced(source, i, '{', '}')
        if (inner === null) return null
        const code = inner.text.trim()
        props.push(
          isLiteralExpression(code)
            ? { name: attrName, kind: 'lit', value: evaluateLiteral(code), code }
            : { name: attrName, kind: 'expr', code },
        )
        i = inner.end
        continue
      }
      if (next === '"' || next === "'") {
        const end = skipString(source, i)
        if (end === -1) return null
        const raw = source.slice(i, end)
        props.push({ name: attrName, kind: 'lit', value: evaluateLiteral(raw), code: raw })
        i = end
        continue
      }
      const literalMatch = /^[^\s/>]+/.exec(source.slice(i))
      if (literalMatch === null) return null
      const raw = literalMatch[0]
      if (!isLiteralExpression(raw)) return null
      props.push({ name: attrName, kind: 'lit', value: evaluateLiteral(raw), code: raw })
      i += raw.length
      continue
    }

    props.push({ name: attrName, kind: 'lit', value: true, code: 'true' })
  }
}

/** Read a literal source fragment written by the model. Never executes it. */
function evaluateLiteral(code) {
  const parsed = parseLiteral(code)
  if (parsed.ok) return parsed.value
  const trimmed = String(code).trim()
  if (trimmed === 'undefined') return undefined
  return trimmed
}

/* ------------------------------------------------------------------ *
 * Inline Markdown, including LaTeX
 * ------------------------------------------------------------------ */

/**
 * Sentinel `readMath` returns for an opening delimiter that never closes.
 *
 * Distinct from null, which means "no formula starts here". The difference
 * matters during a stream: an unfinished formula and a plain backslash have
 * different causes, so they must not collapse into one silent outcome.
 */
export const DELIMITER = Symbol('dil.unterminated-math')

/** Index of the first LaTeX opening delimiter in `text`, or -1. */
export function findMathStart(text) {
  for (let i = 0; i < text.length - 1; i += 1) {
    if (text[i] !== '\\') continue
    const next = text[i + 1]
    if (next === '(' || next === '[') return i
  }
  return -1
}

/**
 * Read a LaTeX run starting at `start`.
 *
 * Two delimiter pairs, the two native DIL uses: `\\(…\\)` for an inline
 * formula and `\\[…\\]` for a display formula. A dollar sign is ordinary text
 * here — native DIL has no `$…$` convention, and treating one as a delimiter
 * would break every price in a card.
 *
 * @returns `{ tex, display, end }`, `null` when no formula starts here, or
 *   DELIMITER when one starts but has not closed yet.
 */
export function readMath(source, start) {
  if (source[start] !== '\\') return null
  const open = source[start + 1]
  if (open === '(') {
    let i = start + 2
    while (i < source.length - 1) {
      if (source[i] === '\\' && source[i + 1] === ')') {
        return { tex: source.slice(start + 2, i), display: false, end: i + 2 }
      }
      i += 1
    }
    return DELIMITER
  }
  if (open === '[') {
    let i = start + 2
    while (i < source.length - 1) {
      if (source[i] === '\\' && source[i + 1] === ']') {
        return { tex: source.slice(start + 2, i), display: true, end: i + 2 }
      }
      i += 1
    }
    return DELIMITER
  }
  return null
}
