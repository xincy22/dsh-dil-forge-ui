/**
 * dil fixtures - run the spec/fixtures samples against the compiler.
 *
 * The comparison lives here once. spec/README.md documents the .json fields and
 * ships a throwaway one-liner with the same behaviour, so a second copy - in a
 * test, in CI, or in the plugin - would drift from this one and quietly weaken
 * the contract. Everything else calls runFixtures.
 *
 * Comparison follows the documented baseline: only named stats counters are
 * compared, diagnostics are compared in full and in order, and the two
 * containment lists must be found somewhere in the constants table / program.
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { compileDil } from 'dil-core'

const USAGE = 'usage: dil fixtures [name] [--dir <path>] [--quiet] [--json]'

const KNOWN_FIELDS = new Set(['stats', 'diagnostics', 'constantsContains', 'codeContains'])

/** Structural equality that ignores key order; key order is not part of the contract. */
export function deepEqual(left, right) {
  if (left === right) return true
  if (typeof left !== typeof right) return false
  if (left === null || right === null || typeof left !== 'object') return false
  if (Array.isArray(left) !== Array.isArray(right)) return false
  if (Array.isArray(left)) {
    if (left.length !== right.length) return false
    return left.every((item, index) => deepEqual(item, right[index]))
  }
  const leftKeys = Object.keys(left).sort()
  const rightKeys = Object.keys(right).sort()
  if (leftKeys.length !== rightKeys.length || leftKeys.some((key, index) => key !== rightKeys[index])) return false
  return leftKeys.every((key) => deepEqual(left[key], right[key]))
}

/** One short description of a value, for a difference line. */
function show(value) {
  if (typeof value === 'string') return JSON.stringify(value)
  return JSON.stringify(value === undefined ? null : value)
}

/**
 * Compare one compiled result with one expectation object.
 *
 * @returns {{ differences: string[] }}; empty means the fixture passed.
 */
export function compareFixture(result, expected) {
  const differences = []
  const unknownFields = Object.keys(expected).filter((field) => !KNOWN_FIELDS.has(field))
  if (unknownFields.length > 0) differences.push('unknown expectation field(s): ' + unknownFields.join(', '))

  for (const [counter, want] of Object.entries(expected.stats || {})) {
    if (!Object.prototype.hasOwnProperty.call(result.stats, counter)) {
      differences.push('stats.' + counter + ' is not a compile counter')
      continue
    }
    const got = result.stats[counter]
    if (got !== want) differences.push('stats.' + counter + ' expected ' + want + ' got ' + got)
  }

  if (expected.diagnostics !== undefined && !deepEqual(expected.diagnostics, result.diagnostics)) {
    differences.push('diagnostics expected ' + show(expected.diagnostics) + ' got ' + show(result.diagnostics))
  }

  for (const needle of expected.constantsContains || []) {
    const found = Object.values(result.constants).some((value) => value.includes(needle))
    if (!found) differences.push('constantsContains missing ' + show(needle))
  }

  for (const needle of expected.codeContains || []) {
    if (!result.code.includes(needle)) differences.push('codeContains missing ' + show(needle))
  }

  return { differences: differences }
}

/** One fixture's reported state, as printed on its line. */
function summaryOf(result) {
  return [
    'nodes=' + result.stats.nodes,
    'constants=' + result.stats.constants,
    'statements=' + result.stats.statements,
    'math=' + result.stats.math,
    'diagnostics=' + (result.diagnostics.length === 0 ? 'none' : result.diagnostics.map((entry) => entry.code).join(',')),
  ].join(' ')
}

/** Compare one sample file pair and describe the outcome. */
export function checkFixture(dir, base) {
  const sourcePath = path.join(dir, base + '.dil')
  const expectedPath = path.join(dir, base + '.json')
  if (!fs.existsSync(expectedPath)) {
    return { name: base, ok: false, source: sourcePath, expected: expectedPath, differences: ['missing expectation file ' + base + '.json'], stats: null }
  }
  let expected
  try {
    expected = JSON.parse(fs.readFileSync(expectedPath, 'utf8'))
  } catch (error) {
    return { name: base, ok: false, source: sourcePath, expected: expectedPath, differences: ['unreadable expectation ' + base + '.json: ' + error.message], stats: null }
  }
  const result = compileDil(fs.readFileSync(sourcePath, 'utf8'))
  const { differences } = compareFixture(result, expected)
  return { name: base, ok: differences.length === 0, source: sourcePath, expected: expectedPath, differences: differences, stats: result.stats, summary: summaryOf(result) }
}

