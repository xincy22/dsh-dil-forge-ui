#!/usr/bin/env node
/**
 * dil - the command line entry.
 *
 * Every subcommand owns its own flags and returns an exit code (0 pass, 1 fail,
 * 2 usage), so this file only routes. Nothing DIL-specific lives here: a
 * subcommand that also compiled would be a second place to keep correct.
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { COMPONENTS, catalogText, scaleTable } from 'dil-core'
import { runCheck } from './check.js'
import { runFixtures } from './fixtures.js'
import { runRender } from './render.js'

const USAGE = [
  'dil <command> [options]',
  '',
  'commands:',
  '  check <file.dil|->          compile one document and report diagnostics',
  '    --json                    machine-readable output',
  '    --code                    also print the generated program',
  '  fixtures [name]             compare spec/fixtures/*.dil with their .json',
  '    --dir <path>              where the samples live',
  '    --json                    machine-readable output',
  '    --quiet                   print only the tally',
  '  render <file.dil|->         compile and emit a static HTML page',
  '    --out <path>, -o <path>   write there (--html is the same option)',
  '    --title <text>            override the HTML document title',
  '  spec                        print the component catalog',
  '    --text                    prompt text instead of JSON',
  '    --out <path>              write there',
  '    --help                    this list',
  '',
  'exit codes: 0 pass, 1 fail, 2 usage error',
].join('\n')

/** A usage problem: reported on stderr, exits 2, never a compile failure. */
function usageError(command, message) {
  process.stderr.write('dil ' + command + ': ' + message + '\n')
  return 2
}

/** One property descriptor, flattened for the catalog dump. */
function describeProp(spec) {
  const described = { type: spec.t, description: spec.description }
  if (spec.t === 'enum') return { ...described, values: spec.values }
  if (spec.t === 'token') return { ...described, scale: spec.scale, valueType: spec.valueType }
  if (spec.t === 'array') return { ...described, item: (spec.item && spec.item.t) || 'any' }
  if (spec.min !== undefined) described.min = spec.min
  if (spec.max !== undefined) described.max = spec.max
  return described
}

/** The catalog as data, for hosts that generate prompts or docs from it. */
export function catalogDocument() {
  return {
    package: 'dil-core',
    components: Object.entries(COMPONENTS).map(([name, entry]) => ({
      name: name,
      doc: entry.doc,
      children: entry.children,
      composite: entry.composite === true,
      props: Object.entries(entry.props).map(([prop, spec]) => ({ name: prop, ...describeProp(spec) })),
    })),
    tokens: {
      space: scaleTable('space'),
      radius: scaleTable('radius'),
      size: scaleTable('size'),
      weight: scaleTable('weight'),
    },
  }
}

/** Print the component catalog; the catalog is never restated here, only shaped. */
export function runSpec(argv) {
  const options = { text: false, out: null }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--text') options.text = true
    else if (arg === '--out') {
      const next = argv[i + 1]
      if (next === undefined) return usageError('spec', '--out needs a path')
      options.out = next
      i += 1
    } else if (arg.startsWith('--out=')) options.out = arg.slice('--out='.length)
    else if (arg === '--help' || arg === '-h') {
      process.stdout.write('usage: dil spec [--text] [--out <path>]\n')
      return 0
    } else return usageError('spec', 'unknown argument ' + arg)
  }

  const output = options.text ? catalogText('full') + '\n' : JSON.stringify(catalogDocument(), null, 2) + '\n'
  if (options.out === null) {
    process.stdout.write(output)
    return 0
  }
  const target = path.resolve(options.out)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, output)
  process.stdout.write('wrote ' + options.out + ' (' + output.length + ' bytes)\n')
  return 0
}

const COMMANDS = new Map([
  ['check', runCheck],
  ['fixtures', runFixtures],
  ['render', runRender],
  ['spec', runSpec],
])

function dispatch(argv) {
  const command = argv[0]
  const rest = argv.slice(1)
  if (command === undefined) {
    process.stderr.write(USAGE + '\n')
    return 2
  }
  if (command === 'help' || command === '--help' || command === '-h') {
    process.stdout.write(USAGE + '\n')
    return 0
  }
  const run = COMMANDS.get(command)
  if (run === undefined) {
    process.stderr.write('dil: unknown command "' + command + '"\n' + USAGE + '\n')
    return 2
  }
  return run(rest)
}

let exitCode = 0
try {
  exitCode = dispatch(process.argv.slice(2))
} catch (error) {
  process.stderr.write('dil: ' + (error && error.message ? error.message : String(error)) + '\n')
  exitCode = 1
}
process.exitCode = exitCode
