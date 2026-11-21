/**
 * DIL — the component catalog.
 *
 * One source of truth for three consumers:
 *
 *   * the compiler validates every literal property against it and drops what
 *     does not fit, recording a diagnostic;
 *   * the host renders with it;
 *   * the prompt generator prints it for the model.
 *
 * Runtime-neutral: no DOM, no Node builtins. A host turns the token names into
 * real values; this file only names them.
 *
 * @module dil-core/catalog
 */

/** Spacing steps, in 4px units. `padding={3}` is 12px. */
export const SPACE = Object.freeze({ 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48, 8: 64 })

/** Corner radius tokens. Values are the host's to decide; these are the defaults. */
export const RADIUS = Object.freeze({
  none: '0px', sm: '8px', md: '12px', lg: '16px', xl: '20px', panel: '28px', full: '999px',
})

/** Type scale. */
export const SIZE = Object.freeze({
  xs: '11px', sm: '12px', md: '14px', lg: '16px', xl: '20px', '2xl': '26px', '3xl': '34px',
})

/** Font weight scale. */
export const WEIGHT = Object.freeze({ regular: 400, medium: 500, semibold: 600, bold: 700 })

/** Semantic colour roles. A host maps each to a real colour. */
export const TONE = Object.freeze(['neutral', 'muted', 'brand', 'success', 'warn', 'error', 'info'])

/** Main-axis distribution. */
export const JUSTIFY = Object.freeze(['start', 'center', 'end', 'between', 'around'])

/** Cross-axis alignment. */
export const ALIGN = Object.freeze(['start', 'center', 'end', 'stretch', 'baseline'])

/** Surfaces, from the page base to the overlay layer. */
export const BACKGROUND = Object.freeze(['none', 'base', 'layer-1', 'layer-2', 'layer-3', 'overlay'])

const num = (description, extra) => ({ t: 'num', description, ...extra })
const bool = (description) => ({ t: 'bool', description })
const str = (description) => ({ t: 'str', description })
const any = (description) => ({ t: 'any', description })
const fn = (description) => ({ t: 'fn', description })
const space = (description) => ({ t: 'token', scale: 'space', valueType: 'number', description })
const radius = (description) => ({ t: 'token', scale: 'radius', valueType: 'string', description })
const size = (description) => ({ t: 'token', scale: 'size', valueType: 'string', description })
const weight = (description) => ({ t: 'token', scale: 'weight', valueType: 'string', description })
const tone = (description) => ({ t: 'enum', values: TONE, description })
const oneOf = (values, description) => ({ t: 'enum', values, description })
const listOf = (item, description) => ({ t: 'array', item, description })

/** Property fragments shared by more than one component. */
const P = {
  padding: space('Inner spacing step.'),
  gap: space('Space between children.'),
  border: bool('Draw a hairline border.'),
  radius: radius('Corner rounding token.'),
  background: oneOf(BACKGROUND, 'Surface token.'),
  tone: tone('Semantic colour role.'),
  align: oneOf(ALIGN, 'Cross-axis alignment.'),
  justify: oneOf(JUSTIFY, 'Main-axis distribution.'),
  wrap: bool('Wrap onto multiple lines.'),
  grow: bool('Take the remaining main-axis space.'),
  width: oneOf(['auto', 'full', 'half', 'third', 'twothirds'], 'Relative width.'),
  css: str('Raw CSS escape hatch. Prefer tokens.'),
  label: str('Visible label.'),
  name: str('Field name. Named controls are collected into the answer this card sends back.'),
  disabled: bool('Render inactive and ignore interaction.'),
  onChange: fn('Handler called with the next value.'),
}

/**
 * Every component the model may use.
 *
 * `children`: `'any'`, `'text'`, or `'none'`.
 * `composite: true` marks a component written in DIL and shipped to the sandbox
 * prebuilt, the way native ChatGPT ships its image and product components.
 *
 * Evidence: entries marked `evidence: 'tri'` are attested by all three public
 * teardowns (Thesys, Disdjj, and the two forks that derive from them).
 * Entries marked `evidence: 'extension'` are this project's own; they exist
 * because a host needs them, not because ChatGPT has them.
 */
