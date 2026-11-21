/**
 * DIL — the compiler.
 *
 * Turns a DIL document into
 *
 *   1. a JavaScript **program** — plain calls to `__dil.jsx`, so any JavaScript
 *      runtime can evaluate it without a parser for DIL;
 *   2. a **constants** table — every static text run, so that as a response
 *      streams, growing text changes the data rather than the program;
 *   3. a list of **diagnostics** — properties dropped for failing catalog
 *      validation, tags auto-closed, incomplete constructs discarded.
 *
 * A dedicated format is needed because the model writes the interface token by
 * token, so the compiler also has to work on a half-written document:
 *
 *   * statements sit on their own lines and are dropped when unbalanced;
 *   * any open element is closed automatically at the cut;
 *   * a tag that is still being typed is rolled back to the last complete
 *     construct;
 *   * a trailing incomplete `${` interpolation is discarded.
 *
 * Runtime-neutral, dependency-free, and shared by three surfaces: the Node CLI,
 * the browser fence layer, and the sandboxed Worker.
 *
 * @module dil-core/compile
 */

import { COMPONENTS, validateProps, isComponent, describeExpected, describeLiteral } from './catalog.js'
import { readBalanced, skipString, isBalanced, isEscape, splitTopLevel } from './scan.js'

/* ------------------------------------------------------------------ *
 * Literal reading
 * ------------------------------------------------------------------ */

/**
 * A literal-only reader for model-authored values.
 *
 * The compiler must never execute model output, so JSON-shaped literals are
 * parsed here by hand rather than handed to `new Function`. Anything with a
 * free identifier, a call, a member access or a stray token fails to parse and
 * is treated as a runtime expression instead.
 */
class LiteralReader {
  constructor(source) {
    this.source = source
    this.i = 0
  }

  ws() {
    while (this.i < this.source.length && /\s/.test(this.source[this.i])) this.i += 1
  }

  value() {
    this.ws()
    const ch = this.source[this.i]
    if (ch === undefined) return { ok: false }
    if (ch === '[') return this.array()
    if (ch === '{') return this.object()
    if (ch === '"' || ch === "'") return this.string()
    for (const [word, value] of [['true', true], ['false', false], ['null', null]]) {
      if (this.source.startsWith(word, this.i)) {
        this.i += word.length
        return { ok: true, value }
      }
    }
    return this.number()
  }

  number() {
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?/.exec(this.source.slice(this.i))
    if (match === null) return { ok: false }
    this.i += match[0].length
    return { ok: true, value: Number(match[0]) }
  }

  string() {
    const end = skipString(this.source, this.i)
    if (end === -1) return { ok: false }
    const raw = this.source.slice(this.i, end)
    this.i = end
    const quote = raw[0]
    let out = ''
    for (let k = 1; k < raw.length - 1; k += 1) {
      if (raw[k] !== '\\') { out += raw[k]; continue }
      const next = raw[k + 1]
      k += 1
      // A LaTeX command keeps its backslash: \`"\\frac"` is the four characters
      // f-r-a-c-k preceded by a backslash, not a form feed. Only the JSON escapes
      // and the quote itself are decoded.
      if (next === 'n') out += '\n'
      else if (next === 't') out += '\t'
      else if (next === 'r') out += '\r'
      else if (next === 'b') out += '\b'
      else if (next === 'f' && quote === '"' && false) out += '\f'
      else if (next === 'u') {
        const hex = raw.slice(k + 1, k + 5)
        if (/^[0-9a-fA-F]{4}$/.test(hex)) { out += String.fromCharCode(parseInt(hex, 16)); k += 4 }
        else out += 'u'
      } else if (next === quote) out += quote
      else if (next === '\\') out += '\\'
      else out += '\\' + next
    }
    return { ok: true, value: out }
  }

  array() {
    const result = []
    this.i += 1
    for (;;) {
      this.ws()
      if (this.source[this.i] === ']') { this.i += 1; return { ok: true, value: result } }
      const item = this.value()
      if (!item.ok) return { ok: false }
      result.push(item.value)
      this.ws()
      if (this.source[this.i] === ',') { this.i += 1; continue }
      if (this.source[this.i] === ']') { this.i += 1; return { ok: true, value: result } }
      return { ok: false }
    }
  }

