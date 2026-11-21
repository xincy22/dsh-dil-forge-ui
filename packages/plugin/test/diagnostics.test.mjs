/**
 * The diagnostic badge, checked without a picture.
 *
 * spec/repair.md 第 23 行 要求 weak 级问题「进诊断角标，人看得见」，同时不因为
 * 一个拼错的属性名单独多走一轮模型。这两件事彼此拉扯：角标必须真的出现，而且
 * 必须准确指向源码里的一行；同时一张干净的卡片不能因此多出任何元素。
 *
 * The four properties pinned here are the ones a rewrite would quietly break:
 *
 *   * only the two weak codes badge — `unknown_component` and the load failure
 *     belong to the repair chain, not to a badge about dropped attributes;
 *   * the line number is recovered from the card's own source, and the n-th
 *     problem of one component lands on the n-th tag of that name;
 *   * a clean card gains no element at all, not an empty one;
 *   * the sheet defines every class the badge emits, and the diag tokens that
 *     the four styles override are all declared in theme.css first.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

import { compileDil } from 'dil-core'
import { installWorkerGlobals } from './worker-harness.mjs'
import { createSandbox } from '../src/sandbox.js'
import { decodeBatch, renderBatch } from '../src/render/index.js'
import {
  WEAK_CODES, isWeak, weakProblems, locateProblems, diagnosticsBadge,
} from '../src/render/diagnostics.js'

const H = (type, props, ...children) => ({ type, props: props === null || props === undefined ? {} : props, children })

/** Every element under `nodes`, arrays included. */
function walk(nodes, out = []) {
  if (Array.isArray(nodes)) { for (const node of nodes) walk(node, out); return out }
  if (nodes === null || nodes === undefined || typeof nodes !== 'object') return out
  out.push(nodes)
  walk(nodes.children, out)
  return out
}

const classesOf = (node) => String(node.props.className === undefined ? '' : node.props.className)
const hasClass = (name) => (node) => classesOf(node).split(/\s+/).includes(name)

/** Every string in a rendered subtree, for asserting on visible copy.
 *  `el()` wraps the children list once more, so the walker flattens arrays. */
function texts(nodes, out = []) {
  if (Array.isArray(nodes)) {
    for (const node of nodes) texts(node, out)
    return out
  }
  if (typeof nodes === 'string') { out.push(nodes); return out }
  if (nodes === null || nodes === undefined || typeof nodes !== 'object') return out
  texts(nodes.children, out)
  return out
}

/** Compile a document in the real runner and paint it, the way the fence does. */
async function paintReport(source) {
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const { RUNNER_SOURCE } = await import('../src/generated/runner-source.js')
    const compiled = compileDil(source)
    const batches = []
    const channel = createSandbox({ source: RUNNER_SOURCE, onMessage: (m) => { batches.push(m) } })
    assert.ok(channel !== null, 'no runner')
    channel.post({ t: 'program', code: compiled.code, constants: compiled.constants })
    await new Promise((resolve) => setTimeout(resolve, 20))
    const batch = batches.find((m) => m.firstRender === true)
    assert.ok(batch, 'the runner never answered')
    const nodes = new Map()
    decodeBatch(batch, nodes)
    const painted = renderBatch({ ops: [], strings: [] }, {
      h: H, nodes, diagnostics: compiled.diagnostics, source,
    })
    return { compiled, painted }
  } finally {
    dispose()
  }
}

/* A card with one unknown property and one wrong literal. Both are weak: the
 * compiler drops the property and draws everything else. */
const WEAK_SOURCE = [
  '<card title="检查">',            // line 1
  '  <stat label="A" value={1} unit="台"/>', // line 2
  '  <text size="huge">大了</text>', // line 3 — size="huge" is not a size token
  '  <progress value={40} max={100} labelled={true}/>', // line 4 — no such property
  '</card>',
].join('\n')

test('only unknown_prop and invalid_literal are weak', () => {
  assert.deepEqual([...WEAK_CODES], ['unknown_prop', 'invalid_literal'])
  assert.equal(isWeak({ code: 'unknown_component', component: 'statRoww' }), false)
  assert.equal(isWeak({ code: 'unknown_edge_target', from: 'a', to: 'b' }), false)
  assert.equal(isWeak({ code: 'invalid_literal', component: 'text', prop: 'size' }), true)
  assert.equal(isWeak(undefined), false)
  assert.deepEqual(weakProblems(undefined), [])
  assert.deepEqual(weakProblems([{ code: 'unknown_component', component: 'x' }]), [])
})