export const COMPONENTS = {
  /* ---- layout ---- */
  box: {
    doc: 'Vertical stack. The general container.',
    children: 'any',
    props: {
      padding: P.padding, gap: P.gap, border: P.border, radius: P.radius,
      background: P.background, align: P.align, justify: P.justify,
      grow: P.grow, width: P.width, css: P.css,
    },
  },
  row: {
    doc: 'Horizontal stack of items.',
    children: 'any',
    props: {
      padding: P.padding, gap: P.gap, align: P.align, justify: P.justify,
      wrap: P.wrap, border: P.border, radius: P.radius, background: P.background,
      grow: P.grow, css: P.css,
    },
  },
  column: {
    doc: 'Vertical stack. Alias of `box` with an explicit direction.',
    children: 'any',
    props: { padding: P.padding, gap: P.gap, border: P.border, radius: P.radius, background: P.background, align: P.align, justify: P.justify, grow: P.grow, css: P.css },
  },
  grid: {
    doc: 'Even grid; `columns` sets the track count.',
    children: 'any',
    props: { columns: num('Track count, 1-6.', { min: 1, max: 6 }), gap: P.gap, padding: P.padding, css: P.css },
  },
  card: {
    doc: 'Elevated surface for one grouped idea.',
    children: 'any',
    props: { title: P.label, padding: P.padding, gap: P.gap, tone: P.tone, css: P.css },
  },
  divider: {
    doc: 'Hairline separator, optionally labelled.',
    children: 'none',
    props: { label: P.label, spacing: P.padding },
  },
  spacer: { doc: 'Fixed empty space.', children: 'none', props: { size: space('Vertical space step.') } },
  scroll: {
    doc: 'Scrollable region with a height cap.',
    children: 'any',
    props: { height: num('Height in px.', { min: 40 }), maxHeight: num('Max height in px.', { min: 40 }) },
  },
  tabs: {
    doc: 'Tab strip over `tab` children. Local state; no model round trip.',
    children: 'any',
    props: { value: str('Active tab id; bind to state for control.'), onChange: P.onChange },
  },
  tab: {
    doc: 'One panel inside `tabs`.',
    children: 'any',
    props: { id: str('Stable id, matched against `tabs.value`.'), label: P.label },
  },
  reveal: {
    doc: 'Collapsible disclosure; keeps its own open state.',
    children: 'any',
    props: { title: P.label, open: bool('Start expanded.') },
  },
  columns: {
    doc: 'Two side-by-side panes with independent widths.',
    children: 'any',
    props: { ratio: oneOf(['1:1', '2:1', '1:2', '3:1', '1:3'], 'Width ratio.'), gap: P.gap },
  },

  /* ---- typography ---- */
  title: {
    doc: 'Heading. Markdown `#`/`##`/`###` compile into this.',
    children: 'any',
    props: { size: size('Type scale.'), tone: P.tone, align: oneOf(ALIGN, 'Text alignment.') },
  },
  text: {
    doc: 'Body copy. Markdown paragraphs compile into this. Carries inline LaTeX.',
    children: 'any',
    props: {
      size: size('Type scale.'), tone: P.tone, weight: weight('Font weight.'),
      align: oneOf(ALIGN, 'Text alignment.'), mono: bool('Monospaced.'),
    },
  },
  bold: { doc: 'Strong emphasis.', children: 'any', props: { tone: P.tone } },
  italic: { doc: 'Italic emphasis.', children: 'any', props: {} },
  code: { doc: 'Inline code span.', children: 'text', props: { tone: P.tone } },
  caption: { doc: 'Small secondary line. Carries inline LaTeX.', children: 'any', props: { tone: P.tone } },
  label: { doc: 'Form-field label.', children: 'text', props: { tone: P.tone } },
  link: {
    doc: 'External or in-page link.',
    children: 'text',
    props: { href: str('Destination URL.'), onClick: P.onChange },
  },
  kbd: { doc: 'Keyboard key.', children: 'text', props: {} },
  quote: { doc: 'Quoted passage with a leading rule.', children: 'any', props: { cite: str('Attribution.') } },
  callout: {
    doc: 'Tinted note. Use `tone` for its role.',
    children: 'any',
    props: { title: P.label, tone: P.tone, icon: str('Leading glyph or icon name.') },
  },
  list: {
    doc: 'Bulleted or numbered list of `item` children.',
    children: 'any',
    props: { ordered: bool('Number the items.'), gap: P.gap },
  },
  item: { doc: 'One list entry.', children: 'any', props: { marker: str('Custom bullet text.') } },

  /* ---- math ---- */
  math: {
    doc: 'LaTeX formula as a component. Use this when the formula comes from an expression, e.g. `<math value={String.raw\`\\frac{a}{b}\`}/>`. Inline formulas in prose use \`\\(…\\)\` instead.',
    children: 'none',
    evidence: 'single',
    props: {
      value: str('The TeX source.'),
      inline: bool('Sit in a text run instead of its own block.'),
      display: bool('Force display mode; defaults to the inverse of `inline`.'),
    },
  },

  /* ---- controls: interacting with these never calls the model ---- */
  slider: {
    doc: 'Continuous range input.',
    children: 'none',
    props: {
      min: num('Lower bound.'), max: num('Upper bound.'), step: num('Increment.', { min: 0 }),
      value: num('Current value; bind to state.'), onChange: P.onChange,
      label: P.label, name: P.name, unit: str('Unit suffix, e.g. " seats".'),
      format: oneOf(['number', 'currency', 'percent'], 'Number formatting.'),
      marks: bool('Show min/max labels.'),
    },
  },
  switch: {
    doc: 'Boolean toggle.',
    children: 'none',
    props: { checked: bool('Current value.'), label: P.label, name: P.name, onChange: P.onChange, disabled: P.disabled },
  },
  checkbox: {
    doc: 'Boolean checkbox, optionally in a card row.',
    children: 'none',
    props: { checked: bool('Current value.'), label: P.label, name: P.name, description: str('Secondary line.'), onChange: P.onChange, disabled: P.disabled },
  },
  radio: {
    doc: 'Single choice from `options`.',
    children: 'none',
    props: { options: listOf(any(''), 'Choices: strings, or {value,label,description}.'), value: any('Current value.'), onChange: P.onChange, name: P.name },
  },
  'radio-group': {
    doc: 'Single choice shown as a list of rows.',
    children: 'none',
    props: { options: listOf(any(''), 'Choices.'), value: any('Current value.'), onChange: P.onChange, name: P.name, direction: oneOf(['row', 'col'], 'Layout direction.') },
  },
  segmented: {
    doc: 'Compact single choice from 2-5 `options`.',
    children: 'none',
    props: { options: listOf(any(''), 'Choices: strings, or {value,label}.'), value: any('Current value.'), onChange: P.onChange, name: P.name },
  },
  'segmented-control': {
    doc: 'Compact single choice. Live alias of `segmented`.',
    children: 'none',
    props: { options: listOf(any(''), 'Choices.'), value: any('Current value.'), onChange: P.onChange, name: P.name },
  },
  select: {
    doc: 'Dropdown single choice. Use `segmented` for 2-5 options.',
    children: 'none',
    props: { options: listOf(any(''), 'Choices.'), value: any('Current value.'), onChange: P.onChange, placeholder: str('Empty-state text.'), label: P.label, name: P.name },
  },
  input: {
    doc: 'Single-line text field.',
    children: 'none',
    props: { value: str('Current value; bind to state for control.'), onChange: P.onChange, placeholder: str('Empty-state text.'), label: P.label, name: P.name, disabled: P.disabled },
  },
  textarea: {
    doc: 'Multi-line text field.',
    children: 'none',
    props: { value: str('Current value.'), onChange: P.onChange, placeholder: str('Empty-state text.'), label: P.label, name: P.name, rows: num('Visible rows.', { min: 2, max: 12 }) },
  },
  stepper: {
    doc: 'Numeric field with minus/plus buttons.',
    children: 'none',
    props: { value: num('Current value.'), onChange: P.onChange, min: num('Lower bound.'), max: num('Upper bound.'), step: num('Increment.', { min: 0 }), label: P.label, name: P.name },
  },
  rating: {
    doc: 'Star rating.',
    children: 'none',
    props: { max: num('Star count.', { min: 1, max: 10 }), value: num('Current value.'), onChange: P.onChange, label: P.label, name: P.name },
  },
  field: {
    doc: 'Declares one name/value pair for the card answer without drawing anything.',
    children: 'none',
    props: { name: str('Field name in the answer.'), value: any('Value handed back with the answer.') },
  },
  option: {
    doc: 'One selectable tile. `choiceCard` composes these.',
    children: 'none',
    props: {
      label: P.label, description: str('Secondary line under the label.'),
      meta: str('Short right-aligned detail, e.g. a price.'),
      value: any('Opaque value handed to `onClick`.'),
      selected: bool('Draw as the current selection.'),
      tone: P.tone, disabled: P.disabled, onClick: P.onChange,
    },
  },
  button: {
    doc: 'One action. `submit` sends the card answer back to the model; `onClick` just runs locally.',
    children: 'none',
    props: {
      label: P.label,
      variant: oneOf(['primary', 'secondary', 'ghost', 'outline', 'danger'], 'Visual weight.'),
      onClick: P.onChange, disabled: P.disabled,
      submit: bool("Send this card's answer to the model as the user's reply."),
      action: str('Opaque payload handed to `onClick` when clicked.'),
    },
  },
  actions: {
    doc: 'Row of `button` children, right-aligned.',
    children: 'any',
    props: { align: oneOf(['start', 'center', 'end', 'between'], 'Distribution.'), gap: P.gap },
  },
  form: {
    doc: 'Collects every named control inside it and hands them to `onSubmit`.',
    children: 'any',
    props: { onSubmit: P.onChange, gap: P.gap, padding: P.padding, submitLabel: str('Label of the generated submit button.') },
  },

  /* ---- data display ---- */
  table: {
    doc: 'Tabular data. `columns` are headers or {key,label,align} objects.',
    children: 'none',
    props: {
      columns: listOf(any(''), 'Header labels or {key,label,align} objects.'),
      rows: listOf(any(''), 'Row arrays or objects keyed by column key.'),
      striped: bool('Zebra rows.'), compact: bool('Denser rows.'), caption: str('Table caption.'),
    },
  },
  kv: {
    doc: 'Definition list of label/value pairs.',
    children: 'none',
    props: { items: listOf(any(''), 'Array of {label, value, tone?}.'), columns: num('Layout columns.', { min: 1, max: 3 }) },
  },
  stat: {
    doc: 'One headline number with a label and an optional delta.',
    children: 'none',
    props: {
      label: P.label, value: any('The headline value.'), unit: str('Unit suffix.'),
      delta: str('Change, e.g. "+12%".'), trend: oneOf(['up', 'down', 'flat'], 'Direction of the delta.'),
      tone: P.tone, help: str('Explanatory line.'),
    },
  },
  progress: {
    doc: 'Progress or quota bar.',
    children: 'none',
    props: { value: num('Current value.'), max: num('Value at full width.'), label: P.label, tone: P.tone, showValue: bool('Print the percentage.') },
  },
  badge: {
    doc: 'Small inline status chip.',
    children: 'any',
    props: { tone: P.tone, variant: oneOf(['solid', 'soft', 'outline'], 'Fill style.'), dot: bool('Leading status dot.') },
  },
  pill: { doc: 'Neutral chip, for tags and metadata.', children: 'any', props: { tone: P.tone } },
  avatar: {
    doc: 'Person or entity mark.',
    children: 'none',
    props: { src: str('Image URL.'), name: str('Name; drives the initial fallback.'), size: oneOf(['sm', 'md', 'lg'], 'Diameter.') },
  },
  image: {
    doc: 'One image with an optional caption.',
    children: 'none',
    props: { src: str('Image URL.'), alt: str('Alternative text.'), caption: str('Caption below.'), ratio: oneOf(['auto', '1:1', '4:3', '16:9', '3:2'], 'Aspect box.'), radius: P.radius },
  },
  gallery: {
    doc: 'Image grid from `items` ({src, alt, caption?}).',
    children: 'none',
    props: { items: listOf(any(''), 'Image objects.'), columns: num('Track count.', { min: 1, max: 4 }), ratio: oneOf(['1:1', '4:3', '16:9'], 'Aspect box.') },
  },
  icon: {
    doc: 'A named glyph from the host icon set.',
    children: 'none',
    props: { name: str('Icon name, e.g. "check", "search", "sparkle".'), tone: P.tone, size: size('Glyph size.') },
  },
  chart: {
    doc: 'A real chart. Data comes from the card, never from a network call.',
    children: 'none',
    props: {
      type: oneOf(['bar', 'line', 'area', 'pie', 'donut', 'scatter'], 'Default family for every series.'),
      series: listOf(any(''), 'Series objects: {name, type?, data, tone?, smooth?, stacked?, area?, dashed?, symbolSize?}.'),
      categories: listOf(any(''), 'Category labels. Derived from the first series when omitted.'),
      height: num('Plot height in px.', { min: 60, max: 420 }),
      stacked: bool('Stack every bar/area series into one band.'),
      legend: bool('Show the legend.'),
      horizontal: bool('Lay bar charts out left-to-right.'),
      smooth: bool('Draw every line series as a smoothed curve.'),
      area: bool('Fill under every line series.'),
      symbols: bool('Draw a symbol on each line point.'),
      labels: bool('Label pie and donut slices.'),
      min: num('Lower bound of the value axis.'), max: num('Upper bound of the value axis.'),
      valueFormat: oneOf(['number', 'currency', 'percent'], 'Number formatting for axes, tooltips and labels.'),
    },
  },
  sparkline: {
    doc: 'Inline micro-chart for a number series. Drawn as one SVG path.',
    children: 'none',
    props: {
      data: listOf(any(''), 'Numbers, [x,y] pairs, or {x,y} points.'),
      tone: P.tone, height: num('Height in px.', { min: 16, max: 80 }),
      area: bool('Fill under the line.'), last: bool('Mark the final point.'),
    },
  },
  timeline: {
    doc: 'Vertical event timeline from `items`.',
    children: 'none',
    props: { items: listOf(any(''), 'Array of {title, time?, body?, tone?}.'), compact: bool('Denser rows.') },
  },
  steps: {
    doc: 'Numbered steps with a completion state.',
    children: 'none',
    props: { steps: listOf(any(''), 'Array of {title, body?, done?}.'), current: num('Active index, 0-based.') },
  },
  codeblock: {
    doc: 'Fenced code. Markdown fences compile into this.',
    children: 'any',
    props: { language: str('Language hint.'), filename: str('Optional filename header.'), wrap: bool('Soft-wrap long lines.') },
  },
  json: { doc: 'Collapsible JSON value.', children: 'none', props: { value: any('Any JSON value.'), label: P.label } },

  /* ---- composites, written in DIL and shipped to the sandbox prebuilt ---- */
  statRow: {
    doc: 'Composite: a row of stat tiles from `items` ({label, value, unit?, delta?, trend?, tone?}).',
    children: 'none',
    composite: true,
    props: { items: listOf(any(''), 'Stat descriptors.'), columns: num('Tiles per row.', { min: 1, max: 4 }) },
  },
  pricingCard: {
    doc: 'Composite: one plan tile.',
    children: 'none',
    composite: true,
    props: {
      name: str('Plan name.'), price: any('Headline price.'), period: str('Billing period, e.g. "/mo".'),
      features: listOf(any(''), 'Feature strings.'), featured: bool('Highlight as the recommended plan.'),
      fieldName: P.name, action: any('Payload raised by the call-to-action button.'), onChange: P.onChange,
    },
  },
  productCard: {
    doc: 'Composite: image, title, price, rating and a call to action.',
    children: 'none',
    composite: true,
    props: {
      image: str('Image URL.'), title: str('Product name.'), price: str('Price text.'),
      wasPrice: str('Struck-through previous price.'), rating: num('0-5 rating.', { min: 0, max: 5 }),
      reviews: num('Review count.'), badgeText: str('Corner chip text.'),
      fieldName: P.name, action: any('Payload raised by the call-to-action button.'), onChange: P.onChange,
    },
  },
  /* ---- boards: free-floating panels joined by edges ---- */

  board: {
    doc: 'A canvas of free-floating panels. Children are `node` and `edge`; everything else is placed as a bare panel. Positions come from the layout pass unless a child sets `x`/`y`.',
    children: 'any',
    evidence: 'own',
    props: {
      direction: oneOf(['right', 'down', 'left', 'up'], 'Flow direction the layout follows.'),
      layout: str('Layout engine name. Omitted, the host default (layered) is used; an unknown name falls back to it.'),
      spacing: num('Gap between ranks, in px.', { min: 8, max: 200 }),
      gap: P.gap,
      align: oneOf(['start', 'center', 'end'], 'Cross-axis alignment of the layout.'),
      padding: P.padding,
      background: P.background,
      bordered: bool('Draw a subtle dot grid behind the panels.'),
      curve: oneOf(['bezier', 'orthogonal', 'straight'], 'Default edge routing.'),
      fit: bool('Scale the board down to fit its container.'),
      height: num('Fixed board height in px.', { min: 120, max: 1200 }),
    },
  },
  node: {
    doc: 'One panel on a board. Its children are ordinary DIL, so a node can hold a title, a list, a mini chart — anything the catalog draws. Joined by `edge` through the id this node is bound to.',
    children: 'any',
    evidence: 'own',
    props: {
      id: str('Identity edges refer to. Required for a node that is connected.'),
      title: str('Heading shown above the body.'),
      tone: P.tone,
      x: num('Fixed left position in px. Omitted, the layout chooses.'),
      y: num('Fixed top position in px. Omitted, the layout chooses.'),
      width: num('Panel width in px.', { min: 120, max: 480 }),
      icon: str('Glyph shown beside the title.'),
      accent: bool('Paint the tone as a leading rule instead of a tint.'),
      href: str('Make the whole panel a link.'),
      onClick: P.onChange,
      name: P.name,
    },
  },
  edge: {
    doc: 'A connection between two nodes on the same board, by node id. Direction and shape are per-edge.',
    children: 'none',
    evidence: 'own',
    props: {
      from: str('Id of the node it leaves.'),
      to: str('Id of the node it reaches.'),
      label: str('Short text at the midpoint.'),
      tone: P.tone,
      arrow: oneOf(['end', 'both', 'none', 'start'], 'Where the arrowheads sit.'),
      dash: oneOf(['solid', 'dashed', 'dotted'], 'Line style.'),
      curve: oneOf(['bezier', 'orthogonal', 'straight'], 'Routing; defaults to the board.'),
      fromPort: str('Anchor on the source node: top, right, bottom, left.'),
      toPort: str('Anchor on the target node: top, right, bottom, left.'),
      width: num('Stroke width in px.', { min: 1, max: 4 }),
    },
  },

  choiceCard: {
    doc: 'Composite: the recommended way to ask the human to choose.',
    children: 'none',
    composite: true,
    props: {
      options: listOf(any(''), 'Array of {value, label, description?, meta?, tone?}.'),
      value: any('Selected value; bind to state.'),
      onChange: P.onChange,
      name: P.name,
      prompt: str('Question shown above the tiles.'),
      submitLabel: str('Accepted for convenience; the submit control belongs to the card footer.'),
      allowNote: bool('Offer a free-text note box. Defaults to true.'),
    },
  },
}

