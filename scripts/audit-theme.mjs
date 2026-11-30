#!/usr/bin/env node
/**
 * Single-theme contract check (replaces the obsolete four-style comparison).
 *
 * With one shipped theme there is no cross-style delta to measure. The audit
 * instead verifies the contract that keeps the theme replaceable and the
 * neumorphic material contained: key sets, unresolved value chains, host
 * fallbacks, four dark selectors, motion, and the large/small component split.
 *
 * Usage: node scripts/audit-theme.mjs [--strict]
 */
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const { theme, themeCss, MATERIAL_KEYS, DARK_SELECTORS, version } = await import('../packages/core/src/theme/index.js')
const css = themeCss()
const structure = fs.readFileSync(path.join(root, 'packages/core/src/theme/structure.css'), 'utf8').replace(/\r\n/g, '\n')
const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '')
const body = stripComments(css)

const results = []
const check = (name, ok, detail) => results.push({ name, pass: Boolean(ok), detail })

const lightKeys = Object.keys(theme.tokens.light)
const darkKeys = Object.keys(theme.tokens.dark)
check('version is 1', version === 1, 'version=' + version)
check('theme has one name', theme.name === 'neumorphic', theme.name)
check('key sets agree and equal MATERIAL_KEYS',
  JSON.stringify(lightKeys.slice().sort()) === JSON.stringify(darkKeys.slice().sort())
  && JSON.stringify(lightKeys.slice().sort()) === JSON.stringify([...MATERIAL_KEYS].sort()),
  'light=' + lightKeys.length + ' dark=' + darkKeys.length + ' material=' + MATERIAL_KEYS.length)
check('46 legacy material keys are the baseline', MATERIAL_KEYS.length >= 46, 'keys=' + MATERIAL_KEYS.length)
check('every value is an unresolved string',
  [...Object.values(theme.tokens.light), ...Object.values(theme.tokens.dark)].every((v) => typeof v === 'string'),
  'all strings')

const HOST_ALIASES = [
  '--dsw-alias-bg-base', '--dsw-alias-bg-layer-1', '--dsw-alias-card-fill',
  '--dsw-alias-border-l2', '--dsw-alias-border-l3', '--dsw-alias-label-primary',
  '--dsw-alias-label-secondary', '--dsw-alias-label-tertiary', '--dsw-focus-ring-color',
  '--dsh-font-family-text', '--dsw-font-family', '--dsh-font-family-code', '--ds-font-family-code',
]
const missing = HOST_ALIASES.filter((alias) => !css.includes(alias))
check('13 host fallbacks survive', missing.length === 0, missing.length ? 'missing ' + missing.join(',') : 'all 13 present')
check('light keeps alias fallbacks, dark does not',
  Object.values(theme.tokens.light).some((v) => v.includes('--dsw-'))
  && Object.values(theme.tokens.dark).every((v) => !v.includes('--dsw-')),
  'asymmetric by contract')
check('four dark selectors are verbatim', DARK_SELECTORS.length === 4
  && DARK_SELECTORS.includes('body[data-dil-scheme="dark"] .dil-el')
  && DARK_SELECTORS.every((sel) => css.includes(sel)), DARK_SELECTORS.join(' | '))
