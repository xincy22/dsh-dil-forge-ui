/**
 * DIL — inline Markdown, including LaTeX.
 *
 * One run of prose becomes nodes: `**bold**`, `*italic*`, backticked code,
 * `[text](url)`, `${expression}`, nested markup, and `\\(…\\)` / \\[…\\]
 * formulas. A dollar sign is ordinary text here, so a price in a card is never
 * mistaken for a formula delimiter.
 *
 * The module lowers syntax into nodes; it does not know what a component means
 * or how anything is drawn.
 *
 * @module dil-core/parse/inline
 */

import { readBalanced, isEscape } from '../scan.js'
import { element, textNode, exprNode, mathNode } from './nodes.js'
import { parseMarkup, readMath, DELIMITER } from './tags.js'

/**
 * Parse one run of Markdown prose into nodes.
 *
 * Markdown lowers into the same tree as the components: `**bold**` becomes
 * `<bold>`, `\`code\`` becomes `<code>`, `[t](u)` becomes `<link>`,
 * `${\` becomes an expression child, `<tag>` becomes a component, and
 * `\\(…\\)` / `\\[…\\]` become `math` nodes.
 */
export function parseInline(source, diagnostics) {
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

    // A prose escape. Deliberately narrow: \frac keeps its backslash AND the following letter.
    if (isEscape(source, i)) {
      buffer += source[i + 1]
      i += 2
      continue
    }
    if (ch === '\\' && i + 1 < source.length) {
      buffer += '\\' + source[i + 1]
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

    if (ch === '<' && /^<[A-Za-z/]/.test(source.slice(i, i + 2))) {
      const parsed = parseMarkup(source.slice(i), diagnostics, { stopOnRootClose: true })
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
      const intrawordOpen = ch === '_' && i > 0 && /\w/.test(source[i - 1])
      if (!intrawordOpen) {
        let searchFrom = i + 1
        let close = -1
        while (searchFrom < source.length) {
          const candidate = source.indexOf(ch, searchFrom)
          if (candidate === -1) break
          if (ch === '_' && candidate + 1 < source.length && /\w/.test(source[candidate + 1])) {
            searchFrom = candidate + 1
            continue
          }
          close = candidate
          break
        }
        if (close > i + 1 && !/\s/.test(source[i + 1]) && !/\s/.test(source[close - 1])) {
          flush()
          out.push(element('italic', [], parseInline(source.slice(i + 1, close), diagnostics)))
          i = close + 1
          continue
        }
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
      const label = readBalanced(source, i, '[', ']', { comments: false, strings: false })
      if (label !== null && source[label.end] === '(') {
        const target = readBalanced(source, label.end, '(', ')', { comments: false, strings: false })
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
