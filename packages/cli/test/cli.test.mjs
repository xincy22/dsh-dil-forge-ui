/**
 * CLI tests, run with: node --test packages/cli/test/cli.test.mjs
 *
 * The fixture comparison itself is not re-tested against hand-written
 * expectations here: that would be a second copy of the contract. The tests
 * drive the subcommands end to end against the real spec/fixtures directory,
 * and only use small in-memory sources where a case must fail on purpose.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const packageRoot = path.dirname(here)
const workspaceRoot = path.dirname(path.dirname(packageRoot))
const main = path.join(packageRoot, 'src', 'main.js')
const fixturesDir = path.join(workspaceRoot, 'spec', 'fixtures')

/** Run the CLI as a separate process, the way a user would. */
function run(args, options = {}) {
  const result = spawnSync(process.execPath, [main, ...args], {
    cwd: options.cwd || workspaceRoot,
    encoding: 'utf8',
    input: options.input === undefined ? '' : options.input,
  })
  return { code: result.status, stdout: result.stdout || '', stderr: result.stderr || '' }
}

/** A scratch directory that is removed even when the assertion fails. */
function withTempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dil-cli-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('check accepts a clean document and exits 0', () => {
  const result = run(['check', path.join('spec', 'fixtures', 'basic.dil')])
  assert.equal(result.code, 0)
  assert.ok(result.stdout.includes(path.join('spec', 'fixtures', 'basic.dil')), 'the checked path is reported')
  assert.match(result.stdout, /ok: 3 nodes, 4 constants/)
})

test('check exits 1 and names the diagnostics on a dirty document', () => {
  const result = run(['check', path.join('spec', 'fixtures', 'invalid.dil')])
  assert.equal(result.code, 1)
  assert.match(result.stdout, /failed/)
  assert.match(result.stdout, /unknown_component component=mystery/)
  assert.match(result.stdout, /unknown_prop component=stat prop=color/)
})

test('check --json is machine readable and keeps ok in step with diagnostics', () => {
  const result = run(['check', path.join('spec', 'fixtures', 'partial.dil'), '--json'])
  assert.equal(result.code, 1)
  const payload = JSON.parse(result.stdout)
  assert.equal(payload.ok, false)
  assert.equal(payload.stats.nodes, 4)
  assert.ok(payload.diagnostics.length >= 2)
  assert.equal(payload.code, undefined)
  assert.ok(!result.stdout.includes('\u001b'), 'no terminal colour codes in machine output')
})

test('check reads a document from stdin when the input is a dash', () => {
  const result = run(['check', '-'], { input: '# Title\n\nA clean paragraph.\n' })
  assert.equal(result.code, 0)
  assert.match(result.stdout, /<stdin>/)
})

test('check rejects a missing input and an unknown option with exit code 2', () => {
  const missing = run(['check'])
  assert.equal(missing.code, 2)
  assert.match(missing.stderr, /usage/)
  const unknown = run(['check', path.join('spec', 'fixtures', 'basic.dil'), '--nope'])
  assert.equal(unknown.code, 2)
  assert.match(unknown.stderr, /unknown option --nope/)
})

test('fixtures passes the whole spec directory with exit code 0', () => {
  const result = run(['fixtures', '--dir', 'spec/fixtures'])
  assert.equal(result.code, 0)
  assert.match(result.stdout, /8\/8 fixtures passed/)
  assert.doesNotMatch(result.stdout, /FAIL/)
})

test('fixtures reports each sample with its counters and diagnostics', () => {
  const result = run(['fixtures', '--dir', 'spec/fixtures'])
  assert.match(result.stdout, /basic .*nodes=3 constants=4 statements=0 math=0 diagnostics=none/)
  assert.match(result.stdout, /invalid .*diagnostics=unknown_component,invalid_literal,unknown_prop/)
  assert.match(result.stdout, /state .*statements=4/)
})

test('fixtures exits 1 and shows the expected and actual values when a sample drifts', (t) => {
  const dir = withTempDir(t)
  const source = path.join(fixturesDir, 'basic.dil')
  fs.copyFileSync(source, path.join(dir, 'drifted.dil'))
  fs.writeFileSync(path.join(dir, 'drifted.json'), JSON.stringify({
    stats: { nodes: 3, math: 1 },
    diagnostics: [],
    constantsContains: ['Team plan'],
    codeContains: ['__dil.jsx("title", { size: "lg" }'],
  }, null, 2))
  const result = run(['fixtures', '--dir', dir])
  assert.equal(result.code, 1)
  assert.match(result.stdout, /FAIL/)
  assert.match(result.stdout, /stats\.math expected 1 got 0/)
  assert.match(result.stdout, /codeContains missing/)
  assert.match(result.stdout, /0\/1 fixtures passed/)
})

