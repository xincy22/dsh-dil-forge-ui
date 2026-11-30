/**
 * DIL — the catalog as structured prompt text.
 *
 * The model reads the catalog in a skill/system prompt; this module prints it
 * directly from the compiler's validation table (`entries.js`) grouped by
 * architectural role (layout -> data -> controls -> vector/diagrams -> media ->
 * text/math -> composites -> aliases) so agents compose free-form layouts
 * reliably instead of guessing from an unstructured list.
 *
 * @module dil-core/catalog/prompt
 */

import { COMPONENTS } from './entries.js'
import { scaleNames } from './contracts.js'
import { SPACE, RADIUS, SIZE, WEIGHT, TONE, BACKGROUND } from './tokens.js'

/**
 * Pure compatibility aliases still accepted by the compiler/runtime for old
 * documents, but omitted from AI prompt text so models never mix duplicates.
 */
export const HIDDEN_ALIASES = new Set(['column', 'radio-group', 'segmented-control'])

/** Duplicate prop aliases accepted silently by the compiler, omitted from prompt text. */
const HIDDEN_PROP_ALIASES = {
  segmented: new Set(['block']),
  button: new Set(['fullWidth']),
  item: new Set(['date']),
}

/**
 * Functional taxonomy in composition order.
 * Each entry is [groupTitle, guidanceLine, componentNames].
 */
const GROUPS = [
  [
    '1. Layout & Composition',
    'Dissolve the prose/UI boundary: put bare `<chart>`, `<timeline>`, `<table>`, `<carousel>`, `<statRow>`, `<grid>`, `<columns>`, `<row>`, or `<box>` directly at the fence root; reserve `<card>` strictly for self-contained interactive widgets, multi-part panels, or explicit card tiles. Non-overlapping layout roles: `<grid>` for equal columns, `<columns>` for asymmetric 2-pane splits (auto-stacks when narrow), `<row>` for compact single-line headers/badges/controls.',
    ['card', 'box', 'row', 'grid', 'columns', 'tabs', 'tab', 'reveal', 'carousel', 'scroll', 'popover', 'divider', 'spacer'],
  ],
  [
    '2. Data & Visualization',
    'Headline metrics, pure-SVG charts, proportional progress/bit bars, tables, icon-led `<kv layout="row" divided>` rows, rich numbered `<timeline>` stage rails (use `<steps>` only for `current`/`done` progress wizards), and syntax-highlighted code.',
    ['stat', 'chart', 'sparkline', 'progress', 'table', 'kv', 'timeline', 'steps', 'badge', 'pill', 'codeblock', 'json'],
  ],
  [
    '3. Interactive Controls',
    'Bind to `{@body const [v, setV] = DIL.useState(init)}` at top of fence. Prefer `segmented` for 2-5 options, `select` for 6+.',
    ['segmented', 'radio', 'select', 'checkbox', 'switch', 'rating', 'slider', 'stepper', 'input', 'textarea', 'button', 'actions', 'form', 'option', 'field'],
  ],
  [
    '4. Diagrams, Swimlanes, Timelines & Sequences (prefer `board` over raw `svg`)',
    'NEVER hand-draw charts, swimlanes, sequence diagrams, timelines, tables, or dense multi-text diagrams in raw `svg`. Use `<board>` + `<lane>` + `<node>` + `<edge>` for ALL 4 swimlane/diagram modes with zero manual coordinates: (a) flow/tree (`<board direction="right|down">`), (b) horizontal/vertical BPMN swimlanes (`<board direction="right|down">` with `<lane>` wrapping `<node>`), (c) multi-track time/pipeline swimlanes (`<board layout="timeline" ticks={[...]} regions={[...]}>` with `<node start={...} end={...}/>` inside `<lane>`), and (d) sequence lifelines (`<board layout="sequence">` with `<lane>` participants + chronological `<edge label="..."/>`). For bespoke organic skeletons, place a minimal line-only `svg` (no text) inside `board` behind pinned `<node x={...} y={...}>` panels.',
    ['board', 'lane', 'node', 'edge', 'svg', 'rect', 'circle', 'line', 'path', 'polygon', 'polyline', 'svg-text'],
  ],
  [
    '5. Media & Icons',
    'Built-in 24x24 stroke SVG icons, images with aspect ratio, galleries, and entity avatars.',
    ['icon', 'image', 'gallery', 'avatar'],
  ],
  [
    '6. In-Card Typography & Math',
    'For text/formulas INSIDE components only. NEVER wrap ordinary bullet or numbered lists in `<list>` (keep plain lists, headings, prose, and static formulas as native Markdown outside fences). Reserve `<list>` strictly for `variant="checklist"`; use `<kv layout="row" divided>` for icon-led divided rows.',
    ['title', 'text', 'caption', 'label', 'bold', 'italic', 'code', 'link', 'kbd', 'quote', 'callout', 'list', 'item', 'math'],
  ],
  [
    '7. Ready-Made Composites',
    'Higher-level templates expanded by the runtime into primitives above.',
    ['statRow', 'choiceCard', 'pricingCard', 'productCard'],
  ],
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
 * @returns the catalogue, ready to append to a system prompt or skill body.
 */
export function catalogText(detail = 'full') {
  const out = ['### Catalog', '']
  const seen = new Set()
  const emitGroup = (group, guidance, names) => {
    out.push(`#### ${group}`, '')
    if (guidance) out.push(`> ${guidance}`, '')
    for (const name of names) {
      if (HIDDEN_ALIASES.has(name)) continue
      const entry = COMPONENTS[name]
      if (entry === undefined) continue
      seen.add(name)
      const skipProps = HIDDEN_PROP_ALIASES[name]
      const props = Object.entries(entry.props)
        .filter(([key]) => !skipProps || !skipProps.has(key))
        .map(([key, spec]) => `${key}=${propText(spec)}`)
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
  for (const [group, guidance, names] of GROUPS) emitGroup(group, guidance, names)
  const extra = Object.keys(COMPONENTS).filter((name) => !seen.has(name) && !HIDDEN_ALIASES.has(name))
  if (extra.length > 0) emitGroup('Other', '', extra)
  out.push('### Tokens', '')
  out.push(`- spacing: 0-8 -> ${Object.values(SPACE).join('/')} px`)
  out.push(`- radius: ${Object.keys(RADIUS).join('|')}`)
  out.push(`- size: ${Object.keys(SIZE).join('|')}`)
  out.push(`- weight: ${Object.keys(WEIGHT).join('|')}`)
  out.push(`- tone: ${TONE.join('|')}`)
  out.push(`- background: ${BACKGROUND.join('|')}`)
  return out.join('\n')
}