/** The token table behind a `token` descriptor. */
export function scaleTable(scale) {
  switch (scale) {
    case 'space': return SPACE
    case 'radius': return RADIUS
    case 'size': return SIZE
    case 'weight': return WEIGHT
    default: return {}
  }
}

/** The token names a `token` descriptor accepts, as written in DIL. */
export function scaleNames(scale) {
  return Object.keys(scaleTable(scale))
}

/** Whether a literal value satisfies one property descriptor. */
export function literalFits(spec, value) {
  switch (spec.t) {
    case 'bool': return typeof value === 'boolean'
    case 'num': return typeof value === 'number' && Number.isFinite(value)
    case 'str': return typeof value === 'string'
    case 'any': return true
    case 'fn': return true
    case 'token':
      if (typeof value !== spec.valueType) return false
      return Object.prototype.hasOwnProperty.call(scaleTable(spec.scale), value)
    case 'enum': return spec.values.includes(value)
    case 'array': return Array.isArray(value)
    default: return true
  }
}

/** A human-readable description of what one descriptor expects. */
export function describeExpected(spec) {
  switch (spec.t) {
    case 'bool': return 'a boolean'
    case 'num': return 'a number'
    case 'str': return 'a string'
    case 'any': return 'any value'
    case 'fn': return 'a handler'
    case 'token': return `one of: ${scaleNames(spec.scale).join(', ')}`
    case 'enum': return `one of: ${spec.values.join(', ')}`
    case 'array': return 'an array'
    default: return 'a value'
  }
}

