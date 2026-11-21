/**
 * The visual contract: a class the renderer emits must exist in theme.css.
 *
 * The renderer writes class names as string literals and CSS selectors live in
 * a separate file, so nothing at runtime connects them. A renamed class would
 * therefore paint a component that looks unstyled, and no other test would see
 * it: the element is still the right type with the right text. This test reads
 * both files and compares the two sets.
 *
 * It also pinpoints what only `cx()` and the token helpers produce: those names
 * never appear as literals in the source, so they come from theme.js's own
 * exported list instead of a second guess at the same table.
 */
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  SPACE, RADIUS, SIZE, WEIGHT, TONES, TOKEN_CLASSES,
  pad, gap, radiusClass, sizeClass, toneClass, surfaceClass,
} from '../src/theme.js'

const here = dirname(fileURLToPath(import.meta.url))
const source = resolve(here, '..', 'src')

/** The CSS text, without its comments, so a rule is never "defined" in a note. */
async function cssText() {
  const text = await readFile(resolve(source, 'theme.css'), 'utf8')
  return text.replace(/\/\*[\s\S]*?\*\//g, '')
}

/**
 * Every class selector theme.css defines: `.dil-x` anywhere in a selector, plus
 * the class names a compound selector lists, e.g. `.dil-card .dil-card`.
 */
function definedClasses(css) {
  const names = new Set()
  for (const match of css.matchAll(/\.([a-z][a-z0-9-]*)/g)) names.add(match[1])
  return names
}

/**
 * Class names the renderer emits as literals: every `'dil-…'` string, plus the
 * prefixes it builds by concatenation (`'dil-button-' + variant`).
 */
function literalClasses(source) {
  const names = new Set()
  for (const match of source.matchAll(/'([a-z][a-z0-9-]*)'/g)) {
    const name = match[1]
    // Module ids ('dil-core') and bare prefixes ('dil-stroke-' + tone) are not
    // class names; prefixes are covered by the token class list below.
    if (!/^dil-[a-z0-9]+(-[a-z0-9]+)+$/.test(name)) continue
    if (name === 'dil-core') continue
    names.add(name)
  }
  return names
}

/** The class families the renderer concatenates a token onto. */
const BUILT_FAMILIES = [
  ['dil-button-', ['primary', 'secondary', 'ghost', 'outline', 'danger']],
  ['dil-badge-', ['solid', 'outline']],
  ['dil-stat-delta-', ['up', 'down', 'flat']],
]

/** Every module a class name can be emitted from, now that the renderer is a directory. */
async function rendererSource() {
  const root = resolve(source, 'render')
  const out = []
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.js')) out.push(await readFile(resolve(root, entry.name), 'utf8'))
  }
  for (const family of ['draw', 'board']) {
    const dir = resolve(root, family)
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.js')) out.push(await readFile(resolve(dir, entry.name), 'utf8'))
    }
  }
  return out.join('\n')
}

test('every dil-* class the renderer emits is defined in theme.css', async () => {
  const css = definedClasses(await cssText())
  const render = await rendererSource()
  const emitted = literalClasses(render)

  for (const [prefix, suffixes] of BUILT_FAMILIES) {
    // A family is emitted as a prefix plus one of its enumerated suffixes, so
    // the bare prefix is not a class name: expand it and drop the prefix.
    emitted.delete(prefix)
    for (const suffix of suffixes) emitted.add(prefix + suffix)
  }

  const missing = [...emitted].filter((name) => !css.has(name))
  assert.deepEqual(missing, [], 'theme.css does not define: ' + missing.join(', '))
  assert.ok(emitted.size > 50, 'the scan found too few class names to be meaningful')
})

test('every token helper class is defined in theme.css', async () => {
  const css = definedClasses(await cssText())
  const missing = TOKEN_CLASSES.filter((name) => !css.has(name))
  assert.deepEqual(missing, [], 'theme.css does not define: ' + missing.join(', '))
})

test('the token tables keep the catalog names and the design values', () => {
  // The keys are core's; the values are the host's. A key added in core and not
  // mapped here would silently render as a fallback step.
  assert.deepEqual(Object.keys(SPACE), ['0', '1', '2', '3', '4', '5', '6', '7', '8'])
  assert.equal(SPACE['3'], 12)
  assert.deepEqual(Object.keys(RADIUS), ['none', 'sm', 'md', 'lg', 'xl', 'panel', 'full'])
  assert.deepEqual([RADIUS.sm, RADIUS.md, RADIUS.lg, RADIUS.xl, RADIUS.panel], ['6px', '10px', '12px', '14px', '20px'])
  assert.deepEqual(Object.keys(SIZE), ['xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl'])
  assert.deepEqual(Object.values(SIZE), ['11px', '12px', '14px', '16px', '20px', '26px', '34px'])
  assert.deepEqual(Object.values(WEIGHT), [400, 500, 600, 700])
  assert.deepEqual([...TONES], ['neutral', 'muted', 'brand', 'success', 'warn', 'error', 'info'])
})

test('a token maps to its own class, never to the fallback step', () => {
  // Space tokens arrive as numbers; a string-only lookup turned every padding
  // into dil-pad-0 and the card lost all of its inner spacing.
  assert.equal(pad(4), 'dil-pad-4')
  assert.equal(gap(3), 'dil-gap-3')
  assert.equal(pad(0), 'dil-pad-0')
  assert.equal(pad('4'), 'dil-pad-4')
  assert.equal(pad(99), 'dil-pad-0')
  assert.equal(radiusClass('lg'), 'dil-radius-lg')
  assert.equal(radiusClass('nope'), 'dil-radius-sm')
  assert.equal(sizeClass('2xl'), 'dil-size-2xl')
  assert.equal(sizeClass('nope', 'md'), 'dil-size-md')
  assert.equal(toneClass('warn'), 'dil-tone-warn')
  assert.equal(toneClass('nope', 'neutral'), 'dil-tone-neutral')
  assert.equal(surfaceClass('layer-2'), 'dil-surface-layer-2')
  assert.equal(surfaceClass('nope'), 'dil-surface-none')
})

