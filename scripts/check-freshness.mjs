/**
 * Fail when the built bundle is older than its sources.
 *
 * Found by measurement, not by guess: the profile verifier noticed
 * lib/client.js was 99 seconds older than src/render/index.js and almost
 * measured a half-built plugin. No test would have caught that - the tests read
 * the sources, the profile reads the bundle, and nothing compared the two.
 *
 * Usage: node scripts/check-freshness.mjs
 */
import { readdir, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The newest mtime under a directory, in ms. */
async function newest(entryPath) {
  const info = await stat(entryPath)
  if (!info.isDirectory()) return { top: info.mtimeMs, where: entryPath }
  let top = 0
  let where = ''
  async function walk(at) {
    for (const entry of await readdir(at, { withFileTypes: true })) {
      const full = join(at, entry.name)
      if (entry.isDirectory()) { await walk(full); continue }
      if (!/\.(js|mjs|css)$/.test(entry.name)) continue
      const item = await stat(full)
      if (item.mtimeMs > top) { top = item.mtimeMs; where = full }
    }
  }
  await walk(entryPath)
  return { top, where }
}

const pairs = [
  { built: 'packages/core/src/theme/structure.js', from: ['packages/core/src/theme/structure.css'] },
  { built: 'packages/plugin/src/generated/runner-source.js', from: ['packages/core/src'] },
  { built: 'packages/plugin/lib/client.js', from: ['packages/plugin/src', 'packages/core/src'] },
  { built: 'packages/plugin/lib/index.js', from: ['packages/plugin/src', 'packages/core/src'] },
]

let stale = 0
for (const pair of pairs) {
  let builtAt = 0
  try {
    builtAt = (await stat(resolve(root, pair.built))).mtimeMs
  } catch {
    console.log('missing: ' + pair.built)
    stale += 1
    continue
  }
  let top = 0
  let where = ''
  for (const src of pair.from) {
    const source = await newest(resolve(root, src))
    if (source.top > top) { top = source.top; where = source.where }
  }
  if (top > builtAt) {
    const behind = Math.round((top - builtAt) / 1000)
    console.log('stale: ' + pair.built + ' is ' + behind + 's older than ' + where.slice(root.length + 1))
    stale += 1
  }
}

if (stale > 0) {
  console.log('')
  console.log('run npm run build before testing the built bundle')
  process.exit(1)
}
console.log('bundles are newer than their sources')