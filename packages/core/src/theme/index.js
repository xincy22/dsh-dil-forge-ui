/**
 * DIL theme contract: one default neumorphic theme, injected as data.
 *
 * Consumers take { theme, themeCss, MATERIAL_KEYS, version } from dil-core/theme
 * and pass their own { name, tokens, rules } to themeCss() when they need a
 * different look. No source file inside core needs to change for that.
 */
import { structureCss } from './structure.js'
import { theme as defaultTheme, rules as defaultRules, version } from './default.js'

export { version }
export * from './vocabulary.js'

/** Material keys are exactly the token keys; light and dark must agree. */
export const MATERIAL_KEYS = Object.freeze(Object.keys(defaultTheme.tokens.light))
export const theme = defaultTheme

/** The four dark selectors kept verbatim from the structure sheet. */
export const DARK_SELECTORS = Object.freeze([
  '.dil-el.dil-dark',
  '.dil-dark .dil-el',
  'body[data-ds-dark-theme] .dil-el',
  'body[data-dil-scheme="dark"] .dil-el',
])

function block(selectors, tokens) {
  const body = Object.entries(tokens)
    .map(([name, value]) => '  ' + name + ': ' + value + ';')
    .join('\n')
  return selectors.join(',\n') + ' {\n' + body + '\n}'
}

/** structure + light material + dark material + motion/finishing rules. */
export function themeCss(input) {
  const selected = input === undefined || input === null ? defaultTheme : input
  if (!selected || typeof selected !== 'object' || !selected.tokens) {
    throw new TypeError('themeCss expects a theme object with tokens')
  }
  const { light, dark } = selected.tokens
  if (!light || !dark) throw new TypeError('theme.tokens needs light and dark')
  const lightKeys = Object.keys(light).sort().join('|')
  const darkKeys = Object.keys(dark).sort().join('|')
  if (lightKeys !== darkKeys) throw new Error('theme.tokens.light and .dark must have the same keys')
  return [
    structureCss,
    block(['.dil-el'], light),
    block(DARK_SELECTORS, dark),
    selected.rules === undefined ? defaultRules : selected.rules,
  ].join('\n\n')
}