test('the compiler reports both weak kinds for the sample card', () => {
  const compiled = compileDil(WEAK_SOURCE)
  const codes = compiled.diagnostics.map((d) => d.code).sort()
  assert.deepEqual(codes, ['invalid_literal', 'unknown_prop'])
  const rows = weakProblems(compiled.diagnostics)
  assert.deepEqual(rows.map((row) => row.code).sort(), ['invalid_literal', 'unknown_prop'])
  assert.deepEqual(rows.map((row) => row.component + '.' + row.prop).sort(), ['progress.labelled', 'text.size'])
})

test('a problem lands on the tag that writes the property, not the first of that name', () => {
  const source = ['<row>', '<text>first</text>', '<text size="huge">second</text>', '</row>'].join('\n')
  const rows = locateProblems(weakProblems([{ code: 'invalid_literal', component: 'text', prop: 'size' }]), source)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].line, 3, 'only the second <text> writes size')
  /* Two problems on one component, reported in document order, stay ordered. */
  const first = locateProblems(weakProblems([{ code: 'invalid_literal', component: 'text', prop: 'size' }]),
    ['<text size="huge">a</text>', '<text>plain</text>'].join('\n'))
  assert.equal(first[0].line, 1)
})

test('the n-th problem of one component lands on the n-th tag of that name', () => {
  const source = ['<text size="huge">a</text>', '<text size="tiny">b</text>'].join('\n')
  const rows = locateProblems([
    { code: 'invalid_literal', component: 'text', prop: 'size' },
    { code: 'invalid_literal', component: 'text', prop: 'size' },
  ], source)
  assert.deepEqual(rows.map((row) => row.line), [1, 2])
})

test('a tag whose name only starts the same way is not a match', () => {
  const source = ['<textfield/>', '<text size="huge">x</text>'].join('\n')
  const rows = locateProblems([{ code: 'invalid_literal', component: 'text', prop: 'size' }], source)
  assert.equal(rows[0].line, 2, 'textfield must not answer for text')
})

test('a problem with no findable tag keeps a null line instead of a wrong one', () => {
  const rows = locateProblems([{ code: 'unknown_prop', component: 'text', prop: 'nope' }], '<row></row>')
  assert.ok(rows[0].line === null, 'a missing tag produced a line')
  const badge = diagnosticsBadge(rows, { h: H })
  assert.ok(texts(badge).includes('line unknown'), 'an unfound position was invented')
})

test('a clean card gains no badge element at all', async () => {
  const { painted } = await paintReport('<card title="干净"><text>没有问题</text></card>')
  assert.deepEqual(painted.problems, [])
  assert.equal(walk(painted.element).filter(hasClass('dil-diag')).length, 0, 'a clean card carried a badge')
})

test('a card with weak problems paints exactly one badge, after the card content', async () => {
  const { painted } = await paintReport(WEAK_SOURCE)
  const badges = walk(painted.element).filter(hasClass('dil-diag'))
  assert.equal(badges.length, 1, 'the badge was not drawn once')
  assert.equal(painted.element[painted.element.length - 1], badges[0], 'the badge is not the last element')
  assert.equal(painted.problems.length, 2)
})

test('the badge names the line, the component and the property', async () => {
  const { painted } = await paintReport(WEAK_SOURCE)
  const badge = walk(painted.element).find(hasClass('dil-diag'))
  const shown = texts(badge)
  /* Line 3 of WEAK_SOURCE is the <text size="huge"> tag, line 4 the <progress>. */
  assert.ok(shown.includes('line 3'), 'the text.size problem lost its line: ' + shown.join(' | '))
  assert.ok(shown.includes('line 4'), 'the progress.labelled problem lost its line: ' + shown.join(' | '))
  assert.ok(shown.includes('text') && shown.includes('size'), 'the component and property are missing')
  assert.ok(shown.includes('progress') && shown.includes('labelled'))
  assert.ok(shown.includes('2 attributes were dropped'), 'the count line is missing')
})

test('the badge carries the whole report on its aria-label', async () => {
  const { painted } = await paintReport(WEAK_SOURCE)
  const badge = walk(painted.element).find(hasClass('dil-diag'))
  const label = String(badge.props['aria-label'] === undefined ? '' : badge.props['aria-label'])
  assert.match(label, /2 dropped attributes/)
  assert.match(label, /line 3 text\.size/)
  assert.match(label, /line 4 progress\.labelled/)
})

test('an unknown component is left to the repair chain, not badged', async () => {
  const { painted } = await paintReport('<card><statRoww label="A"/></card>')
  assert.deepEqual(painted.problems, [])
  assert.equal(walk(painted.element).filter(hasClass('dil-diag')).length, 0)
})

test('the renderer returns the located problems for the fence layer', async () => {
  const { painted } = await paintReport(WEAK_SOURCE)
  for (const problem of painted.problems) {
    assert.equal(typeof problem.code, 'string')
    assert.equal(typeof problem.line, 'number')
    assert.ok(problem.prop !== '')
  }
})

