/**
 * dil check - compile one document and report what the compiler kept and cut.
 *
 * Checking is the pipeline gate: it answers "is this DIL clean?" without
 * producing an artifact. It calls compileDil from the package entry and adds no
 * parsing of its own; a second compiler here would let the CLI and the plugin
 * disagree about what a document means.
 */
import fs from 'node:fs'
import process from 'node:process'
import { compileDil } from 'dil-core'

const USAGE = 'usage: dil check <file.dil|-> [--json] [--code]'

/** Compile one source text and normalise the result for reporting. */
export function checkSource(source) {
  const text = source === undefined || source === null ? '' : String(source)
  const { code, constants, diagnostics, stats } = compileDil(text)
  return { ok: diagnostics.length === 0, code: code, constants: constants, diagnostics: diagnostics, stats: stats }
}

/** One diagnostic as a single greppable line: code key=value ... */
export function formatDiagnostic(diagnostic) {
  const fields = Object.keys(diagnostic)
    .filter((key) => key !== 'code')
    .map((key) => {
      const value = diagnostic[key]
      const printed = typeof value === 'string' && !/\s/.test(value) ? value : JSON.stringify(value)
      return key + '=' + printed
    })
  return [diagnostic.code].concat(fields).join(' ')
}

/** The counters that describe a compile, on one line. */
export function formatStats(stats) {
  return [
    stats.nodes + ' nodes',
    stats.constants + ' constants',
    stats.statements + ' statements',
    stats.expressions + ' expressions',
    stats.math + ' math',
  ].join(', ')
}

function readInput(target) {
  if (target !== '-') return { label: target, text: fs.readFileSync(target, 'utf8') }
  // A terminal never closes stdin, so a bare read would hang the command.
  if (process.stdin.isTTY) throw new Error('stdin is a terminal; pass a file path or pipe the document in')
  return { label: '<stdin>', text: fs.readFileSync(0, 'utf8') }
}

/** Run dil check; returns the process exit code. */
export function runCheck(argv) {
  const options = { json: false, code: false, target: null }
  for (const arg of argv) {
    if (arg === '--json') options.json = true
    else if (arg === '--code') options.code = true
    else if (arg === '--help' || arg === '-h') {
      process.stdout.write(USAGE + '\n')
      return 0
    } else if (arg.startsWith('-') && arg !== '-') {
      process.stderr.write('dil check: unknown option ' + arg + '\n' + USAGE + '\n')
      return 2
    } else if (options.target !== null) {
      process.stderr.write('dil check: exactly one input is expected\n' + USAGE + '\n')
      return 2
    } else options.target = arg
  }
  if (options.target === null) {
    process.stderr.write(USAGE + '\n')
    return 2
  }

  let input
  try {
    input = readInput(options.target)
  } catch (error) {
    process.stderr.write('dil check: ' + error.message + '\n')
    return 2
  }

  let result
  try {
    result = checkSource(input.text)
  } catch (error) {
    process.stderr.write('dil check: ' + error.message + '\n')
    return 1
  }

  if (options.json) {
    const payload = { source: input.label, ok: result.ok, stats: result.stats, diagnostics: result.diagnostics }
    if (options.code) {
      payload.code = result.code
      payload.constants = result.constants
    }
    process.stdout.write(JSON.stringify(payload, null, 2) + '\n')
  } else {
    const lines = [input.label, '  ' + (result.ok ? 'ok' : 'failed') + ': ' + formatStats(result.stats)]
    if (result.diagnostics.length > 0) {
      lines.push('  ' + result.diagnostics.length + ' diagnostics')
      for (const diagnostic of result.diagnostics) lines.push('    - ' + formatDiagnostic(diagnostic))
    }
    if (options.code) lines.push('', '--- generated program ---', result.code)
    process.stdout.write(lines.join('\n') + '\n')
  }
  return result.ok ? 0 : 1
}
