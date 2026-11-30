/**
 * DIL — literal reading.
 *
 * The compiler must never execute model output, so a JSON-shaped literal is
 * read here by hand rather than handed to `new Function`. A fragment with a
 * free identifier, a call, a member access or a stray token fails to parse and
 * is treated as a runtime expression instead — that decision is the whole point
 * of this module.
 *
 * @module dil-core/parse/literal
 */

import { skipString } from '../scan.js'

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
const MAX_LITERAL_DEPTH = 64

class LiteralReader {
  constructor(source) {
    this.source = source
    this.i = 0
    this.depth = 0
  }

  ws() {
    while (this.i < this.source.length && /\s/.test(this.source[this.i])) this.i += 1
  }

  value() {
    if (this.depth > MAX_LITERAL_DEPTH) return { ok: false }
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
      else if (next === 'u') {
        const hex = raw.slice(k + 1, k + 5)
        if (/^[0-9a-fA-F]{4}$/.test(hex)) { out += String.fromCharCode(parseInt(hex, 16)); k += 4 }
        else out += '\\u'
      } else if (next === quote) out += quote
      else if (next === '\\') out += '\\'
      else out += '\\' + next
    }
    return { ok: true, value: out }
  }

  array() {
    if (this.depth >= MAX_LITERAL_DEPTH) return { ok: false }
    this.depth += 1
    const result = []
    this.i += 1
    for (;;) {
      this.ws()
      if (this.source[this.i] === ']') { this.i += 1; this.depth -= 1; return { ok: true, value: result } }
      const item = this.value()
      if (!item.ok) { this.depth -= 1; return { ok: false } }
      result.push(item.value)
      this.ws()
      if (this.source[this.i] === ',') { this.i += 1; continue }
      if (this.source[this.i] === ']') { this.i += 1; this.depth -= 1; return { ok: true, value: result } }
      this.depth -= 1
      return { ok: false }
    }
  }

  object() {
    if (this.depth >= MAX_LITERAL_DEPTH) return { ok: false }
    this.depth += 1
    const result = {}
    this.i += 1
    for (;;) {
      this.ws()
      if (this.source[this.i] === '}') { this.i += 1; this.depth -= 1; return { ok: true, value: result } }
      const key = this.source[this.i] === '"' || this.source[this.i] === "'"
        ? this.string()
        : this.identifier()
      if (!key.ok) { this.depth -= 1; return { ok: false } }
      this.ws()
      if (this.source[this.i] !== ':') { this.depth -= 1; return { ok: false } }
      this.i += 1
      const item = this.value()
      if (!item.ok) { this.depth -= 1; return { ok: false } }
      if (key.value !== '__proto__') result[key.value] = item.value
      this.ws()
      if (this.source[this.i] === ',') { this.i += 1; continue }
      if (this.source[this.i] === '}') { this.i += 1; this.depth -= 1; return { ok: true, value: result } }
      this.depth -= 1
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
