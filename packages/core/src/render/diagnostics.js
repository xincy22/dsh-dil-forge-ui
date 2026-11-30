/**
 * DIL — the diagnostic badge: the weak problems a card carries, where each one
 * sits in the source, and the corner mark that shows them.
 *
 * spec/repair.md 第 21-23 行 splits a broken card three ways. A hard or soft
 * failure asks the model for a fix. A **weak** one — an attribute the catalog
 * does not know, or a literal of the wrong type — does not: the property is
 * dropped and the card still reads, and asking for a round trip per typo would
 * cost a turn for every card. The protocol's answer is this badge: the reader
 * sees the problem, the model only hears about it when the same card is being
 * repaired for a hard or soft reason anyway.
 *
 * Two jobs, both presentation:
 *
 *   * keep only the weak codes out of a compile report, in document order;
 *   * recover the line each one sits on. The compiler reports the component and
 *     the property and nothing about position — a diagnostic that carries a
 *     byte offset would have to survive every lowering step, and the parse tree
 *     is not what the reader is looking at. The line is read back from the
 *     card's own source text here, where the text still exists.
 *
 * The badge is furniture on the fence, not content in the card: it is
 * absolutely positioned (the fence is its containing block), a few characters
 * wide, and the list of problems opens on hover or keyboard focus. A card with
 * no weak problem gets no element at all, not an empty one.
 *
 * @module dil-core/render/diagnostics
 */
import { cx } from '../theme/index.js'
import { el, str } from './dom.js'

/** The codes that make a card wear the badge, and nothing else (spec 第 21 行). */
export const WEAK_CODES = Object.freeze(['unknown_prop', 'invalid_literal'])

/** Whether one compile diagnostic is a weak one. */
export function isWeak(diagnostic) {
  return diagnostic !== null && typeof diagnostic === 'object'
    && WEAK_CODES.includes(diagnostic.code)
}

/**
 * The weak diagnostics of a compile report, as plain rows.
 *
 * Every other code is left to whoever owns it: `unknown_component` and the
 * per-fence load failure drive the repair chain, `unknown_edge_target` is a
 * render-time board reading, and neither belongs in a badge about dropped
 * attributes.
 *
 * @param {Array} [diagnostics] - the compile report's list, any order.
 * @returns {Array<{code, component, prop, expected?, got?, line, column}>}
 */
export function weakProblems(diagnostics) {
  const list = Array.isArray(diagnostics) ? diagnostics : []
  const out = []
  for (const diagnostic of list) {
    if (!isWeak(diagnostic)) continue
    out.push({
      code: diagnostic.code,
      component: str(diagnostic.component),
      prop: str(diagnostic.prop),
      expected: diagnostic.expected === undefined ? undefined : str(diagnostic.expected),
      got: diagnostic.got === undefined ? undefined : str(diagnostic.got),
      line: null,
      column: null,
    })
  }
  return out
}

/**
 * Every opening tag of that name, in source order, with its position and text.
 *
 * A component name is matched as a whole tag name so `<textfield>` never
 * answers for `<text>`: the character after the name has to be whitespace,
 * `>` or `/`. The tag text runs to its `>` so a caller can look for the
 * property inside it — the attribute was written on one specific tag, and that
 * is a better answer than "the n-th one".
 */
function tagPositions(text, name, cache) {
  const cached = cache.get(name)
  if (cached !== undefined) return cached
  const positions = []
  const needle = '<' + name
  let at = text.indexOf(needle)
  while (at !== -1) {
    const next = text.charAt(at + needle.length)
    if (!/[A-Za-z0-9_$-]/.test(next)) {
      const before = text.slice(0, at)
      const lineStart = before.lastIndexOf('\n')
      let close = text.indexOf('>', at)
      while (close !== -1 && text[close - 1] === '=') close = text.indexOf('>', close + 1)
      positions.push({
        line: before.split('\n').length,
        column: at - lineStart,
        tag: text.slice(at, close === -1 ? text.length : close + 1),
      })
    }
    at = text.indexOf(needle, at + 1)
  }
  cache.set(name, positions)
  return positions
}

/** Whether one tag writes the property, in any of the forms a tag allows. */
function writesProp(tagText, prop) {
  const name = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('(^|[\\s{])' + name + '\\s*(=|:|\\s|/|>)').test(tagText)
}