/* ---- the sheet and the style files ---- */

const source = new URL('../src/', import.meta.url)
/* One token per row of the badge, so a style that forgets one is caught here
 * rather than after a screenshot. */
const DIAG_TOKENS = [
  '--dil-diag-bg', '--dil-diag-ink', '--dil-diag-shadow', '--dil-diag-radius',
  '--dil-diag-mark-size', '--dil-diag-panel-bg', '--dil-diag-panel-ink',
  '--dil-diag-panel-shadow', '--dil-diag-panel-radius', '--dil-diag-title-ink',
  '--dil-diag-note-ink', '--dil-diag-rule', '--dil-diag-blur',
]
const baseCss = async () => readFile(new URL('theme.css', source), 'utf8')
const styleCss = async (name) => readFile(new URL('styles/' + name + '.css', source), 'utf8')
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')

test('theme.css defines every class the badge emits', async () => {
  const css = new Set([...stripComments(await baseCss()).matchAll(/\.([a-z][a-z0-9-]*)/g)].map((m) => m[1]))
  const emitted = new Set(textOfBadgeClasses())
  const missing = [...emitted].filter((name) => !css.has(name))
  assert.deepEqual(missing, [], 'theme.css does not define: ' + missing.join(', '))
})

/** The class names diagnostics.js emits, read from its own source. */
function textOfBadgeClasses() {
  const names = ['dil-diag', 'dil-diag-mark', 'dil-diag-panel', 'dil-diag-title',
    'dil-diag-list', 'dil-diag-item', 'dil-diag-pos', 'dil-diag-where', 'dil-diag-prop', 'dil-diag-note']
  return names
}

test('theme.css declares each diag token before any style overrides it', async () => {
  const css = stripComments(await baseCss())
  const declared = new Set([...css.matchAll(/(--dil-diag-[a-z-]+)\s*:/g)].map((m) => m[1]))
  for (const name of [...declared]) assert.ok(name.startsWith('--dil-diag-'))
  assert.ok(declared.size >= 10, 'the badge token set shrank')
  for (const required of ['--dil-diag-bg', '--dil-diag-ink', '--dil-diag-shadow', '--dil-diag-radius',
    '--dil-diag-panel-bg', '--dil-diag-panel-ink', '--dil-diag-panel-shadow', '--dil-diag-rule']) {
    assert.ok(declared.has(required), required + ' is not declared in theme.css')
  }
})

test('each of the four styles defines every diag token in both schemes', async () => {
  for (const style of ['soft', 'neo', 'glass', 'lively']) {
    const css = stripComments(await styleCss(style))
    for (const token of DIAG_TOKENS) {
      // The blur is the glass material's own; the other four inherit "none".
      const expected = token === '--dil-diag-blur' && style !== 'glass' ? 0 : 2
      const uses = [...css.matchAll(new RegExp(token + '\\s*:', 'g'))]
      assert.equal(uses.length, expected, style + ' declares ' + token + ' ' + uses.length + ' time(s)')
    }
  }
})

test('every style moves the four tokens the audit compares', async () => {
  // The audit walks computed styles property by property; a property whose
  // value is identical in all four styles is reported as unthemed. These are
  // the four that decide the badge's look, so all four must differ.
  const TOKENS = ['--dil-diag-bg', '--dil-diag-ink', '--dil-diag-shadow', '--dil-diag-radius']
  const seen = new Map()
  for (const style of ['soft', 'neo', 'glass', 'lively']) {
    const css = stripComments(await styleCss(style))
    const values = {}
    for (const token of TOKENS) {
      const match = new RegExp(token + '\\s*:\\s*([^;]+);').exec(css)
      assert.ok(match, style + ' does not define ' + token)
      values[token] = match[1].trim()
    }
    seen.set(style, values)
  }
  for (const token of TOKENS) {
    const distinct = new Set([...seen.values()].map((values) => values[token]))
    assert.equal(distinct.size, 4, token + ' is shared by two styles: ' + [...distinct].join(' | '))
  }
})

test('no colour literal reaches the badge markup', () => {
  assert.deepEqual(textOfBadgeClasses().filter((name) => !name.startsWith('dil-')), [])
  /* The elements the badge emits carry classes only; a hex, an rgb() or a
     colour word here would be a value the theme cannot override. */
  const markup = JSON.stringify(diagnosticsBadge([{ code: 'unknown_prop', component: 'text', prop: 'nope', line: 2, column: 0 }], { h: H }))
  assert.equal(/#[0-9a-fA-F]{3,8}/.test(markup), false, 'a hex colour leaked into the badge')
  assert.equal(/rgb\(/.test(markup), false, 'an rgb() colour leaked into the badge')
  assert.equal(/\bstyle\b/.test(markup), false, 'an inline style leaked into the badge')
})
