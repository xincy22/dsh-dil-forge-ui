/**
 * DIL — the component table.
 *
 * Every component the model may use, written in the descriptor vocabulary from
 * `contracts.js`. This module owns the table and the lookups over it, so the
 * validators cannot drift from the entries they validate.
 *
 * @module dil-core/catalog/entries
 */

import { TONE, JUSTIFY, ALIGN, BACKGROUND } from './tokens.js'
import { num, bool, str, any, fn, space, inset, typeSize, radius, size, weight, tone, oneOf, listOf, P, coerceLiteral, describeExpected, describeLiteral } from './contracts.js'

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
    doc: 'Compact horizontal bar for headers, badges, and inline controls; use `grid` for equal columns or `columns` for 2-pane splits.',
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
    props: {
      title: P.label, padding: P.padding, gap: P.gap, tone: P.tone, css: P.css,
      margin: inset('Outer margin.'),
      align: oneOf(ALIGN, 'Cross-axis alignment.'),
      variant: oneOf(['elevated', 'flat'], 'Surface elevation style.'),
    },
  },
  divider: {
    doc: 'Hairline separator, optionally labelled.',
    children: 'none',
    props: { label: P.label, spacing: P.padding, variant: oneOf(['rule', 'labeled'], 'A single rule or the labelled pair of lines.') },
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
    props: {
      value: str('Active tab id; bind to state for control.'),
      onChange: P.onChange,
      variant: oneOf(['underline', 'segmented'], 'Tab bar style.'),
    },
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
    doc: 'Two asymmetric side-by-side panes that automatically stack on narrow containers.',
    children: 'any',
    props: { ratio: oneOf(['1:1', '2:1', '1:2', '3:1', '1:3'], 'Width ratio.'), gap: P.gap },
  },

  /* ---- typography ---- */
  title: {
    doc: 'Heading. Markdown `#`/`##`/`###` compile into this.',
    children: 'any',
    props: {
      size: typeSize('Type scale.'), tone: P.tone, align: oneOf(ALIGN, 'Text alignment.'),
      level: oneOf([1, 2, 3], 'Semantic heading level; renders h1/h2/h3.'),
      marginY: inset('Block margin above and below.'),
    },
  },
  text: {
    doc: 'Body copy. Markdown paragraphs compile into this. Carries inline LaTeX.',
    children: 'any',
    props: {
      size: size('Type scale.'), tone: P.tone, weight: weight('Font weight.'),
      align: oneOf(ALIGN, 'Text alignment.'), mono: bool('Monospaced.'),
      marginY: inset('Block margin above and below.'),
    },
  },
  bold: { doc: 'Strong emphasis.', children: 'any', props: { tone: P.tone } },
  italic: { doc: 'Italic emphasis.', children: 'any', props: {} },
  code: { doc: 'Inline code span.', children: 'text', props: { tone: P.tone } },
  caption: { doc: 'Small secondary line. Carries inline LaTeX.', children: 'any', props: { tone: P.tone, marginY: inset('Block margin above and below.') } },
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
    doc: 'Checklist of `item` children (`variant="checklist"`). Use native Markdown for ordinary bullet/numbered lists and `<kv layout="row" divided>` for icon-led divided rows.',
    children: 'any',
    props: {
      ordered: bool('Number the items.'),
      gap: P.gap,
      variant: oneOf(['default', 'plain', 'divided', 'checklist'], 'List presentation style.'),
    },
  },
  item: {
    doc: 'One entry inside `list`, or one rich Markdown/DIL stage inside `timeline`.',
    children: 'any',
    props: {
      marker: str('Custom bullet text.'),
      icon: str('Leading icon name or glyph.'),
      checked: bool('Draw a completion checkmark.'),
      tone: P.tone,
      description: str('Secondary caption line.'),
      title: P.label,
      time: str('Timestamp or era label when used inside `timeline`.'),
      date: str('Alias of `time` when used inside `timeline`.'),
      badge: str('Optional status pill beside the stage title inside `timeline`.'),
      badgeTone: P.tone,
    },
  },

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
      marks: any('Show min/max labels (true) or an array of tick labels.'),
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
    props: {
      options: listOf(any(''), 'Choices: strings, or {value,label,description}.'),
      value: any('Current value.'),
      onChange: P.onChange,
      name: P.name,
      label: P.label,
      direction: oneOf(['row', 'col'], 'Layout direction.'),
    },
  },
  'radio-group': {
    doc: 'Single choice shown as a list of rows.',
    children: 'none',
    props: {
      options: listOf(any(''), 'Choices.'),
      value: any('Current value.'),
      onChange: P.onChange,
      name: P.name,
      label: P.label,
      direction: oneOf(['row', 'col'], 'Layout direction.'),
    },
  },
  segmented: {
    doc: 'Compact single choice from 2-5 `options`.',
    children: 'none',
    props: {
      options: listOf(any(''), 'Choices: strings, or {value,label}.'),
      value: any('Current value.'),
      onChange: P.onChange,
      name: P.name,
      fullWidth: bool('Stretch across the container width with equal columns.'),
      block: bool('Alias of `fullWidth`.'),
    },
  },
  'segmented-control': {
    doc: 'Compact single choice. Live alias of `segmented`.',
    children: 'none',
    props: {
      options: listOf(any(''), 'Choices.'),
      value: any('Current value.'),
      onChange: P.onChange,
      name: P.name,
      fullWidth: bool('Stretch across the container width with equal columns.'),
      block: bool('Alias of `fullWidth`.'),
    },
  },
  select: {
    doc: 'Dropdown single choice. Use `segmented` for 2-5 options.',
    children: 'none',
    props: { options: listOf(any(''), 'Choices.'), value: any('Current value.'), onChange: P.onChange, placeholder: str('Empty-state text.'), label: P.label, name: P.name },
  },
  input: {
    doc: 'Single-line text or numeric field.',
    children: 'none',
    props: {
      value: any('Current value; bind to state for control.'),
      onChange: P.onChange,
      placeholder: str('Empty-state text.'),
      label: P.label,
      name: P.name,
      disabled: P.disabled,
      type: oneOf(['text', 'number'], 'Input kind.'),
      min: num('Minimum numeric value.'),
      max: num('Maximum numeric value.'),
      step: any('Numeric increment or "any".'),
    },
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
      block: bool('Stretch to full container width.'),
      fullWidth: bool('Alias of `block`.'),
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
      columns: listOf(any(''), 'Header labels or {key,label,align} objects; align=num right-aligns digits.'),
      rows: listOf(any(''), 'Row arrays or objects keyed by column key.'),
      striped: bool('Zebra rows.'), compact: bool('Denser rows.'), caption: str('Table caption.'),
      size: oneOf(['md', '13px'], 'Body size; 13px is the dense tabular size.'),
      cellPadding: inset('Cell padding; a token or {x,y}/{top,right,bottom,left}.'),
      nowrap: bool('Keep cell text on one line.'),
    },
  },
  kv: {
    doc: 'Definition list of label/value pairs or icon-led layer rows.',
    children: 'none',
    props: {
      items: listOf(any(''), 'Array of {label, value?, description?, tone?, icon?, swatch?, href?}. Use `value` for short metrics/facts and `description` for sentence-length explanations.'),
      columns: num('Layout columns.', { min: 1, max: 3 }),
      layout: oneOf(['stack', 'row'], 'Stack key above value, or lay key and value on one horizontal row.'),
      divided: bool('Draw hairline dividers between rows.'),
    },
  },
  stat: {
    doc: 'One headline number with a label and an optional delta. Frameless by default so metrics blend with prose or sit cleanly inside a card.',
    children: 'none',
    props: {
      label: P.label, value: any('The headline value.'), unit: str('Unit suffix.'),
      delta: str('Change, e.g. "+12%".'), trend: oneOf(['up', 'down', 'flat'], 'Direction of the delta.'),
      tone: P.tone, help: str('Explanatory line.'),
      size: oneOf(['sm', 'md', 'lg'], 'Headline size; sm keeps the default, md is 21px, lg is 29px.'),
      variant: oneOf(['plain', 'card'], 'Frameless inline metric (default) or boxed tile.'),
    },
  },
  progress: {
    doc: 'Progress, quota, or proportional multi-segment bar.',
    children: 'none',
    props: {
      value: num('Current value.'), max: num('Value at full width.'),
      label: P.label, tone: P.tone, showValue: bool('Print the percentage.'),
      valueLabel: str('Explicit readout shown on the right, e.g. "14/14" or "32 bits".'),
      meta: str('Secondary label on the right of the header row, e.g. a year range.'),
      description: str('Explanatory caption underneath the bar.'),
      size: oneOf(['sm', 'md', 'lg'], 'Bar track height.'),
      segments: listOf(any(''), 'Proportional coloured segments: [{value, label?, tone?}].'),
    },
  },
  badge: {
    doc: 'Small inline status chip.',
    children: 'any',
    props: { tone: P.tone, variant: oneOf(['solid', 'soft', 'outline'], 'Fill style.'), dot: bool('Leading status dot.') },
  },
  pill: {
    doc: 'Neutral chip or colour-swatch legend item.',
    children: 'any',
    props: {
      tone: P.tone,
      size: oneOf(['sm', 'md'], 'Chip size; sm is 11px.'),
      variant: oneOf(['pill', 'swatch'], 'Rounded chip (default) or flat colour-swatch legend entry.'),
    },
  },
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
      labels: bool('Show value labels on bars, line points, or pie slices.'),
      min: num('Lower bound of the value axis.'), max: num('Upper bound of the value axis.'),
      yLog: bool('Use a base-10 logarithmic Y axis for wide exponential ranges.'),
      xType: oneOf(['category', 'numeric'], 'Treat X values as discrete categories or a continuous numeric scale.'),
      xMin: num('Lower bound of a numeric X axis.'), xMax: num('Upper bound of a numeric X axis.'),
      unit: str('Unit caption above the value axis.'),
      xLabel: str('Title below the X axis.'),
      yLabel: str('Title above the Y axis.'),
      annotations: listOf(any(''), 'Overlays: {type:"region",x1,x2,tone?} | {type:"line",x?,y?,tone?,dashed?,label?} | {type:"point",x,y,tone?,dropLine?,label?}.'),
      centerLabel: str('Primary label centred inside a donut chart.'),
      centerSub: str('Secondary unit line centred inside a donut chart.'),
      frame: bool('Draw an explicit box frame around the plot. Defaults to false (frameless).'),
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
    doc: 'Numbered vertical stage rail where each entry can be a rich Markdown + nested-DIL `<item time="..." title="..." badge="...">...</item>` region, or concise `items` data.',
    children: 'any',
    props: {
      items: listOf(any(''), 'Optional concise array of {title, time?, date?, body?, tone?, badge?, badgeTone?}; prefer rich `<item>` children when stages contain Markdown, formulas, or nested components.'),
      compact: bool('Denser rows.'),
      numbered: bool('Draw quiet stage numbers down the left rail. Defaults to true.'),
      connector: bool('Draw the continuous vertical rail that stops at the final stage. Defaults to true.'),
      timePosition: oneOf(['top', 'inline'], 'Place the time stamp above (default) or beside the title.'),
    },
  },
  steps: {
    doc: 'Compact numbered completion tracker with `current`/`done` state; use `timeline` for rich chronological or multi-stage explanations.',
    children: 'none',
    props: { steps: listOf(any(''), 'Array of {title, body?, done?}.'), current: num('Active index, 0-based.') },
  },
  codeblock: {
    doc: 'Fenced code. Markdown fences compile into this.',
    children: 'any',
    props: {
      code: str('Optional source text alternative to children.'),
      language: str('Language hint.'), filename: str('Optional filename header.'), wrap: bool('Soft-wrap long lines.'),
      copy: bool('Show a copy-source button.'), onCopy: fn('Called with the plain source text when the button is pressed.'),
      highlight: bool('Colour keywords, types and comments with token classes.'),
    },
  },
  json: { doc: 'Collapsible JSON value.', children: 'none', props: { value: any('Any JSON value.'), label: P.label } },

  /* ---- composites, written in DIL and shipped to the sandbox prebuilt ---- */
  statRow: {
    doc: 'Composite: a row of frameless or boxed stat items from `items` ({label, value, unit?, delta?, trend?, tone?}).',
    children: 'none',
    composite: true,
    props: {
      items: listOf(any(''), 'Stat descriptors.'),
      columns: num('Tiles per row.', { min: 1, max: 4 }),
      variant: oneOf(['plain', 'card'], 'Frameless inline stats (default) or boxed stat tiles.'),
    },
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
  /* ---- boards: free-floating panels, swimlanes, timelines & sequences ---- */

  board: {
    doc: 'A canvas of DIL panels, swimlanes, timeline tracks, or sequence lifelines joined by edges, with optional line-only `<svg>` skeleton backdrop. Children are `lane`, `node`, `edge`, and optional backdrop `svg`. Set `layout="layered"` (default flow & horizontal/vertical swimlanes), `layout="timeline"` (multi-track time/pipeline bars), or `layout="sequence"` (participant lifelines & message arrows).',
    children: 'any',
    evidence: 'own',
    props: {
      direction: oneOf(['right', 'down', 'left', 'up'], 'Flow direction for layered layout and swimlane orientation.'),
      layout: str('Layout engine: "layered" (default flow & swimlanes), "timeline" (multi-track time/pipeline bars), or "sequence" (participant lifelines & messages).'),
      spacing: num('Gap between ranks, in px.', { min: 8, max: 200 }),
      gap: P.gap,
      align: oneOf(['start', 'center', 'end'], 'Cross-axis alignment of the layout.'),
      padding: P.padding,
      background: P.background,
      bordered: bool('Draw a subtle dot grid behind the panels.'),
      curve: oneOf(['bezier', 'orthogonal', 'straight'], 'Default edge routing.'),
      fit: bool('Scale the board down to fit its container.'),
      height: num('Fixed board height in px.', { min: 120, max: 1200 }),
      ticks: listOf(any(''), 'Axis tick labels for layout="timeline" (e.g. ["t0","t1","t2","t3"]).'),
      regions: listOf(any(''), 'Highlight bands for layout="timeline": [{start, end, label?, tone?}].'),
    },
  },
  lane: {
    doc: 'A swimlane band (for layered/timeline boards) or participant lifeline (for sequence boards). Holds `node` children.',
    children: 'any',
    evidence: 'own',
    props: {
      id: str('Stable lane or participant id (edges reference this id in layout="sequence").'),
      title: str('Heading shown in the lane header strip or participant box.'),
      subtitle: str('Optional secondary caption under the lane title.'),
      tone: P.tone,
      icon: str('Optional icon name beside the title.'),
    },
  },
  node: {
    doc: 'One panel on a board (or one interval bar inside a `<lane>` when `layout="timeline"`). Children are ordinary DIL. Joined by `edge` through `id`.',
    children: 'any',
    evidence: 'own',
    props: {
      id: str('Identity edges refer to. Required for a node that is connected.'),
      title: str('Heading shown above the body.'),
      tone: P.tone,
      lane: str('Optional lane id when declared outside `<lane>`.'),
      start: num('Start coordinate along the time axis in layout="timeline".'),
      end: num('End coordinate along the time axis in layout="timeline".'),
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
  carousel: {
    doc: 'Horizontal scroll-snap strip of content tiles or child cards.',
    children: 'any',
    props: {
      items: listOf(any(''), 'Tiles: {title, body?, caption?, tone?}.'),
      gap: P.gap,
      label: P.label,
      itemWidth: num('Fixed slide width in px.', { min: 120, max: 480 }),
    },
  },

  /* Vector primitives. Geometry is literal data; no event or URL props exist,
   * so a document cannot attach a handler or load a remote resource here. */
  svg: {
    doc: 'SVG canvas for the primitives below.',
    children: 'any',
    props: {
      viewBox: str('SVG viewBox, e.g. "0 0 320 120".'),
      width: num('Rendered width in px.'),
      height: num('Rendered height in px.'),
      maxWidth: num('Responsive maximum width in px.'),
      align: oneOf(['start', 'center', 'end'], 'Horizontal alignment.'),
      ariaLabel: str('Accessible label.'),
      className: str('Additional host class.'),
    },
  },
  path: {
    doc: 'SVG path primitive.', children: 'none',
    props: {
      d: str('Path data.'), tone: P.tone, fill: any('Boolean or semantic paint name.'),
      stroke: any('Boolean, "none", or semantic paint name.'),
      fillOpacity: num('Fill opacity 0-1.'), strokeOpacity: num('Stroke opacity 0-1.'),
      strokeWidth: num('Stroke width.'), opacity: num('Shape opacity.'),
      dash: oneOf(['solid', 'dashed', 'dotted'], 'Stroke pattern.'),
    },
  },
  rect: {
    doc: 'SVG rectangle primitive.', children: 'none',
    props: {
      x: num(), y: num(), width: num(), height: num(), rx: num('Corner radius.'),
      tone: P.tone, fill: any('Boolean or semantic paint name.'),
      stroke: any('Boolean, "none", or semantic paint name.'),
      fillOpacity: num('Fill opacity 0-1.'), strokeOpacity: num('Stroke opacity 0-1.'),
      strokeWidth: num('Stroke width.'), opacity: num('Shape opacity.'),
      dash: oneOf(['solid', 'dashed', 'dotted'], 'Stroke pattern.'),
    },
  },
  circle: {
    doc: 'SVG circle primitive.', children: 'none',
    props: {
      cx: num(), cy: num(), r: num(), tone: P.tone, fill: any('Boolean or semantic paint name.'),
      stroke: any('Boolean, "none", or semantic paint name.'),
      fillOpacity: num('Fill opacity 0-1.'), strokeOpacity: num('Stroke opacity 0-1.'),
      strokeWidth: num('Stroke width.'), opacity: num('Shape opacity.'),
      dash: oneOf(['solid', 'dashed', 'dotted'], 'Stroke pattern.'),
    },
  },
  line: {
    doc: 'SVG line primitive.', children: 'none',
    props: {
      x1: num(), y1: num(), x2: num(), y2: num(), tone: P.tone,
      stroke: any('Boolean, "none", or semantic paint name.'),
      strokeOpacity: num('Stroke opacity 0-1.'),
      strokeWidth: num('Stroke width.'), dash: oneOf(['solid', 'dashed', 'dotted'], 'Stroke pattern.'),
      opacity: num('Shape opacity.'),
    },
  },
  polygon: {
    doc: 'SVG polygon primitive.', children: 'none',
    props: {
      points: str('Space-separated x,y vertex pairs.'), tone: P.tone,
      fill: any('Boolean or semantic paint name.'), stroke: any('Boolean, "none", or semantic paint name.'),
      fillOpacity: num('Fill opacity 0-1.'), strokeOpacity: num('Stroke opacity 0-1.'),
      strokeWidth: num('Stroke width.'), opacity: num('Shape opacity.'),
      dash: oneOf(['solid', 'dashed', 'dotted'], 'Stroke pattern.'),
    },
  },
  polyline: {
    doc: 'SVG polyline primitive.', children: 'none',
    props: {
      points: str('Space-separated x,y vertex pairs.'), tone: P.tone,
      fill: any('Boolean or semantic paint name.'), stroke: any('Boolean, "none", or semantic paint name.'),
      fillOpacity: num('Fill opacity 0-1.'), strokeOpacity: num('Stroke opacity 0-1.'),
      strokeWidth: num('Stroke width.'), opacity: num('Shape opacity.'),
      dash: oneOf(['solid', 'dashed', 'dotted'], 'Stroke pattern.'),
    },
  },
  'svg-text': {
    doc: 'SVG text primitive.', children: 'any',
    props: {
      x: num(), y: num(), text: str('Text content.'), size: any('Type scale token or px number.'),
      tone: oneOf(['neutral', 'muted', 'brand', 'success', 'warn', 'error', 'info', 'on-status'], 'Text colour role.'),
      weight: weight('Font weight.'), opacity: num('Text opacity 0-1.'),
      anchor: oneOf(['start', 'middle', 'end'], 'Text anchor.'),
    },
  },
  popover: {
    doc: 'Positioned disclosure for a short explanation and an optional source link.',
    children: 'none',
    props: {
      label: str('Trigger label.'),
      title: str('Panel heading.'),
      body: str('Panel text.'),
      href: str('Optional source link.'),
      tone: P.tone,
      variant: oneOf(['pill', 'icon'], 'Trigger presentation: compact pill or circular info icon.'),
      align: oneOf(['start', 'end'], 'Panel alignment relative to the trigger.'),
    },
  },

}

/**
 * Validate the literal properties of one element.
 *
 * @returns `{ props, diagnostics }` where `props` holds only the accepted entries.
 *   An unknown component passes everything through: the renderer will draw a
 *   placeholder for it, which is louder than silently dropping its props.
 */
const hasOwn = (obj, key) => obj !== null && obj !== undefined && Object.prototype.hasOwnProperty.call(obj, key)

export function validateProps(component, props) {
  const entry = hasOwn(COMPONENTS, component) ? COMPONENTS[component] : undefined
  if (entry === undefined) return { props: { ...props }, diagnostics: [] }
  const accepted = {}
  const diagnostics = []
  for (const [name, value] of Object.entries(props)) {
    const spec = hasOwn(entry.props, name) ? entry.props[name] : undefined
    if (spec === undefined) {
      diagnostics.push({ code: 'unknown_prop', component, prop: name })
      continue
    }
    const coerced = coerceLiteral(spec, value)
    if (!coerced.ok) {
      diagnostics.push({ code: 'invalid_literal', component, prop: name, expected: describeExpected(spec), got: describeLiteral(value) })
      continue
    }
    accepted[name] = coerced.value
  }
  return { props: accepted, diagnostics }
}

/** The property names one component accepts, for composite prop destructuring. */
export function componentPropNames(name) {
  const entry = hasOwn(COMPONENTS, name) ? COMPONENTS[name] : undefined
  return entry === undefined ? [] : Object.keys(entry.props)
}

/** Whether the catalog knows this component. */
export function isComponent(name) {
  return hasOwn(COMPONENTS, name)
}

/** Every catalog name, in catalog order. */
export function componentNames() {
  return Object.keys(COMPONENTS)
}
