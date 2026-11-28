/**
 * Generated theme structure drift guard.
 *
 * structure.css is the editable source; structure.js is the string constant
 * the Node-side consumers import. A CSS edit without a matching
 * `npm run build:theme` leaves the plugin and CLI painting the old sheet,
 * which no class-contract test can see. This test compares the generated
 * payload with the source byte for byte.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const themeDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'theme')
const cssPath = resolve(themeDir, 'structure.css')
const jsPath = resolve(themeDir, 'structure.js')
const marker = 'export const structureCss = '

test('structure.js matches the current structure.css', async () => {
  const css = await readFile(cssPath, 'utf8')
  const js = await readFile(jsPath, 'utf8')
  const at = js.indexOf(marker)
  assert.notEqual(at, -1, 'structure.js must export structureCss')
  const payload = js.slice(at + marker.length).trim().replace(/;\s*$/, '')
  const generated = JSON.parse(payload)
  assert.equal(generated, css, 'structure.css changed without npm run build:theme')
})
