/**
 * DIL — the catalog as prompt text.
 *
 * The model reads the catalog in a system prompt; this module prints it from
 * the same table the compiler validates against, so a documented property and
 * an accepted property are the same property.
 *
 * @module dil-core/catalog/prompt
 */

import { COMPONENTS } from './entries.js'
import { scaleNames } from './contracts.js'
import { SPACE, RADIUS, SIZE, WEIGHT, TONE, BACKGROUND } from './tokens.js'

/** Catalogue groups, in prompt order. */
const GROUPS = [
  ['Layout', ['box', 'row', 'column', 'grid', 'card', 'divider', 'spacer', 'scroll', 'tabs', 'tab', 'reveal', 'columns']],
  ['Board', ['board', 'node', 'edge']],
  ['Text', ['title', 'text', 'bold', 'italic', 'code', 'caption', 'label', 'link', 'kbd', 'quote', 'callout', 'list', 'item']],
  ['Math', ['math']],
  ['Controls', ['slider', 'switch', 'checkbox', 'radio', 'radio-group', 'segmented', 'segmented-control', 'select', 'input', 'textarea', 'stepper', 'rating', 'option', 'field', 'button', 'actions', 'form']],
  ['Data', ['table', 'kv', 'stat', 'progress', 'badge', 'pill', 'avatar', 'image', 'gallery', 'icon', 'chart', 'sparkline', 'timeline', 'steps', 'codeblock', 'json']],
  ['Composites', ['statRow', 'pricingCard', 'productCard', 'choiceCard']],
]

/** One property, rendered for the prompt. */
function propText(spec) {
  switch (spec.t) {
    case 'bool': return 'bool'
    case 'num': return 'number'
    case 'str': return 'string'
    case 'any': return 'any'
    case 'fn': return '(value)=>void'
    case 'token': return `${spec.scale} token (${scaleNames(spec.scale).join('|')})`
    case 'inset': return 'space token|px token|{x,y}|{top,right,bottom,left}'
    case 'enum': return spec.values.join('|')
    case 'array': return 'array'
    default: return 'value'
  }
}

/**
 * The catalog as prompt text.
 *
 * @param {'full' | 'compact'} detail - `full` prints every property of every
 *   component; `compact` prints one line per component, for a small context
 *   window.
 * @returns the catalogue, ready to append to a system prompt.
 */
export function catalogText(detail = 'full') {
  const out = ['### Catalog', '']
  for (const [group, names] of GROUPS) {
    out.push(`#### ${group}`, '')
    for (const name of names) {
      const entry = COMPONENTS[name]
      if (entry === undefined) continue
      const props = Object.entries(entry.props).map(([key, spec]) => `${key}=${propText(spec)}`)
      if (detail === 'compact') {
        out.push(`- \`<${name}>\` - ${entry.doc}`)
      } else {
        const children = entry.children === 'none' ? 'no children' : `children: ${entry.children}`
        out.push(`- \`<${name}>\` (${children}) - ${entry.doc}`)
        out.push(`  props: ${props.length === 0 ? '(none)' : props.join(', ')}`)
      }
    }
    out.push('')
  }
  out.push('### Tokens', '')
  out.push(`- spacing: 0-8 -> ${Object.values(SPACE).join('/')} px`)
  out.push(`- radius: ${Object.keys(RADIUS).join('|')}`)
  out.push(`- size: ${Object.keys(SIZE).join('|')}`)
  out.push(`- weight: ${Object.keys(WEIGHT).join('|')}`)
  out.push(`- tone: ${TONE.join('|')}`)
  out.push(`- background: ${BACKGROUND.join('|')}`)
  return out.join('\n')
}
