/**
 * Single-theme contract for dil-core/theme.
 *
 * The renderer emits class names as string literals; this test keeps them in
 * step with the structural sheet and the material tokens that now live in core.
 */
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { MATERIAL_KEYS, DARK_SELECTORS, theme, themeCss } from 'dil-core/theme'
import {
  SPACE, RADIUS, SIZE, WEIGHT, TONES, TOKEN_CLASSES,
  pad, gap, radiusClass, sizeClass, toneClass, surfaceClass,
} from 'dil-core/theme'

const here = dirname(fileURLToPath(import.meta.url))
const coreSrc = resolve(here, '..', '..', 'core', 'src')
const cssPath = resolve(coreSrc, 'theme', 'structure.css')
const cssText = async () => (await readFile(cssPath, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '')

function definedClasses(css) {
  const names = new Set()
  for (const match of css.matchAll(/\.([a-z][a-z0-9-]*)/g)) names.add(match[1])
  return names
}
function literalClasses(source) {
  const names = new Set()
  for (const match of source.matchAll(/'([a-z][a-z0-9-]*)'/g)) {
    const name = match[1]
    if (!/^dil-[a-z0-9]+(-[a-z0-9]+)+$/.test(name) || name === 'dil-core') continue
    names.add(name)
  }
  return names
}
async function rendererSource() {
  const rootDir = resolve(coreSrc, 'render')
  const out = []
  for (const entry of await readdir(rootDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.js')) out.push(await readFile(resolve(rootDir, entry.name), 'utf8'))
  }
  for (const family of ['draw', 'board']) {
    const dir = resolve(rootDir, family)
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.js')) out.push(await readFile(resolve(dir, entry.name), 'utf8'))
    }
  }
  return out.join('\n')
}

test('every class the renderer emits is defined in the structural sheet', async () => {
  const css = definedClasses(await cssText())
  const emitted = literalClasses(await rendererSource())
  for (const prefix of ['dil-button-', 'dil-badge-', 'dil-stat-delta-']) emitted.delete(prefix)
  for (const name of ['dil-button-primary', 'dil-button-secondary', 'dil-button-ghost',
    'dil-button-outline', 'dil-button-danger', 'dil-badge-solid', 'dil-badge-outline',
    'dil-stat-delta-up', 'dil-stat-delta-down', 'dil-stat-delta-flat']) emitted.add(name)
  const missing = [...emitted].filter((name) => !css.has(name))
  assert.deepEqual(missing, [], 'structure.css does not define: ' + missing.join(', '))
  assert.ok(emitted.size > 50, 'too few class names found')
})

test('every token helper class is defined in the structural sheet', async () => {
  const css = definedClasses(await cssText())
  assert.deepEqual(TOKEN_CLASSES.filter((name) => !css.has(name)), [])
})

test('token ladders keep the catalog names and design values', () => {
  assert.deepEqual(Object.keys(SPACE), ['0', '1', '2', '3', '4', '5', '6', '7', '8'])
  assert.equal(SPACE['3'], 12)
  assert.deepEqual(Object.keys(RADIUS), ['none', 'sm', 'md', 'lg', 'xl', 'panel', 'full'])
  assert.deepEqual([RADIUS.sm, RADIUS.md, RADIUS.lg, RADIUS.xl, RADIUS.panel], ['6px', '10px', '12px', '14px', '20px'])
  assert.deepEqual(Object.values(SIZE), ['11px', '12px', '14px', '16px', '20px', '26px', '34px'])
  assert.deepEqual(Object.values(WEIGHT), [400, 500, 600, 700])
  assert.deepEqual([...TONES], ['neutral', 'muted', 'brand', 'success', 'warn', 'error', 'info'])
  assert.equal(pad(4), 'dil-pad-4')
  assert.equal(gap(3), 'dil-gap-3')
  assert.equal(pad(99), 'dil-pad-0')
  assert.equal(radiusClass('lg'), 'dil-radius-lg')
  assert.equal(sizeClass('2xl'), 'dil-size-2xl')
  assert.equal(toneClass('warn'), 'dil-tone-warn')
  assert.equal(surfaceClass('layer-2'), 'dil-surface-layer-2')
})

test('theme object keeps one shape, equal key sets and unresolved value chains', () => {
  assert.equal(theme.name, 'neumorphic')
  assert.deepEqual(Object.keys(theme.tokens.light).sort(), Object.keys(theme.tokens.dark).sort())
  assert.deepEqual(Object.keys(theme.tokens.light).sort(), [...MATERIAL_KEYS].sort())
  assert.ok(MATERIAL_KEYS.length >= 46, 'the 46 legacy material keys are the baseline')
  const light = theme.tokens.light
  assert.match(light['--dil-surface-page'], /var\(--dsw-alias-bg-base, /)
  const fontCss = themeCss()
  assert.match(fontCss, /--dil-font:\s*var\(--dsh-font-family-text,/, 'font token lost its host chain')
  assert.match(fontCss, /--dil-mono:\s*var\(--dsh-font-family-code,/, 'mono token lost its host chain')
  assert.match(theme.tokens.dark['--dil-elevation-card'], /rgb\(/)
  assert.equal(Object.values(theme.tokens.dark).some((v) => v.includes('--dsw-')), false)
})

test('generated CSS keeps host fallbacks, four dark selectors and motion', () => {
  const css = themeCss()
  for (const alias of ['--dsw-alias-bg-base', '--dsw-alias-bg-layer-1', '--dsw-alias-card-fill',
    '--dsw-alias-border-l2', '--dsw-alias-border-l3', '--dsw-alias-label-primary',
    '--dsw-alias-label-secondary', '--dsw-alias-label-tertiary', '--dsw-focus-ring-color']) {
    assert.match(css, new RegExp(alias.replace(/-/g, '\\-')))
  }
  assert.match(css, /--dsh-font-family-text/)
  assert.match(css, /--dsh-font-family-code/)
  assert.match(css, /--ds-font-family-code/)
  for (const sel of DARK_SELECTORS) assert.ok(css.includes(sel), 'missing dark selector ' + sel)
  assert.doesNotMatch(css, /@keyframes dil-enter/)
  assert.match(css, /prefers-reduced-motion: reduce/)
  assert.match(css, /transition: transform/)
  assert.equal(/@import|url\(|@font-face/.test(css), false)
  assert.equal(/data-dil-style=/.test(css), false)
})

test('structural sheet keeps its rules and braces balance', async () => {
  const css = await cssText()
  const selectors = css.split('}').map((rule) => rule.split('{')[0])
    .filter((head) => head.trim() !== '' && !head.trim().startsWith('@')).length
  const rules = (css.match(/\{/g) || []).length
  assert.ok(selectors >= 418, 'selectors fell to ' + selectors)
  assert.ok(rules >= 422, 'rules fell to ' + rules)
  let depth = 0
  let lowest = 0
  for (const ch of css) {
    if (ch === '{') depth += 1
    else if (ch === '}') { depth -= 1; if (depth < lowest) lowest = depth }
  }
  assert.equal(depth, 0)
  assert.equal(lowest, 0)
})
