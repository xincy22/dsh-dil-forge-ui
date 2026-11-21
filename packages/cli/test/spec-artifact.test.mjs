/**
 * spec/components.json must be the catalog, not a stale copy of it.
 *
 * The file is the readable half of the specification; the catalog is the
 * executable half. Drift between them is what makes a spec worthless, so this
 * test regenerates the document through the shipped CLI and compares it with
 * the file on disk.
 */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { COMPONENTS, componentNames, scaleTable } from 'dil-core'

const run = promisify(execFile)
const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..', '..', '..')
const artifact = resolve(root, 'spec', 'components.json')
const entry = resolve(root, 'packages', 'cli', 'src', 'main.js')

test('spec/components.json matches the CLI export of the catalog', async () => {
  const { stdout } = await run(process.execPath, [entry, 'spec'], { cwd: root })
  const onDisk = await readFile(artifact, 'utf8')
  assert.equal(stdout.trim(), onDisk.trim(), 'spec/components.json drifted: run npm run spec')
})

test('the artifact lists every catalog component exactly once', async () => {
  const document = JSON.parse(await readFile(artifact, 'utf8'))
  const names = document.components.map((item) => item.name)
  assert.deepEqual([...names].sort(), [...componentNames()].sort())
  assert.equal(names.length, new Set(names).size)
})

test('the artifact carries the four token scales', async () => {
  const document = JSON.parse(await readFile(artifact, 'utf8'))
  assert.deepEqual(Object.keys(document.tokens).sort(), ['radius', 'size', 'space', 'weight'])
  for (const scale of ['space', 'radius', 'size', 'weight']) {
    const listed = document.tokens[scale]
    const expected = Object.keys(scaleTable(scale))
    const actual = Array.isArray(listed) ? listed : Object.keys(listed)
    assert.deepEqual([...actual].sort(), [...expected].sort(), scale + ' drifted')
  }
})

test('an entry keeps its catalog shape', async () => {
  const document = JSON.parse(await readFile(artifact, 'utf8'))
  const box = document.components.find((item) => item.name === 'box')
  assert.equal(box.children, COMPONENTS.box.children)
  assert.equal(box.composite, false)
  assert.ok(Array.isArray(box.props) && box.props.length > 0)
})
