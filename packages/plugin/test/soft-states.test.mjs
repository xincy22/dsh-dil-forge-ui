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

test('large surfaces use bounded crisp elevation and light/dark canvas tokens', () => {
  const pairs = ['--dil-elevation-card', '--dil-elevation-sunken', '--dil-elevation-raised', '--dil-elevation-overlay']
  for (const scheme of ['light', 'dark']) {
    for (const key of pairs) {
      const value = theme.tokens[scheme][key]
      assert.equal(value.split(',').length, 2, key + ' must be one pair')
      assert.match(value, /rgb\(/)
      const lengths = [...value.matchAll(/(-?\d+)px/g)].map((m) => Math.abs(Number(m[1])))
      assert.ok(Math.max(...lengths) <= 24, key + ' still carries a wider-than-reference shadow in ' + scheme)
    }
    for (const accent of ['brand', 'success', 'warning', 'danger', 'info']) {
      assert.ok(theme.tokens[scheme]['--dil-accent-' + accent], 'missing --dil-accent-' + accent + ' in ' + scheme)
    }
  }
  assert.equal(theme.tokens.light['--dil-surface-page'], 'var(--dsw-alias-bg-base, #ffffff)')
  assert.equal(theme.tokens.light['--dil-surface-default'],
    'var(--dsw-alias-bg-layer-1, var(--dsw-alias-card-fill, #ffffff))')
  assert.equal(theme.tokens.dark['--dil-surface-page'], '#1b1b1d')
  assert.equal(theme.tokens.dark['--dil-surface-default'], '#222224')
  /* Outermost card keeps a clean neutral soft drop shadow on both schemes. */
  assert.match(theme.tokens.light['--dil-elevation-card'], /^0 \d+px \d+px rgb\(/)
  assert.match(theme.tokens.dark['--dil-elevation-card'], /^0 \d+px \d+px rgb\(/)
})

test('cards have no re-entry flash animation and motion keeps a reduced-motion exit', () => {
  const rules = theme.rules
  assert.doesNotMatch(rules, /dil-enter/)
  assert.doesNotMatch(rules, /\.dil-card\s*\{[^}]*animation:/)
  assert.match(rules, /translateY\(-1px\)/)
  assert.match(rules, /transition: transform/)
  assert.match(rules, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(rules, /transition: none/)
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