test('fixtures flags an expectation file that has no sample next to it', (t) => {
  const dir = withTempDir(t)
  fs.copyFileSync(path.join(fixturesDir, 'basic.dil'), path.join(dir, 'only.dil'))
  fs.writeFileSync(path.join(dir, 'only.json'), '{}')
  fs.writeFileSync(path.join(dir, 'orphan.json'), '{}')
  const result = run(['fixtures', '--dir', dir])
  assert.equal(result.code, 1)
  assert.match(result.stdout, /orphan\.json/)
  assert.match(result.stdout, /1\/2 fixtures passed/)
})

test('fixtures rejects a directory that does not exist with exit code 2', () => {
  const result = run(['fixtures', '--dir', 'spec/nope'])
  assert.equal(result.code, 2)
  assert.match(result.stderr, /ENOENT/)
})

test('render emits a standalone page painted by core/render', () => {
  const result = run(['render', path.join('spec', 'fixtures', 'markdown.dil')])
  assert.equal(result.code, 0)
  assert.match(result.stdout, /^<!doctype html>/)
  assert.match(result.stdout.match(/<body[^>]*>/)?.[0] || '', /data-dil-style="neo"/)
  assert.match(result.stdout, /<\/html>/)
  const body = result.stdout.split('</head>')[1]
  assert.match(body, /<h3 class="dil-el dil-title dil-size-2xl">Checklist<\/h3>/)
  assert.match(body, /<ul class="dil-el dil-list">/)
  assert.match(body, /<blockquote class="dil-el dil-quote">/)
  assert.match(body, /<figure class="dil-el dil-codeblock">/)
  // A token class can only come from core/render; the CLI owns no component DOM.
  assert.doesNotMatch(body, /class="[^"]*\bdil-(control|unknown|tex)\b/)
})

test('render keeps prose in one inline run without moving punctuation', () => {
  const result = run(['render', '-'], {
    input: 'Compare **bold and *italic* text**, \\(\\frac{x}{y} < z\\), `<file>` and [details](#x&y): ${"<ok>"}.',
  })
  assert.equal(result.code, 0)
  assert.equal(result.stderr, '')
  const body = result.stdout.split('</head>')[1]
  assert.equal(body.match(/<p class="dil-el dil-text dil-size-md">([\s\S]*?)<\/p>/)?.[1],
    'Compare <strong class="dil-el dil-bold">bold and <em class="dil-el dil-italic">italic</em> text</strong>, ' +
    '<span class="dil-el dil-inline-math" style="display: inline-block">\\frac{x}{y} &lt; z</span>, ' +
    '<code class="dil-el dil-code">&lt;file&gt;</code> and ' +
    '<a class="dil-el dil-link" href="#x&amp;y">details</a>: &lt;ok&gt;.')
})

test('render keeps prices and inline punctuation adjacent in titles, items and quotes', () => {
  const result = run(['render', '-'], {
    input: [
      '{@body const annual = 2784}',
      '<title>${annual} / 年</title>',
      '',
      '- **Total**: $29.',
      '',
      '> *Note*: $29.',
    ].join('\n'),
  })
  assert.equal(result.code, 0)
  assert.equal(result.stderr, '')
  const body = result.stdout.split('</head>')[1]
  assert.match(body, /<h3 class="dil-el dil-title dil-size-2xl">\$2784 \/ 年<\/h3>/)
  assert.match(body, /<li class="dil-el dil-item"><strong class="dil-el dil-bold">Total<\/strong>: \$29\.<\/li>/)
  assert.match(body, /<blockquote class="dil-el dil-quote"><em class="dil-el dil-italic">Note<\/em>: \$29\.<\/blockquote>/)
})

test('render preserves explicit newlines and spaces in text values', () => {
  const result = run(['render', '-'], {
    input: '<text>{"First  line\\n\\nSecond "}<bold>line</bold>{"  ends."}</text>',
  })
  assert.equal(result.code, 0)
  assert.equal(result.stderr, '')
  const body = result.stdout.split('</head>')[1]
  assert.equal(body.match(/<p class="dil-el dil-text dil-size-md">([\s\S]*?)<\/p>/)?.[1],
    'First  line\n\nSecond <strong class="dil-el dil-bold">line</strong>  ends.')
})

