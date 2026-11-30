/**
 * DIL — block structure.
 *
 * A document is read line by line into blocks: fences, headings, dividers,
 * quotes, display formulas, statements, lists, markup, paragraphs. A block that
 * is still being written stays a block; deciding what to drop is `document`'s
 * job, not this module's.
 *
 * @module dil-core/parse/blocks
 */

import { readBalanced } from '../scan.js'
import { parseTag, RAW_TEXT_TAGS, findRawClose, readMath, DELIMITER } from './tags.js'

/* ------------------------------------------------------------------ *
 * Block structure
 * ------------------------------------------------------------------ */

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
    if (ch === '\\' && (source[i + 1] === '(' || source[i + 1] === '[')) {
      const math = readMath(source, i)
      if (math === DELIMITER) { partial = true; break }
      if (math !== null) { i = math.end; continue }
    }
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
    if (source[i + 1] !== undefined && !/[A-Za-z]/.test(source[i + 1])) {
      i += 1
      continue
    }
    const parsed = parseTag(source, i)
    if (parsed === null) { partial = true; break }
    if (!parsed.selfClosing && RAW_TEXT_TAGS.has(parsed.name)) {
      const close = findRawClose(source, parsed.end, parsed.name)
      if (close === null) { depth += 1; break }
      i = close.end
      continue
    }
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
      let restAfter = ''
      while (cursor < lines.length) {
        gathered.push(cursor === i ? lines[cursor].slice(start) : lines[cursor])
        const joined = gathered.join('\n')
        const read = readBalanced(joined, 0, '{', '}')
        if (read !== null) {
          statementText = read.text
          restAfter = joined.slice(read.end).trim()
          break
        }
        cursor += 1
      }
      const complete = statementText !== null
      const statementLines = gathered.map((entry, index) => (index === 0 ? entry.slice(1) : entry))
      blocks.push({
        type: 'statement',
        raw: complete ? statementText : statementLines.join('\n'),
        complete,
      })
      if (complete && restAfter !== '') {
        lines[cursor] = restAfter
        i = cursor
      } else {
        i = complete ? cursor + 1 : lines.length
      }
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
