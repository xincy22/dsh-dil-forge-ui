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

test('render emits a standalone page with the document structure', () => {
  const result = run(['render', path.join('spec', 'fixtures', 'markdown.dil')])
  assert.equal(result.code, 0)
  assert.match(result.stdout, /^<!doctype html>/)
  assert.match(result.stdout, /<ul class="dil-list">/)
  assert.match(result.stdout, /<blockquote class="dil-quote">/)
  assert.match(result.stdout, /<pre class="dil-codeblock"/)
  assert.match(result.stdout, /<\/html>/)
})

test('render keeps LaTeX as TeX source inside a code element', () => {
  const inline = run(['render', path.join('spec', 'fixtures', 'latex-inline.dil')])
  assert.equal(inline.code, 0)
  // An inline formula stays in the text run, wrapped in a code element.
  assert.match(inline.stdout, /<code class="dil-tex">/)
  assert.match(inline.stdout, /\\frac|\\sqrt|\\times|\\pi|e = mc/, 'the TeX source is printed, not typeset')
  const display = run(['render', path.join('spec', 'fixtures', 'latex-display.dil')])
  assert.equal(display.code, 0)
  assert.match(display.stdout, /<div class="dil-math"><code class="dil-tex">/)
})

test('render keeps bound state and its initial value', () => {
  const result = run(['render', path.join('spec', 'fixtures', 'state.dil')])
  assert.equal(result.code, 0)
  assert.match(result.stdout, /<input type="range" disabled min="1" max="20" value="8">/)
  assert.match(result.stdout, /<span>Monthly<\/span> <strong>8.166/)
})

test('render expands a composite into catalog components', () => {
  const result = run(['render', path.join('spec', 'fixtures', 'composite.dil')])
  assert.equal(result.code, 0)
  assert.match(result.stdout, /<div class="dil-stat">/)
  assert.match(result.stdout, /<div class="dil-option">/)
})

test('render --out writes a file and leaves the repository clean', (t) => {
  const dir = withTempDir(t)
  const target = path.join(dir, 'page.html')
  const result = run(['render', path.join('spec', 'fixtures', 'basic.dil'), '--out', target])
  assert.equal(result.code, 0)
  assert.match(result.stdout, /wrote/)
  const page = fs.readFileSync(target, 'utf8')
  assert.match(page, /Team plan/)
  assert.match(page, /<strong class="dil-bold">/)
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