test('render keeps TeX source in the core math element', () => {
  const inline = run(['render', path.join('spec', 'fixtures', 'latex-inline.dil')])
  assert.equal(inline.code, 0)
  // core/render draws math as a span; the CLI prints the source it receives.
  assert.match(inline.stdout, /<span class="dil-el dil-inline-math" style="display: inline-block">/)
  assert.match(inline.stdout, /\\frac|\\sqrt|\\times|\\pi|e = mc/, 'the TeX source is printed, not typeset')
  const display = run(['render', '-'], { input: '<math value="E = mc^2" display={true}/>' })
  assert.equal(display.code, 0)
  assert.match(display.stdout, /<span class="dil-el dil-math" style="display: block">E = mc\^2<\/span>/)
})

test('render keeps bound state and its initial value', () => {
  const result = run(['render', path.join('spec', 'fixtures', 'state.dil')])
  assert.equal(result.code, 0)
  const body = result.stdout.split('</head>')[1]
  const input = body.match(/<input[^>]*type="range"[^>]*>/)?.[0] || ''
  assert.match(input, /\bdisabled\b/)
  assert.match(input, /\bmin="1"/)
  assert.match(input, /\bmax="20"/)
  assert.match(input, /\bvalue="8"/)
  assert.match(body, /<strong class="dil-el dil-slider-value">8<\/strong>/)
  assert.match(body, /<strong class="dil-el dil-stat-number">8\.166666666666666<\/strong>/)
})

test('render uses shared slider markup and keeps it static', () => {
  const result = run(['render', '-'], {
    input: '<slider label="Volume & level" min={-20} max={0} step={2} value={-4} unit=" dB" onChange={() => 1}/>',
  })
  assert.equal(result.code, 0)
  assert.equal(result.stderr, '')
  const body = result.stdout.split('</head>')[1]
  assert.match(body, /<label class="dil-el dil-slider"><span class="dil-el dil-slider-head"><span>Volume &amp; level<\/span><strong class="dil-el dil-slider-value">-4 dB<\/strong><\/span><input[^>]*><\/label>/)
  const input = body.match(/<input[^>]*>/)?.[0] || ''
  for (const attr of ['class="dil-el dil-range"', 'type="range"', 'disabled', 'min="-20"', 'max="0"', 'step="2"', 'value="-4"', 'style="--dil-range-progress: 80%"']) {
    assert.ok(input.includes(' ' + attr), attr)
  }
  assert.doesNotMatch(result.stdout, /<script\b/i)
  assert.doesNotMatch(body, /\son\w+\s*=/i)
})

test('render takes all 13 slider boundary cases from core/render', () => {
  const cases = [
    // props | readout | progress | value attribute (core owns every number)
    ['min={0} max={10} step={2} value={3}', '3 dB', 30, '3'],
    ['min={0} max={1} value={0.5}', '0.5 dB', 50, '0.5'],
    ['min={0} max={10} step={4} value={10}', '10 dB', 100, '10'],
    ['min={-10} max={0} step={4} value={-8}', '-8 dB', 20, '-8'],
    ['min={0.1} max={0.5} step={0.1} value={0.15}', '0.15 dB', 12.5, '0.15'],
    ['min={0} max={10} step={0} value={2.5}', '2.5 dB', 25, '2.5'],
    ['max={10} value={0.5}', '0.5 dB', 5, '0.5'],
    ['max={10} step={3} value={11}', '11 dB', 100, '11'],
    ['max={12} step={4} value={-1}', '-1 dB', 0, '-1'],
    ['min={0} max={10} step={-2} value={2.5}', '2.5 dB', 25, '2.5'],
    ['max={0.2} step={1} value={0.4}', '0.4 dB', 100, '0.4'],
    ['min={-1e308} max={1e308} step={5e307} value={4e307}', 'Infinity dB', 0, '4e+307'],
    ['min={0} max={1} step={1e-300} value={0.73}', '0.73 dB', 73, '0.73'],
  ]
  const result = run(['render', '-'], {
    input: cases.map(([props]) => '<slider ' + props + ' unit=" dB"/>').join('\n'),
  })
  assert.equal(result.code, 0)
  assert.equal(result.stderr, '')
  const body = result.stdout.split('</head>')[1]
  const readouts = [...body.matchAll(/<strong class="dil-el dil-slider-value">([^<]*)<\/strong>/g)].map((match) => match[1])
  const inputs = [...body.matchAll(/<input[^>]*>/g)].map((match) => match[0])
  assert.equal(readouts.length, cases.length)
  assert.equal(inputs.length, cases.length)
  for (const [index, [props, readout, progress, value]] of cases.entries()) {
    const tag = inputs[index]
    assert.equal(readouts[index], readout, props)
    assert.match(tag, /\bdisabled\b/, props)
    assert.equal(tag.match(/\bvalue="([^"]*)"/)?.[1], value, props)
    assert.ok(Math.abs(Number(tag.match(/--dil-range-progress: ([^%]+)%/)?.[1]) - progress) < 1e-9, props + ' progress')
  }
  // step is data on the wire; core never re-snaps the value to its grid.
  assert.equal(inputs[5].match(/\bstep="([^"]*)"/)?.[1], '0')
  assert.equal(inputs[9].match(/\bstep="([^"]*)"/)?.[1], '-2')
})

