/**
 * dil render - compile a document and draw it as a static HTML page.
 *
 * The page exists so a human can see the structure a DIL document produces
 * without a browser runtime. Two decisions follow from that:
 *
 *   * The compiler's program is evaluated with the smallest host that can run
 *     it: a jsx factory that builds plain objects, and a DIL object that hands
 *     back the constants table. Core keeps its sandboxed runtime on a separate
 *     entry precisely so compile-only surfaces never load it, and this CLI is
 *     one of those surfaces.
 *   * The drawing is deliberately plain: catalog component to HTML element,
 *     LaTeX left as TeX source inside a code element. Styling is not the point;
 *     readable structure is. A real host draws with the catalog tokens.
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { buildComposites, compileDil } from 'dil-core'
import { themeCss } from 'dil-core/theme'

const USAGE = 'usage: dil render <file.dil|-> [--out <path>] [--title <text>]'

const THEME_CSS = themeCss()


/** Marks the fragment node, so a jsx call can splat it. */
const FRAGMENT = Symbol('dil.fragment')

/**
 * Layout and text components to HTML elements; everything else is drawn by
 * dataHtml, controlHtml or the math branch. Anything absent falls back to a div.
 */
const ELEMENTS = {
  box: 'div', column: 'div', row: 'div', grid: 'div', card: 'section', spacer: 'div', scroll: 'div',
  columns: 'div', tabs: 'div', tab: 'section', reveal: 'details', divider: 'hr',
  title: 'h3', text: 'p', bold: 'strong', italic: 'em', code: 'code', caption: 'small', label: 'span',
  link: 'a', kbd: 'kbd', quote: 'blockquote', callout: 'aside', list: 'ul', item: 'li',
  actions: 'div', form: 'form', badge: 'span', pill: 'span', avatar: 'span', icon: 'span',
  codeblock: 'pre',
}

// These components carry text runs. Pretty-printing within a run changes its text,
// including visible line breaks where the theme uses white-space: pre-line.
const TEXT_FLOW = new Set([
  'title', 'text', 'bold', 'italic', 'code', 'caption', 'label', 'link', 'kbd',
  'quote', 'item', 'badge', 'pill',
])

const CONTROLS = new Set([
  'slider', 'switch', 'checkbox', 'radio', 'radio-group', 'segmented', 'segmented-control',
  'select', 'input', 'textarea', 'stepper', 'rating',
])

function className(name) {
  return 'dil-' + name
}