/**
 * Attach the source position to each weak problem.
 *
 * Two readings, in order:
 *
 *   1. the tag of that component that actually writes the property — the
 *      attribute was typed on one tag, so this is the position the reader
 *      wants;
 *   2. failing that (a property that was never written, a tag that is not in
 *      this text at all), the n-th tag of that name, because the compiler walks
 *      the document in order and reports a component's problems in the order
 *      its tags appear.
 *
 * A problem with neither keeps a null line and still renders: a position that
 * cannot be found must not hide the problem, and must never be guessed.
 *
 * @param {Array} problems - rows from {@link weakProblems}.
 * @param {string} [source] - the DIL the card was compiled from.
 * @returns {Array} the same rows, always with `line` and `column` (null when unknown).
 */
export function locateProblems(problems, source) {
  const text = typeof source === 'string' ? source : ''
  const rows = Array.isArray(problems) ? problems : []
  const cache = new Map()
  const claimed = new Set()
  const out = []
  for (const problem of rows) {
    const row = {
      code: problem.code,
      component: str(problem.component),
      prop: str(problem.prop),
      expected: problem.expected,
      got: problem.got,
      line: problem.line === undefined ? null : problem.line,
      column: problem.column === undefined ? null : problem.column,
    }
    if (text === '') { out.push(row); continue }
    const candidates = tagPositions(text, row.component, cache)
    let hit = candidates.find((candidate, index) => !claimed.has(row.component + '#' + index + '#' + row.prop) && writesProp(candidate.tag, row.prop))
    if (hit === undefined) {
      const index = candidates.findIndex((candidate, at) => !claimed.has(row.component + '#' + at + '#' + row.prop))
      hit = index === -1 ? undefined : candidates[index]
      if (hit !== undefined) claimed.add(row.component + '#' + index + '#' + row.prop)
    } else {
      claimed.add(row.component + '#' + candidates.indexOf(hit) + '#' + row.prop)
    }
    out.push(hit === undefined ? row : { ...row, line: hit.line, column: hit.column })
  }
  return out
}

/** "line 12" — or a plain admission when the tag could not be found. */
function positionLabel(problem) {
  return problem.line === null ? 'line unknown' : 'line ' + problem.line
}

/** What the renderer did with the property, in one short phrase. */
function fateLabel(problem) {
  if (problem.code === 'invalid_literal') {
    const expected = problem.expected === undefined ? 'another type' : problem.expected
    const got = problem.got === undefined ? 'a value' : problem.got
    return 'kept out: expected ' + expected + ', got ' + got
  }
  return 'not a property of <' + problem.component + '>'
}

/** The one-line summary a screen reader gets for the whole badge. */
function summaryOf(problems) {
  const head = problems.length === 1
    ? '1 dropped attribute'
    : problems.length + ' dropped attributes'
  const rows = problems.map((problem) => positionLabel(problem) + ' ' + problem.component + '.' + problem.prop)
  return head + ': ' + rows.join('; ')
}

/**
 * The corner badge for a card's weak problems, or null when there are none.
 *
 * Null is the whole contract for a clean card: no element, no placeholder, no
 * space reserved. A card that draws something wrong should look like a card,
 * not like a card with a hole in it.
 *
 * @param {Array} problems - rows from {@link locateProblems}.
 * @param {object} ctx - { h } from the renderer.
 * @returns the badge element, or null.
 */
export function diagnosticsBadge(problems, ctx) {
  const rows = Array.isArray(problems) ? problems : []
  if (rows.length === 0) return null
  const list = rows.map((problem, index) => el(ctx, 'span', {
    className: cx('dil-el', 'dil-diag-item'),
  }, [
    el(ctx, 'span', { className: cx('dil-el', 'dil-diag-pos') }, positionLabel(problem)),
    el(ctx, 'span', { className: cx('dil-el', 'dil-diag-where') }, problem.component),
    el(ctx, 'span', { className: cx('dil-el', 'dil-diag-prop') }, problem.prop),
    el(ctx, 'span', { className: cx('dil-el', 'dil-diag-note') }, fateLabel(problem)),
  ], 'diag' + index))
  return el(ctx, 'div', {
    key: 'dil-diag',
    className: cx('dil-el', 'dil-diag'),
    role: 'note',
    tabIndex: 0,
    'aria-label': summaryOf(rows),
  }, [
    el(ctx, 'span', {
      className: cx('dil-el', 'dil-diag-mark'),
      'aria-hidden': 'true',
    }, String(rows.length)),
    el(ctx, 'span', { className: cx('dil-el', 'dil-diag-panel') }, [
      el(ctx, 'span', { className: cx('dil-el', 'dil-diag-title') }, rows.length === 1
        ? '1 attribute was dropped'
        : rows.length + ' attributes were dropped'),
      el(ctx, 'span', { className: cx('dil-el', 'dil-diag-list') }, list),
    ]),
  ])
}