test('render keeps core slider progress bounded for invalid and reverse values', () => {
  const cases = [
    ['min={0} max={0} value={0}', '0', 0, '0'],
    ['min={6} max={2} value={4}', '4', 0, '4'],
    ['min={-20} max={0} value={-42}', '-42', 0, '-42'],
    ['min={-20} max={0} value={5}', '5', 100, '5'],
    ['min={4} max={8}', '', 0, '0'],
    ['min={4} max={8} value={invalid}', '2; color: red', 0, '2; color: red'],
    ['min={4} max={8} value={1 / 0}', '0', 0, '0'],
    ['min={invalid} max={1 / 0} step={invalid} value={50}', '50', 0, '50'],
  ]
  const result = run(['render', '-'], {
    input: '{@body const invalid = "2; color: red"}\n' + cases.map(([props]) => '<slider ' + props + '/>').join('\n'),
  })
  assert.equal(result.code, 0)
  const body = result.stdout.split('</head>')[1]
  const readouts = [...body.matchAll(/<strong class="dil-el dil-slider-value">([^<]*)<\/strong>/g)].map((match) => match[1])
  const inputs = [...body.matchAll(/<input[^>]*>/g)].map((match) => match[0])
  assert.equal(inputs.length, cases.length)
  for (const [index, [props, readout, progress, value]] of cases.entries()) {
    const tag = inputs[index]
    assert.equal(readouts[index], readout, props)
    assert.match(tag, /\bdisabled\b/, props)
    assert.equal(tag.match(/\bvalue="([^"]*)"/)?.[1], value, props)
    assert.ok(Math.abs(Number(tag.match(/--dil-range-progress: ([^%]+)%/)?.[1]) - progress) < 1e-9, props + ' progress')
  }
  const last = inputs[7]
  assert.equal(last.match(/\bmin="([^"]*)"/)?.[1], '2; color: red')
  assert.equal(last.match(/\bmax="([^"]*)"/)?.[1], '0')
  assert.equal(last.match(/\bstep="([^"]*)"/)?.[1], '2; color: red')
  assert.doesNotMatch(body, /\son[a-z]+\s*=/i)
  assert.doesNotMatch(result.stdout, /<script\b/i)
})

test('render expands a composite into catalog components', () => {
  const result = run(['render', path.join('spec', 'fixtures', 'composite.dil')])
  assert.equal(result.code, 0)
  assert.match(result.stdout, /<div class="dil-el dil-stat">/)
  assert.match(result.stdout, /<button class="dil-el dil-option"[\s\S]*?>/)
})

test('render --out writes a file and leaves the repository clean', (t) => {
  const dir = withTempDir(t)
  const target = path.join(dir, 'page.html')
  const result = run(['render', path.join('spec', 'fixtures', 'basic.dil'), '--out', target])
  assert.equal(result.code, 0)
  assert.match(result.stdout, /wrote/)
  const page = fs.readFileSync(target, 'utf8')
  assert.match(page, /Team plan/)
  assert.match(page, /<h3 class="dil-el dil-title dil-size-2xl">Team plan<\/h3>/)
})

test('render refuses a missing output path and an unknown option with exit code 2', () => {
  const result = run(['render', path.join('spec', 'fixtures', 'basic.dil'), '--out'])
  assert.equal(result.code, 2)
  assert.match(result.stderr, /needs a path/)
  const unknown = run(['render', '--wat'])
  assert.equal(unknown.code, 2)
})

test('spec prints the catalog derived from dil-core', () => {
  const result = run(['spec'])
  assert.equal(result.code, 0)
  const payload = JSON.parse(result.stdout)
  assert.ok(payload.components.length >= 50)
  const stat = payload.components.find((entry) => entry.name === 'stat')
  assert.ok(stat, 'the catalog knows stat')
  assert.equal(stat.props.find((prop) => prop.name === 'trend').type, 'enum')
  assert.equal(payload.tokens.space['4'], 16)
})

test('an unknown command and no command are usage errors, not failures of a document', () => {
  const none = run([])
  assert.equal(none.code, 2)
  assert.match(none.stderr, /dil <command>/)
  const unknown = run(['frobnicate', 'x'])
  assert.equal(unknown.code, 2)
  assert.match(unknown.stderr, /unknown command "frobnicate"/)
})