check('generated CSS is self-contained', !/@import\b|url\s*\(|@font-face\b/i.test(body))
check('no style-switch attribute selector in CSS', !/data-dil-style=/.test(body))

// Cards stay steady across interactive re-renders; small controls keep reduced-motion exits.
check('cards have no re-entry animation', !/dil-enter/.test(theme.rules) && !/\.dil-card\s*\{[^}]*animation:/.test(theme.rules))
check('hover lift and transitions survive', /translateY\(-1px\)/.test(theme.rules) && /transition: transform/.test(theme.rules))
check('reduced-motion degrades', /@media \(prefers-reduced-motion: reduce\)/.test(theme.rules)
  && /\.dil-button \{ transition: none; \}/.test(theme.rules))
const buttonBlocks = [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /\.dil-button/.test(m[1]))
check('button rules use the rendered class', buttonBlocks.length >= 4 && !/\.dil-btn\b/.test(theme.rules),
  'blocks=' + buttonBlocks.length)
check('buttons keep no sculpted pair', !buttonBlocks.some((m) => /--dil-elevation-/.test(m[2]))
  && /inset 0 0 0 1px/.test(theme.rules))

// Large/small component split. Only carrying surfaces consume sculpted pairs.
const blockFor = (selector) => {
  const at = structure.indexOf('\n' + selector + ' {')
  if (at === -1) return ''
  const end = structure.indexOf('\n}', at)
  return end === -1 ? '' : structure.slice(at, end + 2)
}
for (const selector of ['.dil-switch-knob', '.dil-segmented-active', '.dil-diag-mark']) {
  const rule = blockFor(selector)
  check(selector + ' is flat', rule !== '' && !/--dil-elevation-/.test(rule), selector)
}
check('diag mark has one inset ring', /^inset 0 0 0 1px /.test(theme.tokens.light['--dil-diag-shadow'])
  && /^inset 0 0 0 1px /.test(theme.tokens.dark['--dil-diag-shadow']))
check('diag panel keeps the sculpted pair',
  theme.tokens.light['--dil-diag-panel-shadow'] === 'var(--dil-elevation-overlay)'
  && theme.tokens.dark['--dil-diag-panel-shadow'] === 'var(--dil-elevation-overlay)')
const washes = ['success', 'warning', 'danger', 'info', 'brand'].map((t) => theme.tokens.light['--dil-badge-' + t + '-wash'])
const elevKeys = ['--dil-elevation-card', '--dil-elevation-sunken', '--dil-elevation-raised', '--dil-elevation-overlay']
const wide = elevKeys.flatMap((key) => ['light', 'dark'].map((scheme) => {
  const lengths = [...theme.tokens[scheme][key].matchAll(/(-?\d+(?:\.\d+)?)px/g)].map((m) => Math.abs(Number(m[1])))
  return Math.max(0, ...lengths) > 24 ? scheme + '/' + key : null
})).filter(Boolean)
check('elevation geometry matches the reference envelope', wide.length === 0
  && theme.tokens.light['--dil-surface-page'].includes('#ffffff')
  && theme.tokens.dark['--dil-surface-page'] === '#1b1b1d'
  && /^0 \d+px \d+px rgb\(/.test(theme.tokens.light['--dil-elevation-card'])
  && /^0 \d+px \d+px rgb\(/.test(theme.tokens.dark['--dil-elevation-card'])
  && ['brand', 'success', 'warning', 'danger', 'info'].every((k) =>
    Boolean(theme.tokens.light['--dil-accent-' + k]) && Boolean(theme.tokens.dark['--dil-accent-' + k])),
  wide.join(',') || 'ChatGPT-aligned light/dark canvas + clean neutral card edge shadow + 5 graphical accents')

check('five badge washes stay distinct and non-grey', new Set(washes).size === 5 && !washes.includes('#e9ecf2'), washes.join(' '))
check('dead selectors are unused', !theme.rules.includes('.dil-tile') && !theme.rules.includes('.dil-kv-row'))

const report = {
  date: new Date().toISOString().slice(0, 10),
  theme: theme.name,
  cssBytes: css.length,
  materialKeys: MATERIAL_KEYS.length,
  hostFallbacks: HOST_ALIASES.length,
  darkSelectors: DARK_SELECTORS,
  results,
  pass: results.every((r) => r.pass),
}
fs.writeFileSync(path.join(root, 'docs', 'theme-audit.json'), JSON.stringify(report, null, 2) + '\n', 'utf8')
console.log('theme audit: ' + results.filter((r) => r.pass).length + '/' + results.length + ' passed')
for (const r of results.filter((r) => !r.pass)) console.log('FAIL ' + r.name + ' :: ' + r.detail)
if (process.argv.includes('--strict') && !report.pass) process.exit(1)
