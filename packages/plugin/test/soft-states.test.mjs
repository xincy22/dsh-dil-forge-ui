/**
 * Single-theme material rules: sculpted large surfaces, flat small controls.
 * Source-level checks on the two layers that now own the look in dil-core.
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { theme } from 'dil-core/theme'

const here = dirname(fileURLToPath(import.meta.url))
const themeDir = resolve(here, '..', '..', 'core', 'src', 'theme')
const read = async (name) => (await readFile(resolve(themeDir, name), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '')
const block = (css, selector) => {
  const at = css.indexOf('\n' + selector + ' {')
  if (at === -1) return ''
  const end = css.indexOf('\n}', at)
  return css.slice(at, end + 2)
}
const tokens = () => ({ ...theme.tokens.light, ...theme.tokens.dark })

test('the 16px diagnostic mark has a flat ring, not a shadow pair', async () => {
  const css = await read('structure.css')
  const mark = block(css, '.dil-diag-mark')
  assert.match(mark, /box-shadow: var\(--dil-diag-shadow/)
  assert.doesNotMatch(mark, /--dil-elevation-/)
  for (const scheme of ['light', 'dark']) {
    const shadow = theme.tokens[scheme]['--dil-diag-shadow']
    assert.equal((shadow.match(/inset/g) || []).length, 1)
    assert.equal(shadow.split(',').length, 1)
    assert.match(shadow, /^inset 0 0 0 1px /)
  }
  assert.match(theme.tokens.light['--dil-diag-bg'], /^#/)
  assert.match(theme.tokens.light['--dil-diag-ink'], /^#/)
})

test('small controls never consume the sculpted elevation pair', async () => {
  const css = await read('structure.css')
  for (const selector of ['.dil-switch-knob', '.dil-segmented-active', '.dil-diag-mark']) {
    assert.doesNotMatch(block(css, selector), /--dil-elevation-/)
  }
  assert.match(block(css, '.dil-switch-knob'), /--dil-knob-shadow/)
  assert.match(block(css, '.dil-segmented-active'), /--dil-segmented-thumb-shadow/)
  const all = tokens()
  assert.match(all['--dil-knob-shadow'], /^0 1px 2px /)
  assert.match(all['--dil-segmented-thumb-shadow'], /^0 1px 2px /)
})

test('five badge washes stay low-saturation and distinct', () => {
  const names = ['success', 'warning', 'danger', 'info', 'brand']
  const lightWashes = names.map((n) => theme.tokens.light['--dil-badge-' + n + '-wash'])
  assert.equal(new Set(lightWashes).size, 5)
  for (const wash of lightWashes) assert.notEqual(wash, '#e9ecf2')
  const inks = names.map((n) => theme.tokens.light['--dil-badge-' + n + '-ink'])
  assert.equal(new Set(inks).size, 5)
  assert.equal(new Set(Object.values(theme.tokens.dark).filter((v) => v === '#e9ecf2')).size, 0)
})

test('large surfaces use one light/shadow pair from the top-left', () => {
  const pairs = ['--dil-elevation-card', '--dil-elevation-sunken', '--dil-elevation-raised', '--dil-elevation-overlay']
  for (const scheme of ['light', 'dark']) {
    for (const key of pairs) {
      const value = theme.tokens[scheme][key]
      assert.equal(value.split(',').length, 2, key + ' must be one pair')
      assert.match(value, /^(inset )?\d+px \d+px/, key + ' offset direction')
      assert.match(value, /rgb\(/)
      const lengths = [...value.matchAll(/(-?\d+)px/g)].map((m) => Math.abs(Number(m[1])))
      assert.ok(Math.max(...lengths) <= 24, key + ' still carries a wider-than-reference shadow in ' + scheme)
    }
  }
  assert.equal(theme.tokens.light['--dil-elevation-card'],
    '8px 8px 20px rgb(120 120 120 / 25%), -8px -8px 20px rgb(255 255 255 / 80%)')
  assert.equal(theme.tokens.light['--dil-elevation-sunken'],
    'inset 5px 5px 12px rgb(120 120 120 / 30%), inset -5px -5px 12px rgb(255 255 255 / 80%)')
  assert.equal(theme.tokens.light['--dil-elevation-raised'],
    '5px 5px 12px rgb(120 120 120 / 25%), -5px -5px 12px rgb(255 255 255 / 80%)')
  assert.equal(theme.tokens.light['--dil-elevation-overlay'],
    '10px 10px 24px rgb(120 120 120 / 30%), -10px -10px 24px rgb(255 255 255 / 80%)')
  assert.equal(theme.tokens.light['--dil-surface-page'], 'var(--dsw-alias-bg-base, #E5E5E5)')
  assert.equal(theme.tokens.light['--dil-surface-default'],
    'var(--dsw-alias-bg-layer-1, var(--dsw-alias-card-fill, #E5E5E5))')
})

test('motion survives with a reduced-motion exit', () => {
  const rules = theme.rules
  assert.match(rules, /@keyframes dil-enter/)
  assert.match(rules, /animation: dil-enter 340ms/)
  assert.match(rules, /translateY\(-1px\)/)
  assert.match(rules, /transition: transform/)
  assert.match(rules, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(rules, /animation: none/)
})

test('dead selectors are not used as an implementation basis', () => {
  assert.equal(theme.rules.includes('.dil-tile'), false)
  assert.equal(theme.rules.includes('.dil-kv-row'), false)
})

test('button motion targets the class the renderer actually emits', async () => {
  const rules = theme.rules
  const controls = await readFile(resolve(here, '..', '..', 'core', 'src', 'render', 'draw', 'controls.js'), 'utf8')
  assert.match(controls, /'dil-button'/, 'the renderer no longer emits dil-button')
  assert.doesNotMatch(rules, /\.dil-btn\b/, 'a dead .dil-btn selector is still present')
  const buttonBlocks = [...rules.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selector]) => /\.dil-button/.test(selector))
  assert.ok(buttonBlocks.length >= 4, 'button rules are missing')
  for (const [, , body] of buttonBlocks) {
    assert.doesNotMatch(body, /--dil-elevation-/, 'a small button must not use a sculpted pair')
  }
  assert.match(rules, /\.dil-button:not\(:disabled\):hover/)
  assert.match(rules, /\.dil-button:not\(:disabled\):active/)
  assert.match(rules, /box-shadow: inset 0 0 0 1px var\(--dil-border-strong\)/)
  assert.match(rules, /\.dil-button \{ transition: none; \}/, 'reduced-motion must cover buttons')
})