  object() {
    const result = {}
    this.i += 1
    for (;;) {
      this.ws()
      if (this.source[this.i] === '}') { this.i += 1; return { ok: true, value: result } }
      const key = this.source[this.i] === '"' || this.source[this.i] === "'"
        ? this.string()
        : this.identifier()
      if (!key.ok) return { ok: false }
      this.ws()
      if (this.source[this.i] !== ':') return { ok: false }
      this.i += 1
      const item = this.value()
      if (!item.ok) return { ok: false }
      result[key.value] = item.value
      this.ws()
      if (this.source[this.i] === ',') { this.i += 1; continue }
      if (this.source[this.i] === '}') { this.i += 1; return { ok: true, value: result } }
      return { ok: false }
    }
  }

  identifier() {
    const match = /^[A-Za-z_$][\w$]*/.exec(this.source.slice(this.i))
    if (match === null) return { ok: false }
    this.i += match[0].length
    return { ok: true, value: match[0] }
  }
}

/** Parse a literal-only source fragment; `{ ok: false }` when it is really an expression. */
export function parseLiteral(source) {
  const reader = new LiteralReader(String(source))
  const result = reader.value()
  if (!result.ok) return { ok: false }
  reader.ws()
  if (reader.i !== reader.source.length) return { ok: false }
  return result
}

/** Whether `text` is a self-contained literal with no free identifiers. */
export function isLiteralExpression(text) {
  return parseLiteral(text).ok
}

/* ------------------------------------------------------------------ *
 * Node model
 * ------------------------------------------------------------------ */

/** `{ kind: 'el', tag, props, children }` — one component instance. */
function element(tag, props, children) {
  return { kind: 'el', tag, props, children }
}

/** `{ kind: 'text', text }` — static text; lands in the constants table. */
function textNode(text) {
  return { kind: 'text', text }
}

/** `{ kind: 'expr', code }` — a JavaScript expression evaluated at render time. */
function exprNode(code) {
  return { kind: 'expr', code }
}

/** `{ kind: 'math', tex, display }` — a LaTeX run, rendered by the host. */
function mathNode(tex, display) {
  return { kind: 'math', tex, display }
}

/* ------------------------------------------------------------------ *
 * Tag scanning (JSX-like)
 * ------------------------------------------------------------------ */

/** Which character ends a text run inside an element. */
const TAG_STOP = new Set(['<', '{'])

/**
 * JSX-like whitespace rules for text inside an element: a run that spans a line
 * break is trimmed at its edges and its inner whitespace collapses to one
 * space, and a run that is nothing but the indentation between two child
 * elements disappears entirely.
 */
function normalizeMarkupText(text) {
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
function parseMarkup(source, diagnostics) {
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
        continue
      }

      const tag = parseTag(source, i)
      if (tag === null) break
      const { name, props, selfClosing, end } = tag
      const node = element(name, props, [])
      top().push(node)
      i = end
      lastGood = i
      if (!selfClosing) stack.push(node)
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
  if (lastGood < source.length) diagnostics.push({ code: 'dropped_incomplete', at: lastGood })
  return { children: root.children, consumed: lastGood }
}