/** Every sample in the directory, in name order, plus stray expectation files. */
export function checkDirectory(dir) {
  const names = fs.readdirSync(dir)
  const samples = names.filter((name) => name.endsWith('.dil')).map((name) => name.slice(0, -4))
  const orphans = names
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -5))
    .filter((base) => !samples.includes(base))
  return {
    samples: samples,
    results: samples.map((base) => checkFixture(dir, base)),
    orphans: orphans,
  }
}

/** Run dil fixtures; returns the process exit code. */
export function runFixtures(argv, io = { stdout: process.stdout, stderr: process.stderr }) {
  const options = { dir: 'spec/fixtures', json: false, quiet: false, only: null }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--json') options.json = true
    else if (arg === '--quiet') options.quiet = true
    else if (arg === '--dir') {
      const next = argv[i + 1]
      if (next === undefined) {
        io.stderr.write('dil fixtures: --dir needs a path\n' + USAGE + '\n')
        return 2
      }
      options.dir = next
      i += 1
    } else if (arg.startsWith('--dir=')) options.dir = arg.slice('--dir='.length)
    else if (arg === '--help' || arg === '-h') {
      io.stdout.write(USAGE + '\n')
      return 0
    } else if (arg.startsWith('-')) {
      io.stderr.write('dil fixtures: unknown option ' + arg + '\n' + USAGE + '\n')
      return 2
    } else {
      // A bare word names one sample, so a single failing case can be rerun
      // without copying its files into a directory of its own.
      options.only = arg.endsWith('.dil') ? arg.slice(0, -4) : arg
    }
  }

  let listing
  try {
    listing = checkDirectory(options.dir)
  } catch (error) {
    io.stderr.write('dil fixtures: ' + error.message + '\n')
    return 2
  }

  if (options.only !== null) {
    const chosen = listing.results.find((entry) => entry.name === options.only)
    if (chosen === undefined) {
      io.stderr.write('dil fixtures: no sample named "' + options.only + '" in ' + options.dir + '\n')
      return 2
    }
    listing = { samples: [chosen.name], results: [chosen], orphans: [] }
  }

  const failed = listing.results.filter((entry) => !entry.ok).length + listing.orphans.length
  const total = listing.results.length + listing.orphans.length
  // A passing run in a loop only needs the tally; a failing one always prints
  // the differences, because that is the reason the command exists.
  const quiet = options.quiet && failed === 0

  if (options.json) {
    io.stdout.write(JSON.stringify({
      dir: options.dir,
      ok: failed === 0,
      total: total,
      failed: failed,
      samples: listing.results.map((entry) => ({
        name: entry.name,
        ok: entry.ok,
        summary: entry.summary || null,
        differences: entry.differences,
      })),
      orphans: listing.orphans,
    }, null, 2) + '\n')
    return failed === 0 ? 0 : 1
  }

  if (total === 0) {
    io.stderr.write('dil fixtures: no .dil samples in ' + options.dir + '\n')
    return 1
  }

  const width = Math.max(8, ...listing.results.map((entry) => entry.name.length))
  const lines = []
  if (!quiet) {
    for (const entry of listing.results) {
      const label = entry.name.padEnd(width)
      lines.push(label + (entry.ok ? '  ok    ' : '  FAIL  ') + (entry.ok ? entry.summary : entry.differences.join(' ; ')))
    }
    for (const base of listing.orphans) lines.push(base.padEnd(width) + '  FAIL  no .dil source for ' + base + '.json')
    lines.push('')
  }
  lines.push((total - failed) + '/' + total + ' fixtures passed in ' + options.dir)
  io.stdout.write(lines.join('\n') + '\n')
  return failed === 0 ? 0 : 1
}
