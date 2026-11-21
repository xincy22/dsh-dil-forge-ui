#!/usr/bin/env node
/**
 * Flatten the core modules into one script scope.
 *
 * The runtime must not run in the page: it evaluates model-written code, and a
 * page has cookies, tokens and the DOM. The Worker gets the runtime as text,
 * assembled from the very modules the CLI and the tests use, so one behaviour
 * serves every surface.
 *
 * Flattening is a few regular expressions rather than a bundler, because the
 * modules are written to a narrow convention: single-line imports with no side
 * effects, and `export` only on declarations. A module is either one file
 * (`scan.js`) or a directory whose entry is `index.js`; a directory is walked
 * depth first, so every part lands in scope before the module that imports it,
 * and one shared `seen` set keeps a part that two modules import from being
 * emitted twice.
 */
import { access, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

/** The file that holds one module: `<name>.js`, or `<name>/index.js`. */
export async function moduleEntry(base) {
  const flat = base + '.js'
  try {
    await access(flat)
    return flat
  } catch {
    return resolve(base, 'index.js')
  }
}

/** Relative imports of one file, as absolute paths. */
export function localImports(source, file) {
  const out = []
  const pattern = /^[ \t]*(?:import|export)[^\n]*?from\s+'(\.\/[^']+)'/gm
  let match
  while ((match = pattern.exec(source)) !== null) out.push(resolve(dirname(file), match[1]))
  return out
}

/** One module file as a fragment that can join one function scope. */
export function flatten(source, file) {
  if (/^\s*export\s+default\b/m.test(source)) throw new Error(file + ': export default is not supported')
  return source
    .replace(/^[ \t]*import\b[^\n]*\n/gm, '')
    .replace(/^[ \t]*export\s*\{[^}]*\}\s*(from[^\n]*)?;?[ \t]*\n/gm, '')
    .replace(/^[ \t]*export\s+(?=(const|let|var|function|class|async)\b)/gm, '')
}

/**
 * Every module on the import graph of `base`, dependencies first, in one
 * shared list. `state.seen` survives across calls, so the caller can assemble
 * several module trees without emitting a shared part twice.
 *
 * @returns the fragments this call added, as `[[label, source], …]`.
 */
export async function moduleFragments(base, state = { seen: new Set(), out: [] }) {
  const start = state.out.length
  if (state.entryDir === undefined) state.entryDir = resolve(base)

  const visit = async (file) => {
    const real = resolve(file)
    if (state.seen.has(real)) return
    state.seen.add(real)
    let source
    try {
      source = await readFile(real, 'utf8')
    } catch {
      // A relative import that names no file is the module the entry itself
      // stands for: `./catalog.js` inside `catalog/index.js`. The directory
      // entry covers it, so the import contributes nothing new.
      if (real.startsWith(state.entryDir)) return
      throw new Error('missing module ' + file)
    }
    for (const dependency of localImports(source, real)) await visit(dependency)
    const parts = real.replace(/\\/g, '/').split('/')
    state.out.push([parts.slice(-2).join('/'), flatten(source, real)])
  }

  await visit(await moduleEntry(base))
  return state.out.slice(start)
}

/** One module tree as a single fragment. */
export async function moduleSource(base, state) {
  const parts = await moduleFragments(base, state)
  return parts.map(([, source]) => source).join('\n;\n')
}