/** A short description of a literal's actual type, for a diagnostic. */
export function describeLiteral(value) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

/**
 * Validate the literal properties of one element.
 *
 * @returns `{ props, diagnostics }` where `props` holds only the accepted entries.
 *   An unknown component passes everything through: the renderer will draw a
 *   placeholder for it, which is louder than silently dropping its props.
 */
export function validateProps(component, props) {
  const entry = COMPONENTS[component]
  if (entry === undefined) return { props: { ...props }, diagnostics: [] }
  const accepted = {}
  const diagnostics = []
  for (const [name, value] of Object.entries(props)) {
    const spec = entry.props[name]
    if (spec === undefined) {
      diagnostics.push({ code: 'unknown_prop', component, prop: name })
      continue
    }
    if (!literalFits(spec, value)) {
      diagnostics.push({ code: 'invalid_literal', component, prop: name, expected: describeExpected(spec), got: describeLiteral(value) })
      continue
    }
    accepted[name] = value
  }
  return { props: accepted, diagnostics }
}

/** The property names one component accepts, for composite prop destructuring. */
export function componentPropNames(name) {
  const entry = COMPONENTS[name]
  return entry === undefined ? [] : Object.keys(entry.props)
}

/** Whether the catalog knows this component. */
export function isComponent(name) {
  return COMPONENTS[name] !== undefined
}

/** Every catalog name, in catalog order. */
export function componentNames() {
  return Object.keys(COMPONENTS)
}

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