test('theme.css carries the same values theme.js exports', async () => {
  // Two files hold the ladder: theme.js names the tokens, theme.css paints with
  // them. If they drift, a component shrinks and nothing else notices.
  const css = await cssText()
  const declaration = (selector, property) => {
    const at = css.indexOf(selector + ' ')
    if (at === -1) return undefined
    const end = css.indexOf('}', at)
    const block = css.slice(at, end)
    const match = new RegExp(property + ':\\s*(\\d+(?:\\.\\d+)?px|999px|0)(?=[;\\s])').exec(block)
    return match === null ? undefined : match[1]
  }
  const RADIUS_VARS = { sm: 'sm', md: 'md', lg: 'lg', xl: 'xl', panel: '2xl', full: 'full' }
  for (const [token, name] of Object.entries(RADIUS_VARS)) {
    const value = declaration('.dil-el', '--dil-radius-' + name + '')
    assert.equal(value, RADIUS[token], 'radius ' + token + ' differs between theme.js and theme.css')
  }
  for (const token of Object.keys(SIZE)) {
    const value = declaration('.dil-el', '--dil-size-' + token)
    assert.equal(value, SIZE[token], 'size ' + token + ' differs between theme.js and theme.css')
  }
  for (const token of Object.keys(SPACE)) {
    const value = declaration('.dil-pad-' + token, 'padding')
    // `0` is written without a unit, which is a valid zero for a length.
    const expected = SPACE[token] === 0 ? '0' : SPACE[token] + 'px'
    assert.equal(value, expected, 'space ' + token + ' differs between theme.js and theme.css')
  }
})

test('theme.css stands alone: no @import, no external URL', async () => {
  const css = await cssText()
  assert.equal(/@import/.test(css), false, 'theme.css must not import another sheet')
  assert.equal(/url\(/.test(css.replace(/url\("data:/g, '')), false, 'theme.css must not load an external resource')
  assert.equal(/@font-face/.test(css), false, 'theme.css must not declare an external font')
})

test('theme.css declares the dark scheme next to the light one', async () => {
  const css = await cssText()
  assert.match(css, /\.dil-el {/, 'the token block is missing')
  assert.match(css, /body\[data-ds-dark-theme\] \.dil-el/, 'no dark token block')
  // The dark rule must outrank the plain .dil-el block, or a page stays light.
  assert.match(css, /\.dil-el\.dil-dark,/, 'the dark selector lost its specificity')
  // The two blocks must carry the same token names, or a dark page loses a token.
  const light = css.slice(0, css.indexOf('body[data-ds-dark-theme]'))
  const dark = css.slice(css.indexOf('body[data-ds-dark-theme]'))
  const darkEnd = dark.indexOf('.dil-el {')
  const darkBlock = dark.slice(0, darkEnd === -1 ? undefined : darkEnd)
  const tokens = (text) => new Set([...text.matchAll(/--dil-(?:ink|canvas|surface|border|brand|success|warning|danger|info)-?(?:base)?:/g)].map((m) => m[0].replace(/:/, '')))
  const lightTokens = tokens(light)
  for (const name of tokens(darkBlock)) {
    assert.ok(lightTokens.has(name), 'dark declares ' + name + ' but light does not')
  }
})

/**
 * The editing discipline, enforced instead of remembered.
 *
 * theme.css has been damaged twice by a whole-file rewrite: a selector that was
 * dropped, and a block that lost its closing brace. Both are invisible in a
 * diff that rewrites everything, and neither shows up in the class-contract
 * test above when the lost rule is one nothing emits any more. The two counts
 * below are the floor a legitimate edit never goes under, and the balance check
 * catches the other failure exactly.
 *
 * A new rule raises the count; the floor only stops it from falling. When a
 * rule is genuinely deleted, lower FLOOR in the same commit and say why — that
 * is the reviewable act this test exists to force.
 */
const FLOOR_SELECTORS = 418
const FLOOR_RULES = 422

test('theme.css keeps its rules: the selector count never falls', async () => {
  const css = (await cssText()).replace(/\/\*[\s\S]*?\*\//g, '')
  const selectors = css.split('}').map((rule) => rule.split('{')[0]).filter((head) => head.trim() !== '' && !head.trim().startsWith('@')).length
  const rules = (css.match(/\{/g) || []).length
  assert.ok(selectors >= FLOOR_SELECTORS, 'selectors fell from ' + FLOOR_SELECTORS + ' to ' + selectors
    + ': a whole-file rewrite dropped rules')
  assert.ok(rules >= FLOOR_RULES, 'rules fell from ' + FLOOR_RULES + ' to ' + rules)
})

test('theme.css braces balance, and never close below their opening block', async () => {
  const css = (await cssText()).replace(/\/\*[\s\S]*?\*\//g, '')
  let depth = 0
  let lowest = 0
  for (const character of css) {
    if (character === '{') depth += 1
    else if (character === '}') { depth -= 1; if (depth < lowest) lowest = depth }
  }
  assert.equal(depth, 0, 'theme.css has ' + depth + ' unclosed block(s)')
  assert.equal(lowest, 0, 'theme.css closes a block that was never opened')
})