/** Parse one `<tag …>` / `<tag … />` head starting at `start`. */
function parseTag(source, start) {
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
      props.push({ name: '...', kind: 'spread', code: inner.text.trim() })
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
const DELIMITER = Symbol('dil.unterminated-math')

/** Index of the first LaTeX opening delimiter in `text`, or -1. */
function findMathStart(text) {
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
function readMath(source, start) {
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

/**
 * Parse one run of Markdown prose into nodes.
 *
 * Markdown lowers into the same tree as the components: `**bold**` becomes
 * `<bold>`, `\`code\`` becomes `<code>`, `[t](u)` becomes `<link>`,
 * `${\` becomes an expression child, `<tag>` becomes a component, and
 * `\\(…\\)` / `\\[…\\]` become `math` nodes.
 */
function parseInline(source, diagnostics) {
  const out = []
  let buffer = ''
  let i = 0

  const flush = () => {
    if (buffer !== '') { out.push(textNode(buffer)); buffer = '' }
  }

  while (i < source.length) {
    const ch = source[i]

    // LaTeX first: \( and \[ must be recognised before the escape table gets a
    // chance to eat the backslash, otherwise a formula never reaches the host.
    const math = readMath(source, i)
    if (math === DELIMITER) {
      diagnostics.push({ code: 'dropped_incomplete', construct: 'math' })
      i = source.length
      continue
    }
    if (math !== null) {
      flush()
      out.push(mathNode(math.tex, math.display))
      i = math.end
      continue
    }

    // A prose escape. Deliberately narrow: \\frac keeps its backslash.
    if (isEscape(source, i)) {
      buffer += source[i + 1]
      i += 2
      continue
    }
    if (ch === '\\' && i + 1 < source.length) {
      buffer += '\\'
      i += 2
      continue
    }

    if (ch === '$' && source[i + 1] === '{') {
      const inner = readBalanced(source, i + 1, '{', '}')
      if (inner === null) {
        diagnostics.push({ code: 'dropped_incomplete', construct: 'interpolation' })
        i = source.length
        continue
      }
      flush()
      const code = inner.text.trim()
      if (code !== '') out.push(exprNode(code))
      i = inner.end
      continue
    }

    if (ch === '<') {
      const parsed = parseMarkup(source.slice(i), diagnostics)
      if (parsed.children.length > 0) {
        flush()
        for (const child of parsed.children) out.push(child)
      }
      if (parsed.consumed === 0) { buffer += '<'; i += 1; continue }
      i += parsed.consumed
      continue
    }

    if (source.startsWith('**', i) || source.startsWith('__', i)) {
      const marker = source.slice(i, i + 2)
      const close = source.indexOf(marker, i + 2)
      if (close === -1) { buffer += marker; i += 2; continue }
      flush()
      out.push(element('bold', [], parseInline(source.slice(i + 2, close), diagnostics)))
      i = close + 2
      continue
    }

    if (ch === '*' || ch === '_') {
      const close = source.indexOf(ch, i + 1)
      if (close > i + 1 && !/\s/.test(source[i + 1]) && !/\s/.test(source[close - 1])) {
        flush()
        out.push(element('italic', [], parseInline(source.slice(i + 1, close), diagnostics)))
        i = close + 1
        continue
      }
      buffer += ch
      i += 1
      continue
    }

    if (ch === '`') {
      const close = source.indexOf('`', i + 1)
      if (close === -1) { buffer += ch; i += 1; continue }
      flush()
      out.push(element('code', [], [textNode(source.slice(i + 1, close))]))
      i = close + 1
      continue
    }

    if (ch === '[') {
      const label = readBalanced(source, i, '[', ']', { comments: false })
      if (label !== null && source[label.end] === '(') {
        const target = readBalanced(source, label.end, '(', ')', { comments: false })
        if (target !== null) {
          flush()
          out.push(
            element('link', [{ name: 'href', kind: 'lit', value: target.text.trim(), code: JSON.stringify(target.text.trim()) }],
              parseInline(label.text, diagnostics)),
          )
          i = target.end
          continue
        }
      }
      buffer += ch
      i += 1
      continue
    }

    buffer += ch
    i += 1
  }

  flush()
  return out
}

/* ------------------------------------------------------------------ *
 * Block structure
 * ------------------------------------------------------------------ */

const HEADING_SIZE = { 1: '2xl', 2: 'lg', 3: 'md', 4: 'sm', 5: 'sm', 6: 'xs' }

/** Index of the end of a fenced code block, or -1. */
function fenceEnd(lines, start) {
  const fence = /^\s*(```|~~~)/.exec(lines[start])
  if (fence === null) return -1
  for (let i = start + 1; i < lines.length; i += 1) {
    if (lines[i].trim().startsWith(fence[1])) return i
  }
  return lines.length
}

/**
 * How much markup is still open in a run of lines.
 * @returns `{ depth, partial }`; `partial` means the run stops inside a tag or
 *   inside a `{ … }` attribute expression.
 */
function markupState(source) {
  let depth = 0
  let partial = false
  let i = 0
  while (i < source.length) {
    const ch = source[i]
    if (ch === '{') {
      const inner = readBalanced(source, i, '{', '}')
      if (inner === null) { partial = true; break }
      i = inner.end
      continue
    }
    if (ch !== '<') { i += 1; continue }
    if (source[i + 1] === '/') {
      const end = source.indexOf('>', i)
      if (end === -1) { partial = true; break }
      depth -= 1
      i = end + 1
      continue
    }
    const parsed = parseTag(source, i)
    if (parsed === null) { partial = true; break }
    if (!parsed.selfClosing) depth += 1
    i = parsed.end
  }
  return { depth, partial }
}

/**
 * Turn a DIL document into an ordered list of blocks.
 * @returns `{ blocks, diagnostics }`.
 */
export function scanDocument(source, diagnostics = []) {
  const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    if (line.trim() === '') { i += 1; continue }

    if (/^\s*(```|~~~)/.test(line)) {
      const end = fenceEnd(lines, i)
      const opener = line.trim().replace(/^\s*(```|~~~)/, '')
      blocks.push({ type: 'fence', language: opener.trim(), lines: lines.slice(i + 1, end) })
      i = Math.min(end + 1, lines.length)
      continue
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading !== null) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] })
      i += 1
      continue
    }

    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { blocks.push({ type: 'divider' }); i += 1; continue }

    if (/^\s*>\s?/.test(line)) {
      const collected = []
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        collected.push(lines[i].replace(/^\s*>\s?/, ''))
        i += 1
      }
      blocks.push({ type: 'quote', text: collected.join(' ') })
      continue
    }

    // A display formula on its own line: \[…\].
    if (/^\s*\\\[/.test(line)) {
      const collected = []
      let accumulated = ''
      let closed = false
      while (i < lines.length) {
        accumulated = accumulated === '' ? lines[i] : accumulated + '\n' + lines[i]
        collected.push(lines[i])
        i += 1
        const at = accumulated.indexOf('\\]')
        if (at !== -1) { closed = true; break }
      }
      const text = collected.join('\n')
      const open = text.indexOf('\\[')
      const close = text.lastIndexOf('\\]')
      const body = closed && close > open ? text.slice(open + 2, close) : text.slice(open + 2)
      blocks.push({ type: 'math', tex: body.trim(), display: true, complete: closed })
      continue
    }

    // A statement line. Only a line whose first token is `{@…}` claims it.
    // A bare `{…}` at the start of a line is an object literal or an
    // interpolation in prose, and parsing it as a statement would swallow the
    // rest of the paragraph.
    if (/^\s*\{@/.test(line)) {
      const start = line.indexOf('{')
      const gathered = []
      let cursor = i
      let statementText = null
      while (cursor < lines.length) {
        gathered.push(cursor === i ? lines[cursor].slice(start) : lines[cursor])
        const read = readBalanced(gathered.join('\n'), 0, '{', '}')
        if (read !== null) { statementText = read.text; break }
        cursor += 1
      }
      const complete = statementText !== null
      const statementLines = gathered.map((entry, index) => (index === 0 ? entry.slice(1) : entry))
      blocks.push({
        type: 'statement',
        raw: complete ? statementText : statementLines.join('\n'),
        complete,
      })
      i = complete ? cursor + 1 : lines.length
      continue
    }

    const listMatch = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line)
    if (listMatch !== null) {
      const ordered = /\d/.test(listMatch[2])
      const items = []
      while (i < lines.length) {
        const itemMatch = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i])
        if (itemMatch === null) {
          if (items.length > 0 && /^\s+\S/.test(lines[i]) && lines[i].trim() !== '') {
            items[items.length - 1] += ` ${lines[i].trim()}`
            i += 1
            continue
          }
          break
        }
        items.push(itemMatch[3])
        i += 1
      }
      blocks.push({ type: 'list', ordered, items })
      continue
    }

    if (/^\s*</.test(line)) {
      const collected = []
      let accumulated = ''
      while (i < lines.length) {
        accumulated = accumulated === '' ? lines[i] : `${accumulated}\n${lines[i]}`
        collected.push(lines[i])
        i += 1
        const state = markupState(accumulated)
        if (state.depth <= 0 && !state.partial) break
      }
      blocks.push({ type: 'markup', source: collected.join('\n') })
      continue
    }

    const paragraph = []
    while (i < lines.length) {
      const candidate = lines[i]
      if (candidate.trim() === '') break
      if (/^\s*(```|~~~)/.test(candidate)) break
      if (/^(#{1,6})\s+/.test(candidate)) break
      if (/^\s*>\s?/.test(candidate)) break
      if (/^\s*\{@/.test(candidate)) break
      if (/^\s*\\\[/.test(candidate)) break
      if (/^(\s*)([-*+]|\d+[.)])\s+/.test(candidate)) break
      if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(candidate)) break
      if (/^\s*</.test(candidate)) break
      paragraph.push(candidate.trim())
      i += 1
    }
    blocks.push({ type: 'paragraph', text: paragraph.join(' ') })
  }

  return { blocks, diagnostics }
}

/* ------------------------------------------------------------------ *
 * Document → node tree + hoisted statements
 * ------------------------------------------------------------------ */

/**
 * Lower the block list into a render tree plus the JavaScript statements that
 * must run before it.
 */
export function lowerDocument(source, diagnostics = []) {
  const { blocks } = scanDocument(source, diagnostics)
  const statements = []
  const children = []

  for (const block of blocks) {
    switch (block.type) {
      case 'statement': {
        if (!block.complete) {
          diagnostics.push({ code: 'dropped_incomplete', construct: 'statement', text: block.raw.slice(0, 40) })
          break
        }
        statements.push(block.raw.trim())
        break
      }
      case 'heading':
        children.push(element('title', [{ name: 'size', kind: 'lit', value: HEADING_SIZE[block.level] ?? 'md', code: JSON.stringify(HEADING_SIZE[block.level] ?? 'md') }], parseInline(block.text, diagnostics)))
        break
      case 'paragraph': {
        const inline = parseInline(block.text, diagnostics)
        if (inline.length > 0) children.push(element('text', [], inline))
        break
      }
      case 'list': {
        const items = block.items.map((item) => element('item', [], parseInline(item, diagnostics)))
        children.push(element('list', [{ name: 'ordered', kind: 'lit', value: block.ordered, code: String(block.ordered) }], items))
        break
      }
      case 'quote':
        children.push(element('quote', [], parseInline(block.text, diagnostics)))
        break
      case 'divider':
        children.push(element('divider', [], []))
        break
      case 'math':
        if (block.complete) children.push(mathNode(block.tex, true))
        else diagnostics.push({ code: 'dropped_incomplete', construct: 'math' })
        break
      case 'fence': {
        const code = block.lines.join('\n')
        children.push(
          element('codeblock',
            block.language === '' ? [] : [{ name: 'language', kind: 'lit', value: block.language, code: JSON.stringify(block.language) }],
            [textNode(code)]),
        )
        break
      }
      case 'markup': {
        const { children: parsed } = parseMarkup(block.source, diagnostics)
        for (const node of parsed) children.push(node)
        break
      }
      default:
        break
    }
  }

  return { children, statements }
}

/* ------------------------------------------------------------------ *
 * Statement rewriting
 * ------------------------------------------------------------------ */

/** Give each `DIL.useState` / `DIL.useReducer` call a stable key. */
function withStateKey(statement) {
  const match = /^\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*|\[[^\]]*\]|\{[\s\S]*?\})\s*=\s*(DIL\.use(?:State|Reducer))\s*\(/.exec(statement)
  if (match === null) return statement
  const declaration = match[1]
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
  if (splitTopLevel(call.text).length > 1) return statement
  return `${statement.slice(0, call.end - 1)}, { key: ${JSON.stringify(key)} }${statement.slice(call.end - 1)}`
}

/**
 * Wrap a derived binding so an expression that throws removes one value instead
 * of aborting the whole render.
 */
function withSafeInitializer(statement, diagnostics) {
  if (/\bDIL\.use[A-Z]/.test(statement)) return statement
  if (/^\s*(const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/.test(statement) === false) {
    if (/^\s*(function|class|for|while|if|switch|try|\/\/|\/\*)/.test(statement)) return statement
    if (/^\s*return\b/.test(statement)) {
      diagnostics.push({ code: 'dropped_return', text: statement.slice(0, 40) })
      return null
    }
    if (!isBalanced(statement)) return statement
    return `__dilSafe(() => (${stripTrailingSemicolon(statement)}), undefined);`
  }
  const match = /^\s*(const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([\s\S]*?);?\s*$/.exec(statement)
  if (match === null) return statement
  const initializer = match[3]
  if (isLiteralExpression(initializer)) return statement
  return `${match[1]} ${match[2]} = __dilSafe(() => (${initializer}), undefined);`
}

function stripTrailingSemicolon(text) {
  return text.trim().replace(/;\s*$/, '')
}

/* ------------------------------------------------------------------ *
 * Code generation
 * ------------------------------------------------------------------ */

class Constants {
  constructor(inline = false) {
    this.inline = inline
    this.values = {}
    this.next = 0
    this.index = new Map()
  }

  add(text) {
    const existing = this.index.get(text)
    if (existing !== undefined) return existing
    const key = String(this.next)
    this.next += 1
    this.values[key] = text
    this.index.set(text, key)
    return key
  }

  ref(text) {
    const key = this.add(text)
    return this.inline ? JSON.stringify(text) : `__dilConstants[${JSON.stringify(key)}]`
  }
}

/** Emit the `__dil.jsx(...)` call for one node. */
function emitNode(node, constants, state) {
  if (node.kind === 'text') return constants.ref(node.text)
  if (node.kind === 'expr') {
    state.expressionCount += 1
    return `__dilSafe(() => (${node.code}), null)`
  }
  if (node.kind === 'math') {
    state.mathCount += 1
    const tex = node.display ? constants.ref(node.tex) : JSON.stringify(node.tex)
    const props = node.display ? `value: ${tex}` : `value: ${tex}, inline: true`
    return `__dil.jsx("math", { ${props} })`
  }

  state.nodeCount += 1
  const component = node.tag
  const known = COMPONENTS[component] !== undefined
  // A lowercase tag the catalog does not know is a model mistake: no host can
  // draw it. A PascalCase tag is a host component (native DIL's AsyncImage /
  // Entity / Cite are exactly that), so it renders and stays unremarked.
  if (!known && !/^[A-Z]/.test(component)) state.diagnostics.push({ code: 'unknown_component', component })
  const literalProps = {}
  for (const prop of node.props) {
    if (prop.kind === 'lit') literalProps[prop.name] = prop.value
  }

  const { props: accepted, diagnostics } = validateProps(component, literalProps)
  for (const diagnostic of diagnostics) state.diagnostics.push(diagnostic)

  const propsSource = []
  for (const [name, value] of Object.entries(accepted)) {
    if (value === undefined) continue
    propsSource.push(`${name}: ${JSON.stringify(value)}`)
  }
  let hasExpression = false
  for (const prop of node.props) {
    if (prop.kind === 'lit') continue
    if (prop.kind === 'spread') {
      hasExpression = true
      propsSource.push(`...__dilSafe(() => (${prop.code}), {})`)
      continue
    }
    if (known && COMPONENTS[component].props[prop.name] === undefined) {
      state.diagnostics.push({ code: 'unknown_prop', component, prop: prop.name })
      continue
    }
    hasExpression = true
    propsSource.push(`${prop.name}: (${prop.code})`)
  }

  const children = node.children.map((child) => emitNode(child, constants, state))
  const call = `__dil.jsx(${JSON.stringify(component)}, ${propsSource.length > 0 ? `{ ${propsSource.join(', ')} }` : 'null'}${children.length > 0 ? `, ${children.join(', ')}` : ''})`
  return hasExpression ? `__dilSafe(() => ${call}, null)` : call
}

/** Render the constants bag as a plain object literal. */
function constantsSource(constants) {
  const entries = Object.entries(constants.values).map(([key, value]) => `${JSON.stringify(key)}: ${JSON.stringify(value)}`)
  return `{ ${entries.join(', ')} }`
}

/**
 * A prose rendering of the document, for a client without a runtime.
 *
 * The Markdown-derived blocks are kept verbatim; component tags and statement
 * lines are the *interface*, not the prose, so they are dropped whole rather
 * than stripped down to their text residue. LaTeX is reduced to its source.
 */
export function fallbackMarkdown(source) {
  const { blocks } = scanDocument(String(source ?? ''))
  const out = []
  for (const block of blocks) {
    switch (block.type) {
      case 'heading': out.push(`${'#'.repeat(block.level)} ${block.text}`, ''); break
      case 'paragraph': out.push(block.text, ''); break
      case 'list': out.push(...block.items.map((item, index) => `${block.ordered ? `${index + 1}.` : '-'} ${item}`), ''); break
      case 'quote': out.push(`> ${block.text}`, ''); break
      case 'divider': out.push('---', ''); break
      case 'math': if (block.complete) { out.push(`\\[\n${block.tex}\n\\]`, '') }; break
      case 'fence': out.push(`\`\`\`${block.language}`, ...block.lines, '\`\`\`', ''); break
      default: break
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * Compile a DIL document.
 *
 * @param {string} source - the DIL, complete or still streaming.
 * @param {{detail?: 'full'|'compact'}} [options]
 * @returns {{ code, constants, diagnostics, fallbackMarkdown, stats }}
 */
export function compileDil(source, options = {}) {
  const diagnostics = []
  const text = String(source ?? '')
  const { children, statements } = lowerDocument(text, diagnostics)
  const constants = new Constants()
  const state = { diagnostics, nodeCount: 0, expressionCount: 0, mathCount: 0 }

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
    const keyed = withStateKey(statement)
    const safe = withSafeInitializer(keyed, diagnostics)
    if (safe === null) continue
    body.push(/;\s*$/.test(safe) ? safe : `${safe};`)
  }

  const rendered = children.map((child) => emitNode(child, constants, state))
  const bodyKey = `body:${body.length}`

  const lines = []
  lines.push('function __dilSafe(evaluate, failureValue) { try { return evaluate(); } catch { return failureValue; } }')
  lines.push('')
  lines.push('DIL.render(__dil.jsx(() => {')
  lines.push('  const __dilConstants = DIL.useConstants();')
  lines.push("  const __dilModelDataBindings = DIL.useAppData((appData) => appData.opGenui?.modelDataBindings ?? {});")
  lines.push('  void __dilModelDataBindings;')
  for (const statement of body) lines.push(`  ${statement}`)
  lines.push(`  return __dil.jsx(__dil.Fragment, null${rendered.length > 0 ? `,\n    ${rendered.join(',\n    ')}` : ''});`)
  lines.push(`}, { key: ${JSON.stringify(bodyKey)} }));`)

  const code = lines.join('\n')
  state.diagnostics.push(...diagnostics)

  return {
    code,
    constants: constants.values,
    diagnostics: dedupeDiagnostics(state.diagnostics),
    fallbackMarkdown: fallbackMarkdown(text),
    stats: {
      nodes: state.nodeCount,
      constants: Object.keys(constants.values).length,
      statements: body.length,
      expressions: state.expressionCount,
      math: state.mathCount,
      bytes: code.length,
    },
  }
}

function dedupeDiagnostics(diagnostics) {
  const seen = new Set()
  const out = []
  for (const diagnostic of diagnostics) {
    const key = JSON.stringify(diagnostic)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(diagnostic)
  }
  return out
}

/** Compile and report which catalog components the document used. */
export function compileSummary(source) {
  const result = compileDil(source)
  const used = new Set()
  const collect = (nodes) => {
    for (const node of nodes) {
      if (node.kind !== 'el') continue
      used.add(node.tag)
      collect(node.children)
    }
  }
  collect(lowerDocument(String(source ?? '')).children)
  return {
    ...result,
    components: [...used].sort(),
    unknownComponents: [...used].filter((name) => !isComponent(name)),
  }
}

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
  const { children, statements } = lowerDocument(String(source ?? ''), diagnostics)
  const constants = new Constants(true)
  const state = { diagnostics, nodeCount: 0, expressionCount: 0, mathCount: 0 }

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

export { parseInline, parseMarkup, constantsSource }
export { isBalanced, readBalanced, splitTopLevel } from './scan.js'