function esc(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function pad(depth) {
  return '  '.repeat(depth)
}

/** Skip values that carry no structure: handlers, and null from a failed expression. */
function printable(value) {
  return value !== undefined && value !== null && typeof value !== 'function'
}

/** key="value" pairs, dropping what means nothing in static HTML. */
function attrs(pairs) {
  const parts = []
  for (const [key, value] of pairs) {
    if (!printable(value) || value === false) continue
    if (value === true) { parts.push(key); continue }
    parts.push(key + '="' + esc(value) + '"')
  }
  return parts.length > 0 ? ' ' + parts.join(' ') : ''
}

/* ------------------------------------------------------------------ *
 * The minimal host
 * ------------------------------------------------------------------ */

/**
 * Build the api a compiled program closes over.
 *
 * The program calls a jsx factory per node and ends with DIL.render(...); a
 * host only has to collect plain objects, so this host is the whole contract a
 * runtime's walker would see, minus the diffing.
 *
 * @param {Record<string, string>} constants - the compiler's constant table.
 * @param {(tree: unknown) => void} sink - receives the rendered tree.
 */
function createHost(constants, sink) {
  const __dil = {
    Fragment: FRAGMENT,
    jsx(component, props) {
      const flat = []
      const push = (child) => {
        if (child === null || child === undefined || child === false || child === true) return
        if (Array.isArray(child)) { child.forEach(push); return }
        if (child !== null && typeof child === 'object' && child.type === FRAGMENT) { child.children.forEach(push); return }
        flat.push(child)
      }
      Array.prototype.slice.call(arguments, 2).forEach(push)
      return { type: component, props: props || {}, children: flat }
    },
  }
  const DIL = {
    render(tree) { sink(tree); return tree },
    useConstants() { return constants },
    useAppData(select) { return select({ opGenui: { modelDataBindings: {} } }) },
    // The hook contract is a [value, setter] pair; a static page keeps the
    // initial value and a setter that goes nowhere, so the program still runs.
    useState(initial) { return [initial, () => initial] },
    useReducer(reducer, initial) { return [initial, () => initial] },
    // Composites build dynamic children through this call.
    h(component, props, childrenList) {
      return __dil.jsx(component, props, ...(childrenList || []))
    },
  }
  return { __dil: __dil, DIL: DIL }
}

/** A host api plus a place to keep the tree the program renders. */
export function createRenderHost(constants) {
  const box = { tree: null }
  const api = createHost(constants, (tree) => { box.tree = tree })
  return { __dil: api.__dil, DIL: api.DIL, tree: () => box.tree }
}

/**
 * Evaluate the compiled program and take the tree it rendered.
 *
 * The program is written for exactly this: handlers never run, every risky
 * expression is wrapped in __dilSafe, and it asks the host for its constants
 * instead of embedding them. Evaluating it is the supported compile path, not a
 * second implementation of one.
 */
export function evaluateProgram(host, code) {
  const program = new Function('__dil', 'DIL', code)
  const returned = program(host.__dil, host.DIL)
  const tree = host.tree()
  return tree === null || tree === undefined ? returned : tree
}

/* ------------------------------------------------------------------ *
 * Tree to HTML
 * ------------------------------------------------------------------ */

function optionLabel(option) {
  if (option !== null && typeof option === 'object') {
    return printable(option.label) ? String(option.label) : printable(option.value) ? String(option.value) : ''
  }
  return printable(option) ? String(option) : ''
}

function optionValue(option) {
  if (option !== null && typeof option === 'object') return printable(option.value) ? option.value : optionLabel(option)
  return printable(option) ? option : ''
}

function rangeValue(min, max, step, base, requested) {
  if (max <= min) return min
  const value = Math.max(min, Math.min(max, requested))
  if (value === base) return value

  // Use the same decimal numbers as the HTML attributes for grid arithmetic:
  // binary rounding can move a half-step or a boundary to the wrong side.
  const decimals = [min, max, step, base, value].map((number) => {
    const [digits, power = '0'] = String(number).split('e')
    return [BigInt(digits.replace('.', '')), Number(power) - (digits.split('.')[1]?.length ?? 0)]
  })
  const power = Math.min(...decimals.map(([, exponent]) => exponent))
  const [lo, hi, increment, origin, current] = decimals.map(([digits, exponent]) =>
    digits * 10n ** BigInt(exponent - power))
  const remainder = (current - origin) % increment
  const offset = remainder < 0n ? remainder + increment : remainder
  const lower = current - offset
  const upper = lower + increment
  // When an implicit base puts the entire grid outside the interval, keep the clamped value.
  if (lower < lo && upper > hi) return value
  const nearest = lower < lo || (upper <= hi && offset * 2n >= increment) ? upper : lower
  return Number(nearest + 'e' + power)
}

/** One named control: its label, a disabled input showing the bound value. */
function controlHtml(name, props, depth) {
  const label = printable(props.label) ? esc(props.label) : ''
  if (name === 'slider') {
    const min = Number.isFinite(props.min) ? props.min : 0
    const max = Number.isFinite(props.max) ? props.max : 100
    const step = Number.isFinite(props.step) && props.step > 0 ? props.step : 1
    const requested = Number.isFinite(props.value) ? props.value : min
    // Without an explicit min, the value attribute sets the step base.
    const base = Number.isFinite(props.min) ? min : requested
    const value = rangeValue(min, max, step, base, requested)
    // Scale only when subtracting two finite bounds would overflow.
    const scale = Number.isFinite(max - min) ? 1 : 2
    const progress = max > min
      ? Math.max(0, Math.min(100, ((value / scale - min / scale) / (max / scale - min / scale)) * 100))
      : 0
    return [
      pad(depth) + '<label class="dil-el dil-slider">',
      pad(depth + 1) + '<span class="dil-el dil-slider-head"><span>' + (label || esc(name)) +
        '</span><strong class="dil-el dil-slider-value">' + esc(value) + esc(props.unit) + '</strong></span>',
      pad(depth + 1) + '<input type="range" disabled' + attrs([
        ['min', Number.isFinite(props.min) ? min : undefined],
        ['max', Number.isFinite(props.max) ? max : undefined],
        ['step', Number.isFinite(props.step) ? props.step : undefined],
        ['value', value],
        ['class', 'dil-el dil-range'],
        ['style', '--dil-range-progress: ' + progress + '%'],
      ]) + '>',
      pad(depth) + '</label>',
    ].join('\n')
  }
  const inputs = []
  if (name === 'switch' || name === 'checkbox') {
    inputs.push('<input type="checkbox" disabled' + (props.checked === true ? ' checked' : '') + '>')
  } else if (name === 'textarea') {
    inputs.push('<textarea disabled rows="' + esc(props.rows || 3) + '">' + esc(printable(props.value) ? props.value : props.placeholder) + '</textarea>')
  } else if (name === 'stepper') {
    inputs.push('<input type="number" disabled' + attrs([['value', props.value], ['min', props.min], ['max', props.max], ['step', props.step]]) + '>')
  } else if (name === 'input') {
    inputs.push('<input type="text" disabled' + attrs([['value', props.value], ['placeholder', props.placeholder]]) + '>')
  } else if (name === 'select') {
    const options = Array.isArray(props.options) ? props.options : []
    const items = options.map((option) => {
      const selected = optionValue(option) === props.value ? ' selected' : ''
      return '<option' + selected + '>' + esc(optionLabel(option)) + '</option>'
    })
    const placeholder = printable(props.placeholder) ? '<option>' + esc(props.placeholder) + '</option>' : ''
    inputs.push('<select disabled>' + placeholder + items.join('') + '</select>')
  } else if (name === 'rating') {
    const filled = Math.max(0, Number(props.value) || 0)
    const max = Math.max(1, Number(props.max) || 5)
    inputs.push('<output>' + esc('*'.repeat(Math.min(filled, max)) + '.'.repeat(Math.max(0, max - filled))) + '</output>')
  } else {
    const options = Array.isArray(props.options) ? props.options : []
    inputs.push(options.map((option) => {
      const checked = optionValue(option) === props.value ? ' checked' : ''
      return '<label class="' + className('choice') + '"><input type="radio" disabled' + checked +
        '> ' + esc(optionLabel(option)) + '</label>'
    }).join(' '))
  }
  const lines = [pad(depth) + '<label class="' + className('control') + '">', pad(depth + 1) + '<span>' + (label || esc(name)) + '</span>']
  for (const input of inputs) lines.push(pad(depth + 1) + input)
  lines.push(pad(depth) + '</label>')
  return lines.join('\n')
}

/** Components that carry data in props rather than in children. */
function dataHtml(name, props, depth) {
  if (name === 'table') {
    const columns = Array.isArray(props.columns) ? props.columns : []
    const rows = Array.isArray(props.rows) ? props.rows : []
    const head = columns.map((column) => {
      const text = column !== null && typeof column === 'object'
        ? (printable(column.label) ? column.label : column.key)
        : column
      return '<th>' + esc(text) + '</th>'
    })
    const body = rows.map((row) => {
      const cells = Array.isArray(row)
        ? row.map((cell) => '<td>' + esc(cell) + '</td>')
        : columns.map((column, index) => {
          const key = column !== null && typeof column === 'object' && printable(column.key) ? column.key : index
          return '<td>' + esc(row === null || typeof row !== 'object' ? '' : row[key]) + '</td>'
        })
      return pad(depth + 1) + '<tr>' + cells.join('') + '</tr>'
    })
    return [pad(depth) + '<table class="' + className('table') + '">', pad(depth + 1) + '<tr>' + head.join('') + '</tr>']
      .concat(body, [pad(depth) + '</table>']).join('\n')
  }
  if (name === 'kv') {
    const items = Array.isArray(props.items) ? props.items : []
    return [pad(depth) + '<dl class="' + className('kv') + '">']
      .concat(items.map((item) => pad(depth + 1) + '<dt>' + esc(item && item.label) + '</dt><dd>' + esc(item && item.value) + '</dd>'))
      .concat([pad(depth) + '</dl>']).join('\n')
  }
  if (name === 'stat') {
    const delta = printable(props.delta)
      ? ' <small>' + esc(props.delta) + (printable(props.trend) ? ' (' + esc(props.trend) + ')' : '') + '</small>'
      : ''
    return pad(depth) + '<div class="' + className('stat') + '"><span>' + esc(props.label) + '</span> ' +
      '<strong>' + esc(props.value) + esc(props.unit) + '</strong>' + delta + '</div>'
  }
  if (name === 'progress') {
    const value = Number(props.value) || 0
    const max = Number(props.max) || 100
    return pad(depth) + '<div class="' + className('progress') + '">' + esc(props.label) +
      ' <progress value="' + esc(value) + '" max="' + esc(max) + '"></progress>' +
      (props.showValue === true ? ' ' + esc(value + '/' + max) : '') + '</div>'
  }
  if (name === 'image') {
    const caption = printable(props.caption) ? '<figcaption>' + esc(props.caption) + '</figcaption>' : ''
    const alt = printable(props.alt) ? props.alt : printable(props.caption) ? props.caption : ''
    const inner = printable(props.src)
      ? '<img src="' + esc(props.src) + '" alt="' + esc(alt) + '">'
      : '<span>' + esc(alt || 'image') + '</span>'
    return pad(depth) + '<figure class="' + className('image') + '">' + inner + caption + '</figure>'
  }
  if (name === 'gallery') {
    const items = Array.isArray(props.items) ? props.items : []
    return [pad(depth) + '<div class="' + className('gallery') + '">']
      .concat(items.map((item) => pad(depth + 1) + '<img src="' + esc(item && item.src) + '" alt="' + esc(item && item.alt) + '">'))
      .concat([pad(depth) + '</div>']).join('\n')
  }
  if (name === 'timeline') {
    const items = Array.isArray(props.items) ? props.items : []
    return [pad(depth) + '<ol class="' + className('timeline') + '">']
      .concat(items.map((item) => pad(depth + 1) + '<li>' +
        (printable(item && item.time) ? esc(item.time) + ' ' : '') +
        '<strong>' + esc(item && item.title) + '</strong>' +
        (printable(item && item.body) ? ' <span>' + esc(item.body) + '</span>' : '') + '</li>'))
      .concat([pad(depth) + '</ol>']).join('\n')
  }
  if (name === 'steps') {
    const steps = Array.isArray(props.steps) ? props.steps : []
    const current = Number(props.current)
    return [pad(depth) + '<ol class="' + className('steps') + '">']
      .concat(steps.map((step, index) => pad(depth + 1) + '<li' +
        (Number.isFinite(current) && index === current ? ' class="' + className('current') + '"' : '') + '>' +
        (step && step.done === true ? '[done] ' : '') +
        '<strong>' + esc(step && step.title) + '</strong>' +
        (printable(step && step.body) ? ' <span>' + esc(step.body) + '</span>' : '') + '</li>'))
      .concat([pad(depth) + '</ol>']).join('\n')
  }
  if (name === 'sparkline') {
    return pad(depth) + '<span class="' + className('sparkline') + '">' +
      esc(JSON.stringify(Array.isArray(props.data) ? props.data : [])) + '</span>'
  }
  if (name === 'chart') {
    const shape = { type: props.type, categories: props.categories, series: props.series }
    return pad(depth) + '<pre class="' + className('chart') + '">' + esc(JSON.stringify(shape, null, 2)) + '</pre>'
  }
  if (name === 'json') {
    const head = printable(props.label) ? esc(props.label) + ': ' : ''
    return pad(depth) + '<pre class="' + className('json') + '">' + head + esc(JSON.stringify(props.value, null, 2)) + '</pre>'
  }
  if (name === 'option') {
    const meta = printable(props.meta) ? ' [' + esc(props.meta) + ']' : ''
    const description = printable(props.description) ? ' <span>' + esc(props.description) + '</span>' : ''
    return pad(depth) + '<div class="' + className('option') +
      (props.selected === true ? ' ' + className('selected') : '') + '">' +
      esc(printable(props.label) ? props.label : props.value) + meta + description + '</div>'
  }
  if (name === 'field') {
    const value = printable(props.value) ? esc(props.value) : '(empty)'
    return pad(depth) + '<span class="' + className('field-value') + '">' + esc(props.name) + ' = ' + value + '</span>'
  }
  if (name === 'button') {
    return pad(depth) + '<button' + attrs([
      ['type', props.submit === true ? 'submit' : 'button'],
      ['disabled', props.disabled === true],
    ]) + '>' + esc(printable(props.label) ? props.label : props.action) + '</button>'
  }
  return null
}

/** Plain text of a subtree, for components whose children are text. */
function textOf(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object' && node.children) return textOf(node.children)
  return ''
}

function mathHtml(props, depth) {
  const body = '<code class="' + className('tex') + '">' + esc(props.value) + '</code>'
  if (props.inline === true) return body
  return pad(depth) + '<div class="' + className('math') + '">' + body + '</div>'
}

/** A heading a real host draws from a prop; static HTML has to show it as a line. */
function titleLine(props, depth) {
  if (!printable(props.title)) return ''
  return pad(depth) + '<strong class="' + className('heading') + '">' + esc(props.title) + '</strong>'
}

function renderChildren(children, ctx, depth, inline = false) {
  return children
    .map((child) => renderNode(child, ctx, depth, inline))
    .filter((html) => html !== '')
    .join(inline ? '' : '\n')
}

/**
 * Render one node of the tree as HTML.
 *
 * @param {unknown} node - a jsx object, string, number or array.
 * @param {{ composites: Record<string, Function>, depthLimit: number }} ctx
 * @param {number} depth - tree depth, independent of HTML indentation.
 * @param {boolean} inline - omit formatting whitespace at a text boundary.
 */
export function renderNode(node, ctx, depth = 0, inline = false) {
  if (node === null || node === undefined || node === false || node === true) return ''
  const outputDepth = inline ? 0 : depth
  const indent = pad(outputDepth)
  if (typeof node === 'string' || typeof node === 'number') return indent + esc(node)
  if (Array.isArray(node)) return renderChildren(node, ctx, depth, inline)
  if (typeof node !== 'object') return indent + esc(node)
  if (node.type === FRAGMENT) return renderChildren(node.children, ctx, depth, inline)
  if (depth > ctx.depthLimit) return indent + '<!-- nesting limit -->'
  // The compiled program's root is the component function itself; a runtime
  // calls it to get the tree, and so does the renderer.
  if (typeof node.type === 'function') {
    try {
      return renderNode(node.type(node.props), ctx, depth, inline)
    } catch (error) {
      return indent + '<div class="' + className('error') + '">component failed: ' + esc(error.message) + '</div>'
    }
  }

  const name = node.type
  const props = node.props || {}
  const composite = ctx.composites[name]
  if (typeof composite === 'function') {
    try {
      return renderNode(composite(props), ctx, depth, inline)
    } catch (error) {
      return indent + '<div class="' + className('error') + '">composite ' + esc(name) + ' failed: ' + esc(error.message) + '</div>'
    }
  }

  if (name === 'math') return mathHtml(props, outputDepth)
  const data = dataHtml(name, props, outputDepth)
  if (data !== null) return data
  if (CONTROLS.has(name)) return controlHtml(name, props, outputDepth)

  const tag = ELEMENTS[name] || 'div'
  const classes = [className(name)]
  if (ELEMENTS[name] === undefined) classes.push(className('unknown'))
  const extra = []
  if (name === 'link') extra.push(['href', props.href])
  if (name === 'callout') extra.push(['title', props.title])
  if (name === 'codeblock') extra.push(['data-language', props.language])
  if (name === 'reveal' && props.open === true) extra.push(['open', true])
  if (name === 'tab') extra.push(['data-tab', props.id])
  if (name === 'tabs') extra.push(['data-value', props.value])

  if (name === 'divider') return indent + '<hr class="' + className('divider') + '">'
  if (name === 'spacer') return indent + '<div class="' + className('spacer') + '" style="height: ' + esc(props.size || 1) + 'rem"></div>'

  const open = '<' + tag + ' class="' + classes.join(' ') + '"' + attrs(extra) + '>'
  if (TEXT_FLOW.has(name)) {
    return indent + open + renderChildren(node.children, ctx, depth + 1, true) + '</' + tag + '>'
  }

  const inner = renderChildren(node.children, ctx, depth + 1)
  const heading = name === 'card' || name === 'callout' || name === 'reveal' || name === 'tab'
    ? titleLine(props, depth + 1)
    : ''
  const body = name === 'codeblock'
    ? esc(textOf(node.children))
    : [heading, inner].filter((part) => part !== '').join('\n')
  if (body === '') return indent + open + '</' + tag + '>'
  return indent + open + '\n' + body + '\n' + indent + '</' + tag + '>'
}

/* ------------------------------------------------------------------ *
 * Page
 * ------------------------------------------------------------------ */

function diagnosticLine(diagnostic) {
  let line = diagnostic.code
  for (const key of Object.keys(diagnostic)) {
    if (key === 'code') continue
    line += ' ' + key + '=' + (typeof diagnostic[key] === 'string' ? diagnostic[key] : JSON.stringify(diagnostic[key]))
  }
  return line
}

/**
 * Page chrome: the parts that are not a catalog component.
 *
 * theme.css owns the components; this owns the document around them, and it is
 * appended after the sheet so its rules win where they overlap.
 */
const PAGE_CSS = [
  '      body.dil-page-body { margin: 0; background: var(--dil-page); color: var(--dil-ink); font-family: var(--dil-font); }',
  '      .dil-page { width: 100%; max-width: 860px; margin: 0 auto; padding: 32px 24px 48px; }',
  '      .dil-meta { display: flex; flex-direction: column; gap: 6px; padding-bottom: 16px; margin-bottom: 24px; border-bottom: 1px solid var(--dil-border); }',
  '      .dil-title { font-size: var(--dil-size-xl); line-height: 1.25; }',
  '      .dil-page-summary { margin: 0; color: var(--dil-muted); font-family: var(--dil-mono); font-size: var(--dil-size-sm); line-height: 1.5; }',
  '      .dil-ok { margin: 0; color: var(--dil-success); font-size: var(--dil-size-sm); }',
  '      .dil-diagnostics { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 10px 12px; border-radius: var(--dil-radius-md); background: var(--dil-danger-soft); color: var(--dil-badge-danger); font-size: var(--dil-size-sm); list-style: none; }',
  '      .dil-diagnostics code { font-family: var(--dil-mono); }',
  '      .dil-root { display: flex; flex-direction: column; gap: 16px; min-width: 0; }',
  '      .dil-root .dil-box, .dil-root .dil-column { gap: 12px; }',
  '      .dil-root .dil-grid { gap: 12px; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); }',
  '      .dil-root .dil-table { border: 1px solid var(--dil-border); border-radius: var(--dil-radius-md); border-collapse: separate; border-spacing: 0; overflow: hidden; }',
  '      .dil-root .dil-list { gap: 6px; }',
  '      .dil-root .dil-quote > *, .dil-root blockquote.dil-quote { font-size: var(--dil-size-md); }',
  /* .dil-control itself is theme.css (the plugin and the CLI share it); only
     the static inputs the CLI writes inside it are page-local. */
  '      .dil-control > input, .dil-control > select, .dil-control > textarea { font: inherit; color: var(--dil-ink); padding: 6px 8px; border: 1px solid var(--dil-border-strong); border-radius: var(--dil-radius-sm); background: var(--dil-canvas); }',
  '      .dil-control > output { color: var(--dil-ink); font-weight: var(--dil-weight-medium); font-variant-numeric: tabular-nums; }',
  '      .dil-tex { padding: 1px 5px; border-radius: var(--dil-radius-sm); background: var(--dil-surface); font-family: var(--dil-mono); font-size: var(--dil-size-sm); color: var(--dil-ink); }',
  '      .dil-math code { display: block; padding: 10px 12px; border-radius: var(--dil-radius-md); background: var(--dil-surface); }',
  '      .dil-unknown { border: 1px dashed var(--dil-danger); }',
  '      .dil-error { color: var(--dil-badge-danger); }',
].join('\n')

/** Compile one source and produce the standalone page; pure, so tests can call it. */
export function renderDocument(source, options = {}) {
  const compiled = compileDil(String(source === undefined || source === null ? '' : source))
  const host = createRenderHost(compiled.constants)
  const composites = buildComposites({ __dil: host.__dil, DIL: host.DIL })
  const tree = evaluateProgram(host, compiled.code)
  const body = renderNode(tree, { composites: composites, depthLimit: 200 }, 0)
  const summary = 'nodes ' + compiled.stats.nodes + ', constants ' + compiled.stats.constants +
    ', statements ' + compiled.stats.statements + ', expressions ' + compiled.stats.expressions +
    ', math ' + compiled.stats.math
  const diagnostics = compiled.diagnostics.length === 0
    ? '<p class="' + className('ok') + '">no diagnostics</p>'
    : '<ul class="' + className('diagnostics') + '">' + compiled.diagnostics
      .map((diagnostic) => '<li><code>' + esc(diagnosticLine(diagnostic)) + '</code></li>')
      .join('') + '</ul>'
  const title = options.title || 'DIL structure'

  const html = [
    '<!doctype html>',
    '<html lang="en">',
    '  <head>',
    '    <meta charset="utf-8">',
    '    <meta name="viewport" content="width=device-width, initial-scale=1">',
    '    <title>' + esc(title) + '</title>',
    '    <style>',
    THEME_CSS.trimEnd(),
    PAGE_CSS,
    '    </style>',
    '  </head>',
    '  <body class="dil-el dil-page-body" data-dil-style="neo">',
    '    <div class="dil-el dil-page">',
    '      <header class="' + className('meta') + '">',
    '        <h1 class="' + className('title') + '">' + esc(title) + '</h1>',
    '        <p class="dil-page-summary">' + esc(summary) + '</p>',
    '        ' + diagnostics,
    '      </header>',
    '      <main class="' + className('root') + '">',
    body === '' ? '        <p>(empty document)</p>' : body,
    '      </main>',
    '    </div>',
    '  </body>',
    '</html>',
  ].join('\n') + '\n'

  return { html: html, stats: compiled.stats, diagnostics: compiled.diagnostics, title: title }
}

function readStdin() {
  // A terminal never closes stdin, so a bare read would hang the command.
  if (process.stdin.isTTY) throw new Error('stdin is a terminal; pass a file path or pipe the document in')
  return fs.readFileSync(0, 'utf8')
}

/** Run dil render; returns the process exit code. */
export function runRender(argv, io = { stdout: process.stdout, stderr: process.stderr }) {
  const options = { target: null, out: null, title: null }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--out' || arg === '--html' || arg === '-o') {
      const next = argv[i + 1]
      if (next === undefined) {
        io.stderr.write('dil render: ' + arg + ' needs a path\n' + USAGE + '\n')
        return 2
      }
      options.out = next
      i += 1
    } else if (arg.startsWith('--out=') || arg.startsWith('--html=')) {
      options.out = arg.slice(arg.indexOf('=') + 1)
    } else if (arg === '--title') {
      const next = argv[i + 1]
      if (next === undefined) {
        io.stderr.write('dil render: --title needs a value\n' + USAGE + '\n')
        return 2
      }
      options.title = next
      i += 1
    } else if (arg.startsWith('--title=')) {
      options.title = arg.slice('--title='.length)
    } else if (arg === '--help' || arg === '-h') {
      io.stdout.write(USAGE + '\n')
      return 0
    } else if (arg.startsWith('-') && arg !== '-') {
      io.stderr.write('dil render: unknown option ' + arg + '\n' + USAGE + '\n')
      return 2
    } else if (options.target !== null) {
      io.stderr.write('dil render: exactly one input is expected\n' + USAGE + '\n')
      return 2
    } else options.target = arg
  }

  if (options.target === null) {
    io.stderr.write(USAGE + '\n')
    return 2
  }

  let source
  try {
    source = options.target === '-' ? readStdin() : fs.readFileSync(options.target, 'utf8')
  } catch (error) {
    io.stderr.write('dil render: ' + error.message + '\n')
    return 2
  }

  let page
  try {
    page = renderDocument(source, { title: options.title || path.basename(options.target === '-' ? 'document.dil' : options.target) })
  } catch (error) {
    io.stderr.write('dil render: ' + error.message + '\n')
    return 1
  }

  if (page.diagnostics.length > 0) {
    io.stderr.write('dil render: ' + page.diagnostics.length + ' diagnostic(s); the page shows the reduced document\n')
  }

  if (options.out === null) {
    io.stdout.write(page.html)
    return 0
  }
  const target = path.resolve(options.out)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, page.html)
  io.stdout.write('wrote ' + options.out + ' (' + page.html.length + ' bytes)\n')
  return 0
}
