/**
 * DIL - the host renderer.
 *
 * The runtime emits operations, never elements: CREATE/SET/TEXT/PLACE/REMOVE
 * against integer node ids plus one string table per batch. This module is the
 * third layer of the README's boundary table: it decodes that wire and paints
 * the catalog as elements. It holds no evaluator and no parser, so a consumer
 * that only wants to paint a card never loads the compiler by itself.
 *
 * The visual layer lives in theme.css and its vocabulary in theme.js: every
 * element carries \`dil-el\` plus component and token classes, and only the values
 * that are data (a progress width, a chart coordinate, an avatar diameter) stay
 * inline. A class the renderer emits but theme.css does not define is caught by
 * test/theme.test.mjs, so the two cannot drift.
 *
 * The composite components (statRow, pricingCard, productCard, choiceCard) are
 * expanded inside the runtime, so they arrive as the trees they produced and
 * never as component names. A name this file does not know is drawn as a
 * visible placeholder rather than dropped: a missing element with no label is
 * far harder to diagnose than a labelled one.
 *
 * The element factory is injected as option.h, so this module never imports
 * React and can be exercised outside a browser.
 */
import { COMPONENTS } from 'dil-core'
import { DEFAULT_ENGINE, layoutWith, routeEdge } from 'dil-core/layout'
import { ROOT_ID, decodeTree } from 'dil-core/ops'
import {
  SPACE,
  cx, pad, gap, marginY, radiusClass, sizeClass, weightClass,
  toneClass, fillClass, edgeClass, strokeClass, badgeToneClass,
  surfaceClass, alignClass, justifyClass, widthClass, textAlignClass,
  gridClass, kvClass, galleryClass,
} from './theme.js'

/* Nothing in this module paints a colour any more: a tone is a class
 * (`.dil-tone-brand`) and theme.css owns the value, so a scheme flip is a CSS
 * change and never a second inline value. */

/* ---- the wire ----
 *
 * core/src/ops.js owns the operation encoding and its decoder. This module
 * keeps only the per-card root container, because core's decodeTree takes the
 * root as an argument and never stores it in the node map: batches arrive one
 * at a time and a later batch still has to place children under the root the
 * earlier one filled.
 */
const roots = new WeakMap()

function rootFor(nodes) {
  let root = roots.get(nodes)
  if (root === undefined) {
    root = { id: ROOT_ID, type: '#root', props: {}, childrenOrder: [], children: [], parent: undefined }
    roots.set(nodes, root)
  }
  return root
}

/**
 * Apply one batch to a node map.
 *
 * A thin wrapper: core's decodeTree does the work, this only supplies the root
 * container that decodeTree expects from the caller.
 * @param {object} batch - { ops, strings, onHandler } as the runtime emitted it.
 * @param {Map} [nodes] - node map to update across batches.
 * @returns {{ nodes: Map, root: object }}
 */
export function decodeBatch(batch, nodes = new Map()) {
  const root = rootFor(nodes)
  const input = batch === undefined || batch === null ? { ops: [], strings: [] } : batch
  decodeTree(input, { nodes, root, onHandler: input.onHandler })
  return { nodes, root }
}

/* ---- element helpers ---- */

/**
 * The one element factory this module uses.
 *
 * \`options\` is a prop object with an optional className; the style it carries is
 * the dynamic part of the design (geometry, state), never the visual language.
 */
function el(ctx, tag, options, children, key) {
  const props = options === undefined || options === null ? {} : options
  const merged = key === undefined ? props : Object.assign({}, props, { key })
  const list = Array.isArray(children) ? children : [children]
  return ctx.h(tag, merged, list)
}

/**
 * An SVG element.
 *
 * SVG takes geometry as attributes - \`viewBox\`, \`points\`,
 * \`preserveAspectRatio\` - and an attribute folded into \`style\` is silently
 * ignored, which draws an empty box. CSS words are the exception: they go in
 * \`style\` like anywhere else, and a colour is a class (theme.css owns the
 * paint so a tone flip does not need a second inline value).
 */
function svgEl(ctx, tag, attributes, children) {
  const props = {}
  const style = {}
  for (const [name, value] of Object.entries(attributes === undefined ? {} : attributes)) {
    if (value === undefined || value === null) continue
    if (STYLE_WORDS.has(name)) style[name] = value
    else props[name] = value
  }
  if (Object.keys(style).length > 0) props.style = style
  return ctx.h(tag, props, children === undefined ? [] : children)
}

/** Attribute names that are really CSS, so \`svgEl\` routes them to \`style\`. */
const STYLE_WORDS = new Set([
  'fill', 'stroke', 'strokeWidth', 'strokeLinecap', 'strokeLinejoin', 'opacity',
  'display', 'transform', 'color', 'fontSize', 'fontWeight', 'fontFamily', 'margin',
])

/** Turn the css escape hatch into style entries; it stays inline on purpose. */
function mergeCss(css) {
  if (typeof css !== 'string' || css.trim() === '') return undefined
  const out = {}
  for (const pair of css.split(';')) {
    const at = pair.indexOf(':')
    if (at === -1) continue
    const key = pair.slice(0, at).trim()
    const value = pair.slice(at + 1).trim()
    if (key === '' || value === '') continue
    out[key.replace(/-([a-z])/g, (match, letter) => letter.toUpperCase())] = value
  }
  return Object.keys(out).length === 0 ? undefined : out
}

/** A missing token must degrade to the first step, not to an empty attribute. */
function step(value, fallback) {
  return value === undefined ? fallback : value
}

/** Class names for the layout containers, from the props the catalog validates. */
function surfaceClassNames(props, base) {
  return cx(
    'dil-el',
    base,
    pad(props.padding),
    gap(props.gap),
    props.radius === undefined ? undefined : radiusClass(props.radius, 'sm'),
    props.border === true ? 'dil-outline' : undefined,
    props.background === undefined ? undefined : surfaceClass(props.background),
    props.align === undefined ? undefined : alignClass(props.align),
    props.justify === undefined ? undefined : justifyClass(props.justify),
    props.wrap === true ? 'dil-row-wrap' : undefined,
    props.grow === true ? 'dil-grow' : undefined,
    widthClass(props.width),
  )
}

/** Class names for the two typography bearers, title and text. */
function textClassNames(props, fallbackSize, base) {
  return cx(
    'dil-el',
    base,
    props.size === undefined ? sizeClass(fallbackSize) : sizeClass(props.size, fallbackSize),
    props.tone === undefined ? undefined : toneClass(props.tone),
    props.weight === undefined ? undefined : weightClass(props.weight),
    props.align === undefined ? undefined : textAlignClass(props.align),
    props.mono === true ? 'dil-mono' : undefined,
  )
}

function kids(node, ctx) {
  return node.children.map((child) => renderNode(child, ctx))
}

function str(value, fallback) {
  if (value === undefined || value === null) return fallback === undefined ? '' : fallback
  return String(value)
}

/* ---- option lists ---- */

/** Options arrive as strings, numbers, or { value, label, description, meta }. */
function optionList(options) {
  const list = (options === undefined || options === null) ? [] : options
  const out = []
  for (let index = 0; index < list.length; index += 1) {
    const option = list[index]
    if (option === null || option === undefined) continue
    if (typeof option === 'string' || typeof option === 'number') {
      out.push({ value: option, label: String(option) })
      continue
    }
    out.push({
      value: option.value === undefined ? index : option.value,
      label: str(option.label === undefined ? (option.value === undefined ? index : option.value) : option.label),
      description: option.description,
      meta: option.meta,
    })
  }
  return out
}

/** Row of radio inputs, shared by radio and radio-group. */
function optionRows(props, ctx) {
  return optionList(props.options).map((option, index) => el(ctx, 'label', {
    className: cx('dil-el', 'dil-choice'),
  }, [
    el(ctx, 'input', {
      type: 'radio', name: props.name, checked: props.value === option.value,
      onChange: typeof props.onChange === 'function' ? () => props.onChange(option.value) : undefined,
      className: 'dil-choice-input',
    }, []),
    el(ctx, 'span', {
      className: cx('dil-el', 'dil-check-text'),
    }, [
      option.label,
      option.description === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-check-description'),
      }, str(option.description)),
    ]),
  ]))
}

function segmentedRow(props, ctx) {
  return el(ctx, 'div', {
    className: cx('dil-el', 'dil-segmented'),
  }, optionList(props.options).map((option, index) => el(ctx, 'button', {
    key: 'seg' + index, type: 'button',
    onClick: typeof props.onChange === 'function' ? () => props.onChange(option.value) : undefined,
    className: cx('dil-el', props.value === option.value ? 'dil-segmented-active' : undefined),
  }, str(option.label))))
}

/* ---- handler adapters: onChange arrives bound to the runtime dispatcher ---- */

function changeOf(handler, read) {
  if (typeof handler !== 'function') return undefined
  return (event) => handler(read(event))
}

function toggleOf(handler, current) {
  if (typeof handler !== 'function') return undefined
  return (event) => {
    const next = (event === undefined || event.target === undefined) ? !current : event.target.checked === true
    handler(next)
  }
}

function stepOf(props, direction) {
  if (typeof props.onChange !== 'function') return undefined
  return () => {
    const size = Number(props.step) || 1
    const min = props.min === undefined ? -Infinity : Number(props.min)
    const max = props.max === undefined ? Infinity : Number(props.max)
    props.onChange(Math.max(min, Math.min(max, (Number(props.value) || 0) + direction * size)))
  }
}

function formatNumber(value, format) {
  const number = Number(value)
  if (!Number.isFinite(number)) return str(value)
  if (format === 'currency') return number.toFixed(2)
  if (format === 'percent') return number.toFixed(0) + '%'
  return String(Math.round(number * 100) / 100)
}

function readFormValues(nodes, formId) {
  const values = {}
  const visit = (node) => {
    const props = node.props === undefined ? {} : node.props
    if (props.name !== undefined && props.value !== undefined) values[props.name] = props.value
    for (const child of node.children === undefined ? [] : node.children) visit(child)
  }
  const form = nodes.get(formId)
  if (form !== undefined) visit(form)
  return values
}

function textOf(node) {
  return node.children.map((child) => (child.type === '#text' ? str(child.text) : textOf(child))).join('')
}

function safeJson(value) {
  try { return JSON.stringify(value === undefined ? null : value, null, 2) } catch { return str(value) }
}

/* ---- the catalog renderers ---- */

const RENDERERS = {
  box: (node, props, ctx) => el(ctx, 'div', {
    className: surfaceClassNames(props, 'dil-box'), style: mergeCss(props.css),
  }, kids(node, ctx)),

  column: (node, props, ctx) => el(ctx, 'div', {
    className: surfaceClassNames(props, 'dil-column'), style: mergeCss(props.css),
  }, kids(node, ctx)),

  row: (node, props, ctx) => el(ctx, 'div', {
    className: cx(
      'dil-el', 'dil-row',
      pad(props.padding),
      gap(props.gap),
      props.wrap === true ? 'dil-row-wrap' : undefined,
      props.align === undefined ? undefined : alignClass(props.align),
      props.justify === undefined ? undefined : justifyClass(props.justify),
      props.grow === true ? 'dil-grow' : undefined,
      widthClass(props.width),
    ),
    style: mergeCss(props.css),
  }, kids(node, ctx)),

  grid: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-grid', gridClass(props.columns), pad(props.padding), gap(props.gap)),
    style: mergeCss(props.css),
  }, kids(node, ctx)),

  /* A card is a white surface with a hairline ring and a faint drop; the tone
   * rule is a pseudo element, so a rounded corner still clips it. */
  card: (node, props, ctx) => el(ctx, 'section', {
    className: cx(
      'dil-el', 'dil-card',
      props.tone === undefined ? undefined : cx('dil-card-edge', edgeClass(props.tone)),
      props.padding === undefined ? 'dil-pad-4' : pad(props.padding),
      props.gap === undefined ? 'dil-gap-3' : gap(props.gap),
      props.radius === undefined ? 'dil-radius-xl' : radiusClass(props.radius),
    ),
    style: mergeCss(props.css),
  }, [
    props.title === undefined ? null : el(ctx, 'div', {
      className: cx('dil-el', 'dil-card-title'),
    }, str(props.title)),
    kids(node, ctx),
  ]),

  divider: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-divider', props.spacing === undefined ? 'dil-my-2' : marginY(props.spacing)),
  }, [
    el(ctx, 'div', { className: cx('dil-el', 'dil-divider-line') }, []),
    props.label === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-divider-label'),
    }, str(props.label)),
    el(ctx, 'div', { className: cx('dil-el', 'dil-divider-line') }, []),
  ]),

  spacer: (node, props) => ({ spacer: SPACE[step(props.size, 2)] === undefined ? SPACE[2] + 'px' : SPACE[step(props.size, 2)] + 'px' }),

  scroll: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-scroll'),
    style: {
      maxHeight: props.maxHeight === undefined ? undefined : props.maxHeight + 'px',
      height: props.height === undefined ? undefined : props.height + 'px',
    },
  }, kids(node, ctx)),

  columns: (node, props, ctx) => {
    const parts = str(props.ratio, '1:1').split(':')
    return el(ctx, 'div', {
      className: cx('dil-el', 'dil-columns', gap(props.gap)),
    }, node.children.map((child, index) => el(ctx, 'div', {
      key: 'col' + index,
      className: cx('dil-el', 'dil-columns-col'),
      style: { flex: Number(parts[index]) || 1 },
    }, renderNode(child, ctx))))
  },

  tabs: (node, props, ctx) => {
    const matches = node.children.filter((child) => child.props.id === props.value)
    const active = matches[0] === undefined ? node.children[0] : matches[0]
    return el(ctx, 'div', {
      className: cx('dil-el', 'dil-tabs'),
    }, [
      el(ctx, 'div', { className: cx('dil-el', 'dil-tabs-bar') }, node.children.map((child) => el(ctx, 'span', {
        key: 'tab' + child.id,
        className: cx('dil-el', 'dil-tab-item', child === active ? 'dil-tab-active' : undefined),
      }, str(child.props.label)))),
      el(ctx, 'div', { className: cx('dil-el', 'dil-tabs-body') },
        active === undefined ? [] : kids(active, ctx)),
    ])
  },

  tab: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-tab-panel'), style: mergeCss(props.css),
  }, kids(node, ctx)),

  reveal: (node, props, ctx) => el(ctx, 'details', {
    open: props.open === true,
    className: cx('dil-el', 'dil-reveal'),
  }, [
    el(ctx, 'summary', { className: cx('dil-el', 'dil-reveal-summary') }, str(props.title)),
    el(ctx, 'div', { className: cx('dil-el', 'dil-reveal-body', 'dil-gap-2') }, kids(node, ctx)),
  ]),

  title: (node, props, ctx) => el(ctx, 'h3', {
    className: textClassNames(props, '2xl', 'dil-title'),
  }, kids(node, ctx)),

  text: (node, props, ctx) => el(ctx, 'p', {
    className: textClassNames(props, 'md', 'dil-text'),
  }, kids(node, ctx)),

  bold: (node, props, ctx) => el(ctx, 'strong', {
    className: cx('dil-el', 'dil-bold', props.tone === undefined ? undefined : toneClass(props.tone)),
  }, kids(node, ctx)),

  italic: (node, props, ctx) => el(ctx, 'em', {
    className: cx('dil-el', 'dil-italic'),
  }, kids(node, ctx)),

  code: (node, props, ctx) => el(ctx, 'code', {
    className: cx('dil-el', 'dil-code', props.tone === undefined ? undefined : toneClass(props.tone)),
  }, kids(node, ctx)),

  caption: (node, props, ctx) => el(ctx, 'span', {
    className: textClassNames({ size: 'sm' }, 'sm', 'dil-caption'),
  }, kids(node, ctx)),

  label: (node, props, ctx) => el(ctx, 'span', {
    className: textClassNames({ size: 'sm', weight: 'medium' }, 'sm', 'dil-label'),
  }, kids(node, ctx)),

  link: (node, props, ctx) => el(ctx, 'a', {
    href: props.href,
    className: cx('dil-el', 'dil-link'),
  }, kids(node, ctx)),

  kbd: (node, props, ctx) => el(ctx, 'kbd', {
    className: cx('dil-el', 'dil-kbd'),
  }, kids(node, ctx)),

  quote: (node, props, ctx) => el(ctx, 'blockquote', {
    className: cx('dil-el', 'dil-quote'),
  }, [
    kids(node, ctx),
    props.cite === undefined ? null : el(ctx, 'cite', {
      className: cx('dil-el', 'dil-quote-cite'),
    }, str(props.cite)),
  ]),

  callout: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-callout', 'dil-gap-1', edgeClass(step(props.tone, 'info'), 'info')),
  }, [
    props.title === undefined ? null : el(ctx, 'div', {
      className: cx('dil-el', 'dil-callout-title'),
    }, [
      props.icon === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-callout-icon'),
      }, str(props.icon)),
      str(props.title),
    ]),
    kids(node, ctx),
  ]),

  list: (node, props, ctx) => el(ctx, props.ordered === true ? 'ol' : 'ul', {
    className: cx('dil-el', 'dil-list', gap(props.gap), props.ordered === true ? 'dil-list-ordered' : undefined),
  }, kids(node, ctx)),

  item: (node, props, ctx) => el(ctx, 'li', {
    className: cx('dil-el', 'dil-item', props.marker === undefined ? undefined : 'dil-item-bare'),
  }, [
    props.marker === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-item-marker'),
    }, str(props.marker)),
    kids(node, ctx),
  ]),

  /* A formula is left as source for the host to typeset; the block switch is
   * geometry, so it stays inline and a preview can read it. */
  math: (node, props, ctx) => {
    const block = props.display === true || props.inline === false
    return el(ctx, 'span', {
      className: cx('dil-el', block ? 'dil-math' : 'dil-inline-math'),
      style: { display: block ? 'block' : 'inline-block' },
    }, str(props.value))
  },

  slider: (node, props, ctx) => {
    // Where the value sits between min and max, as a percentage. The CSS rail
    // paints a filled portion up to this point so the number is readable at a
    // glance instead of being inferred from a thumb on a uniform track.
    const min = Number(props.min) || 0
    const max = Number(props.max) === 0 ? 0 : (Number(props.max) || 100)
    const value = Number(props.value) || 0
    const progress = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0
    return el(ctx, 'label', {
      className: cx('dil-el', 'dil-slider'),
    }, [
      el(ctx, 'span', { className: cx('dil-el', 'dil-slider-head') }, [
        el(ctx, 'span', undefined, str(props.label)),
        el(ctx, 'strong', {
          className: cx('dil-el', 'dil-slider-value'),
        }, formatNumber(props.value, props.format) + str(props.unit)),
      ]),
      el(ctx, 'input', {
        type: 'range', min: props.min, max: props.max, step: props.step,
        value: props.value === undefined ? 0 : props.value,
        onChange: changeOf(props.onChange, (event) => Number(event.target.value)),
        className: cx('dil-el', 'dil-range'),
        style: { '--dil-range-progress': progress + '%' },
      }, []),
    props.marks === true ? el(ctx, 'span', {
      className: cx('dil-el', 'dil-slider-marks'),
    }, [str(props.min), str(props.max)]) : null,
    ])
  },

  /* The knob's offset is the switch's state, so it stays inline; everything
   * else (the pill, the knob's size, the hover and focus rings) is CSS. */
  switch: (node, props, ctx) => el(ctx, 'label', {
    className: cx('dil-el', 'dil-switch', props.disabled === true ? 'dil-switch-disabled' : undefined),
  }, [
    el(ctx, 'button', {
      type: 'button', role: 'switch', 'aria-checked': props.checked === true,
      disabled: props.disabled === true,
      onClick: props.disabled === true ? undefined : toggleOf(props.onChange, props.checked === true),
      className: cx('dil-el', 'dil-switch-track'),
    }, el(ctx, 'span', {
      className: cx('dil-el', 'dil-switch-knob'),
      style: { left: props.checked === true ? 19 : 3 },
    }, [])),
    props.label === undefined ? null : el(ctx, 'span', undefined, str(props.label)),
  ]),

  checkbox: (node, props, ctx) => el(ctx, 'label', {
    className: cx('dil-el', 'dil-check'),
  }, [
    el(ctx, 'input', {
      type: 'checkbox', checked: props.checked === true, disabled: props.disabled === true,
      onChange: toggleOf(props.onChange, props.checked === true),
      className: cx('dil-el', 'dil-check-input'),
    }, []),
    el(ctx, 'span', { className: cx('dil-el', 'dil-check-text') }, [
      str(props.label),
      props.description === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-check-description'),
      }, str(props.description)),
    ]),
  ]),

  radio: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-choice-group'),
  }, optionRows(props, ctx)),

  'radio-group': (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-choice-group', props.direction === 'row' ? 'dil-choice-row' : undefined),
  }, optionRows(props, ctx)),

  segmented: (node, props, ctx) => segmentedRow(props, ctx),
  'segmented-control': (node, props, ctx) => segmentedRow(props, ctx),

  /* Fields: a caption above a canvas control with a hairline ring. */
  select: (node, props, ctx) => el(ctx, 'label', {
    className: cx('dil-el', 'dil-field'),
  }, [
    props.label === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-field-label'),
    }, str(props.label)),
    el(ctx, 'select', {
      value: props.value === undefined ? '' : props.value,
      onChange: changeOf(props.onChange, (event) => event.target.value),
      className: cx('dil-el', 'dil-select'),
    }, [
      props.placeholder === undefined ? null : el(ctx, 'option', { value: '' }, str(props.placeholder)),
      optionList(props.options).map((option, index) => el(ctx, 'option', { key: 'o' + index, value: option.value }, option.label)),
    ]),
  ]),

  input: (node, props, ctx) => el(ctx, 'label', {
    className: cx('dil-el', 'dil-field'),
  }, [
    props.label === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-field-label'),
    }, str(props.label)),
    el(ctx, 'input', {
      type: 'text', value: props.value === undefined ? '' : props.value,
      placeholder: props.placeholder, disabled: props.disabled === true,
      onChange: changeOf(props.onChange, (event) => event.target.value),
      className: cx('dil-el', 'dil-input'),
    }, []),
  ]),

  textarea: (node, props, ctx) => el(ctx, 'label', {
    className: cx('dil-el', 'dil-field'),
  }, [
    props.label === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-field-label'),
    }, str(props.label)),
    el(ctx, 'textarea', {
      value: props.value === undefined ? '' : props.value,
      placeholder: props.placeholder, rows: props.rows === undefined ? 3 : props.rows,
      onChange: changeOf(props.onChange, (event) => event.target.value),
      className: cx('dil-el', 'dil-textarea'),
    }, []),
  ]),

  stepper: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-stepper'),
  }, [
    props.label === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-stepper-label'),
    }, str(props.label)),
    el(ctx, 'button', {
      type: 'button', onClick: stepOf(props, -1),
      className: cx('dil-el', 'dil-stepper-button'),
    }, '-'),
    el(ctx, 'span', {
      className: cx('dil-el', 'dil-stepper-value'),
    }, str(props.value, '0')),
    el(ctx, 'button', {
      type: 'button', onClick: stepOf(props, 1),
      className: cx('dil-el', 'dil-stepper-button'),
    }, '+'),
  ]),

  rating: (node, props, ctx) => {
    const max = Math.max(1, Math.min(Number(props.max) || 5, 10))
    const value = Number(props.value) || 0
    const stars = []
    for (let index = 1; index <= max; index += 1) {
      stars.push(el(ctx, 'button', {
        key: 'star' + index, type: 'button', 'aria-label': index + ' / ' + max,
        onClick: typeof props.onChange === 'function' ? () => props.onChange(index) : undefined,
        className: cx('dil-el', index <= value ? 'dil-rating-on' : undefined),
      }, index <= value ? '\u2605' : '\u2606'))
    }
    return el(ctx, 'div', { className: cx('dil-el', 'dil-rating') }, stars)
  },

  option: (node, props, ctx) => el(ctx, 'button', {
    type: 'button',
    className: cx(
      'dil-el', 'dil-option',
      props.selected === true ? 'dil-option-selected' : undefined,
      props.disabled === true ? 'dil-option-disabled' : undefined,
    ),
    onClick: props.disabled === true || typeof props.onClick !== 'function'
      ? undefined : () => props.onClick(props.value),
  }, [
    el(ctx, 'span', {
      className: cx('dil-el', 'dil-option-head'),
    }, [
      str(props.label),
      props.meta === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-option-meta'),
      }, str(props.meta)),
    ]),
    props.description === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-option-description'),
    }, str(props.description)),
  ]),

  /* field draws nothing: its value belongs to the card answer, not the page. */
  field: () => null,

  button: (node, props, ctx) => el(ctx, 'button', {
    type: props.submit === true ? 'submit' : 'button',
    className: cx('dil-el', 'dil-button', 'dil-button-' + buttonVariant(props.variant)),
    onClick: props.disabled === true || typeof props.onClick !== 'function'
      ? undefined : () => props.onClick(props.action),
  }, str(props.label)),

  actions: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-actions', gap(props.gap), props.align === undefined ? 'dil-justify-end' : justifyClass(props.align)),
  }, kids(node, ctx)),

  form: (node, props, ctx) => el(ctx, 'form', {
    className: cx('dil-el', 'dil-form', 'dil-gap-3', pad(props.padding)),
    onSubmit: (event) => {
      if (event !== undefined && typeof event.preventDefault === 'function') event.preventDefault()
      if (typeof props.onSubmit === 'function') props.onSubmit(readFormValues(ctx.nodes, node.id))
    },
  }, [
    kids(node, ctx),
    el(ctx, 'button', {
      type: 'submit',
      className: cx('dil-el', 'dil-button', 'dil-button-primary', 'dil-submit'),
    }, str(props.submitLabel, 'Submit')),
  ]),

  table: (node, props, ctx) => {
    const columns = props.columns === undefined ? [] : props.columns
    const label = (column, index) => {
      if (typeof column === 'string') return column
      if (column === null || column === undefined) return String(index)
      if (column.label !== undefined) return str(column.label)
      if (column.key !== undefined) return str(column.key)
      return String(index)
    }
    const cell = (row, column, index) => {
      if (row === null || row === undefined) return ''
      if (Array.isArray(row)) return row[index] === undefined ? '' : row[index]
      const key = typeof column === 'string' ? column
        : column === null || column === undefined ? index : column.key === undefined ? index : column.key
      return row[key] === undefined ? '' : row[key]
    }
    const alignOf = (column) => {
      if (column === null || typeof column !== 'object' || column.align === undefined) return undefined
      return textAlignClass(column.align)
    }
    const header = columns.map((column, index) => el(ctx, 'th', {
      key: 'h' + index,
      className: cx('dil-el', alignOf(column)),
    }, label(column, index)))
    const rows = (props.rows === undefined ? [] : props.rows).map((row, rowIndex) => el(ctx, 'tr', {
      key: 'r' + rowIndex,
    }, columns.map((column, columnIndex) => el(ctx, 'td', {
      key: 'c' + columnIndex,
      className: cx('dil-el', alignOf(column)),
    }, String(cell(row, column, columnIndex))))))
    return el(ctx, 'div', {
      className: cx('dil-el', 'dil-table-wrap', 'dil-gap-1'),
    }, [
      el(ctx, 'table', {
        className: cx(
          'dil-el', 'dil-table',
          props.compact === true ? 'dil-table-compact' : undefined,
          props.striped === true ? 'dil-table-striped' : undefined,
        ),
      }, [
        el(ctx, 'thead', undefined, el(ctx, 'tr', undefined, header)),
        el(ctx, 'tbody', undefined, rows),
      ]),
      props.caption === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-table-caption'),
      }, str(props.caption)),
    ])
  },

  kv: (node, props, ctx) => el(ctx, 'dl', {
    className: cx('dil-el', 'dil-kv', kvClass(props.columns)),
  }, (props.items === undefined ? [] : props.items).map((item, index) => el(ctx, 'div', {
    key: 'kv' + index,
    className: cx('dil-el', 'dil-kv-item'),
  }, [
    el(ctx, 'dt', { className: cx('dil-el', 'dil-kv-key') }, str(item === null || item === undefined ? '' : item.label)),
    el(ctx, 'dd', {
      className: cx('dil-el', 'dil-kv-value', item !== null && item !== undefined && item.tone !== undefined ? toneClass(item.tone) : undefined),
    }, str(item === null || item === undefined ? '' : item.value)),
  ]))),

  stat: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-stat'),
  }, [
    el(ctx, 'span', { className: cx('dil-el', 'dil-stat-label') }, str(props.label)),
    el(ctx, 'span', { className: cx('dil-el', 'dil-stat-value') }, [
      el(ctx, 'strong', {
        className: cx('dil-el', 'dil-stat-number', props.tone === undefined ? undefined : toneClass(props.tone)),
      }, str(props.value)),
      props.unit === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-stat-unit'),
      }, str(props.unit)),
      props.delta === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-stat-delta', 'dil-stat-delta-' + statTrend(props.trend)),
      }, str(props.delta)),
    ]),
    props.help === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-stat-help'),
    }, str(props.help)),
  ]),

  /* The percentage is data: the width stays inline and animates to its value. */
  progress: (node, props, ctx) => {
    const max = Number(props.max) || 100
    const value = Math.max(0, Math.min(Number(props.value) || 0, max))
    const percent = Math.round((value / max) * 100)
    return el(ctx, 'div', {
      className: cx('dil-el', 'dil-progress'),
    }, [
      props.label === undefined && props.showValue !== true ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-progress-head'),
      }, [
        el(ctx, 'span', undefined, str(props.label)),
        props.showValue === true ? el(ctx, 'strong', {
          className: cx('dil-el', 'dil-progress-value'),
        }, percent + '%') : '',
      ]),
      el(ctx, 'div', { className: cx('dil-el', 'dil-progress-track') }, el(ctx, 'div', {
        className: cx('dil-el', 'dil-progress-bar', fillClass(props.tone)),
        style: { width: percent + '%' },
      }, [])),
    ])
  },

  badge: (node, props, ctx) => el(ctx, 'span', {
    className: cx(
      'dil-el', 'dil-badge',
      badgeToneClass(props.tone),
      props.variant === 'solid' ? 'dil-badge-solid' : props.variant === 'outline' ? 'dil-badge-outline' : undefined,
    ),
  }, [
    props.dot === true ? el(ctx, 'span', { className: cx('dil-el', 'dil-badge-dot') }, []) : null,
    kids(node, ctx),
  ]),

  pill: (node, props, ctx) => el(ctx, 'span', {
    className: cx('dil-el', 'dil-pill', props.tone === undefined ? undefined : toneClass(props.tone)),
  }, kids(node, ctx)),

  /* The diameter is a token, so it is a class; a source image fills it. */
  avatar: (node, props, ctx) => {
    const size = props.size === 'lg' ? 'dil-avatar-lg' : props.size === 'sm' ? 'dil-avatar-sm' : 'dil-avatar-md'
    if (props.src !== undefined) {
      return el(ctx, 'span', { className: cx('dil-el', 'dil-avatar', size) }, el(ctx, 'img', {
        src: props.src, alt: str(props.name),
      }, []))
    }
    return el(ctx, 'span', { className: cx('dil-el', 'dil-avatar', size) },
      str(props.name, '?').trim().slice(0, 1).toUpperCase())
  },

  image: (node, props, ctx) => el(ctx, 'figure', {
    className: cx('dil-el', 'dil-image'),
  }, [
    el(ctx, 'img', {
      src: props.src, alt: str(props.alt), loading: 'lazy',
      className: cx('dil-el', props.radius === undefined ? 'dil-radius-md' : radiusClass(props.radius, 'md')),
    }, []),
    props.caption === undefined ? null : el(ctx, 'figcaption', {
      className: cx('dil-el', 'dil-image-caption'),
    }, str(props.caption)),
  ]),

  gallery: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-gallery', galleryClass(props.columns)),
  }, (props.items === undefined ? [] : props.items).map((item, index) => el(ctx, 'figure', {
    key: 'g' + index,
    className: cx('dil-el', 'dil-gallery-item'),
  }, [
    el(ctx, 'img', {
      src: item === null || item === undefined ? undefined : item.src,
      alt: item === null || item === undefined ? '' : str(item.alt),
      loading: 'lazy',
    }, []),
    item === null || item === undefined || item.caption === undefined
      ? null : el(ctx, 'figcaption', {
        className: cx('dil-el', 'dil-gallery-caption'),
      }, str(item.caption)),
  ]))),

  icon: (node, props, ctx) => el(ctx, 'span', {
    className: cx('dil-el', 'dil-icon', props.tone === undefined ? undefined : toneClass(props.tone)),
  }, str(props.name, '\u2022').slice(0, 2)),

  /* The catalog's chart props are shaped for a plotting library this host does
   * not ship. One series is drawn as a line; anything else says so, because a
   * silently blank plot area is worse than an explicit sentence. Only the
   * coordinates stay inline: they are the series. */
  chart: (node, props, ctx) => {
    const series = (props.series === undefined ? [] : props.series)
      .filter((entry) => entry !== null && entry !== undefined)
    const data = series.length === 0 || series[0].data === undefined ? [] : series[0].data
    const height = Math.max(60, Math.min(Number(props.height) || 160, 420))
    const values = data.map((value) => {
      if (typeof value === 'number') return value
      if (Array.isArray(value)) return Number(value[1]) || 0
      if (value === null || value === undefined) return 0
      return Number(value.y) || 0
    })
    const high = Math.max(1, ...values.map((value) => Math.abs(value)))
    const points = values.map((value, index) => (index / Math.max(1, values.length - 1)) * 320 + ',' + (height - (value / high) * (height - 8))).join(' ')
    const bars = props.type === 'line' || props.type === 'area'
      ? []
      : values.map((value, index) => svgEl(ctx, 'rect', {
        key: 'bar' + index,
        x: index * (320 / Math.max(1, values.length)) + 6,
        y: height - (value / high) * (height - 8),
        width: Math.max(2, 320 / Math.max(1, values.length) - 12),
        height: (value / high) * (height - 8),
        rx: 2,
        fill: 'var(--dil-brand)',
      }, []))
    return el(ctx, 'figure', {
      className: cx('dil-el', 'dil-chart'),
    }, [
      points === ''
        ? el(ctx, 'div', { className: cx('dil-el', 'dil-chart-empty') }, 'chart: no series to draw')
        : el(ctx, 'div', { className: cx('dil-el', 'dil-chart-frame') }, [
          svgEl(ctx, 'svg', {
            viewBox: '0 0 320 ' + height,
            preserveAspectRatio: 'none',
            style: { height: height + 'px' },
          }, [
            svgEl(ctx, 'polyline', {
              points,
              fill: 'none',
              strokeWidth: 2,
              'vector-effect': 'non-scaling-stroke',
              className: 'dil-stroke-brand',
            }, []),
            ...bars,
          ]),
          el(ctx, 'div', { className: cx('dil-el', 'dil-chart-axis') }, []),
        ]),
      props.legend === true && series.length > 0
        ? el(ctx, 'figcaption', { className: cx('dil-el', 'dil-chart-legend') },
          series.map((entry, index) => el(ctx, 'span', { key: 'lg' + index }, str(entry.name, 'series ' + (index + 1))))
        )
        : null,
    ])
  },

  sparkline: (node, props, ctx) => {
    const data = props.data === undefined ? [] : props.data
    const values = data.map((point) => {
      if (typeof point === 'number') return point
      if (Array.isArray(point)) return Number(point[1]) || 0
      if (point === null || point === undefined) return 0
      return Number(point.y) || 0
    })
    const high = Math.max(1, ...values.map((value) => Math.abs(value)))
    const height = Math.max(16, Math.min(Number(props.height) || 28, 80))
    const tone = sparkTone(props.tone)
    const points = values.map((value, index) => (index / Math.max(1, values.length - 1)) * 120 + ',' + (height - (value / high) * (height - 4))).join(' ')
    /* An area fill closes the line down to the baseline; it is the same series,
     * so it goes in the fill class that carries the tone at low opacity. */
    const area = props.area === true && points !== ''
      ? svgEl(ctx, 'polygon', {
        key: 'area',
        points: '0,' + height + ' ' + points + ' 120,' + height,
        className: 'dil-area-fill dil-area-' + tone,
      }, [])
      : null
    return svgEl(ctx, 'svg', {
      viewBox: '0 0 120 ' + height,
      width: 120,
      height,
      preserveAspectRatio: 'none',
      className: 'dil-sparkline',
    }, [
      area,
      svgEl(ctx, 'polyline', {
        points,
        fill: 'none',
        strokeWidth: 1.5,
        className: 'dil-stroke-' + tone,
      }, []),
    ])
  },

  /* ---- boards ---- */

  /**
   * A canvas of floating panels joined by edges.
   *
   * A node's children are rendered by the ordinary path, so a panel can hold a
   * title, a list, a chart — anything in the catalog. Only the placement differs:
   * the panel is absolutely positioned, and the edges are drawn in one SVG layer
   * underneath them.
   *
   * There is no diagram type here: the layout takes a list of boxes and a list of
   * connections, so the same board draws a flow, a dependency graph or a
   * mind-map without the renderer knowing which one it is.
   */
  board: (node, props, ctx) => {
    const children = node.children === undefined ? [] : node.children
    const nodes = children.filter((child) => child !== null && child !== undefined && child.type === 'node')
    const edges = children.filter((child) => child !== null && child !== undefined && child.type === 'edge')
    const loose = children.filter((child) => child !== null && child !== undefined && child.type !== 'node' && child.type !== 'edge')

    const gapStep = props.gap === undefined ? 8 : nz(SPACE[props.gap])
    const direction = props.direction === undefined ? 'right' : String(props.direction)
    const curve = props.curve === undefined ? 'bezier' : String(props.curve)
    const padding = props.padding === undefined ? 16 : nz(SPACE[props.padding])

    // A node's box comes from the props it declared. Measuring real text here
    // would need the DOM, and the renderer is a pure function of the wire.
    const boxes = nodes.map((child, index) => ({
      id: String(child.props.id === undefined ? 'node-' + index : child.props.id),
      width: Number(child.props.width) > 0 ? Number(child.props.width) : 220,
      height: nodeHeight(child),
      x: typeof child.props.x === 'number' ? child.props.x : undefined,
      y: typeof child.props.y === 'number' ? child.props.y : undefined,
    }))

    const links = edges.map((child) => ({
      from: String(child.props.from === undefined ? '' : child.props.from),
      to: String(child.props.to === undefined ? '' : child.props.to),
      props: child.props,
      child,
    })).filter((link) => link.from !== '' && link.to !== '')

    const laid = layoutWith(
      props.layout === undefined ? DEFAULT_ENGINE : String(props.layout),
      boxes,
      links,
      {
        direction,
        gap: gapStep + 16,
        rankGap: Number(props.spacing) > 0 ? Number(props.spacing) : undefined,
      },
    )

    const panels = nodes.map((child, index) => {
      const id = String(child.props.id === undefined ? 'node-' + index : child.props.id)
      const box = laid.positions.get(id)
      if (box === undefined) return null
      const place = {
        position: 'absolute',
        left: box.x + 'px',
        top: box.y + 'px',
        width: box.width + 'px',
        minHeight: box.height + 'px',
      }
      return el(ctx, 'div', {
        key: 'board-node-' + id,
        className: cx('dil-el', 'dil-board-node', child.props.tone === undefined ? undefined : toneClass(child.props.tone)),
      }, [
        el(ctx, 'div', { className: cx('dil-el', 'dil-board-node-inner'), style: place }, renderNode(child, ctx)),
      ])
    })

    const drawn = []
    for (const link of links) {
      const fromBox = laid.positions.get(link.from)
      const toBox = laid.positions.get(link.to)
      if (fromBox === undefined || toBox === undefined) continue
      const route = routeEdge(fromBox, toBox, {
        curve: link.props.curve === undefined ? curve : String(link.props.curve),
        fromPort: link.props.fromPort,
        toPort: link.props.toPort,
      })
      const stroke = link.props.tone === undefined ? undefined : strokeClass(link.props.tone)
      drawn.push(svgEl(ctx, 'path', {
        key: 'board-edge-' + link.from + '-' + link.to,
        d: route.path,
        fill: 'none',
        className: cx('dil-edge-line', stroke),
        'data-arrow': link.props.arrow === undefined ? 'end' : String(link.props.arrow),
        'data-dash': link.props.dash === undefined ? 'solid' : String(link.props.dash),
        // The marker reference is inline because it names an id inside this same
        // SVG: theme.css must stay free of url() so a page can inline it without
        // resolving anything.
        style: markerStyle(link.props.arrow === undefined ? 'end' : String(link.props.arrow)),
      }, []))
    }

    // No floor on the canvas: a board is embedded anywhere, and one that refused
    // to be small would push a scrollbar onto a narrow cell. The renderer only
    // guarantees a non-zero size so a single node still draws.
    const width = Math.max(1, Math.ceil(laid.width + padding * 2))
    const height = Math.max(1, Math.ceil(laid.height + padding * 2))

    return el(ctx, 'div', {
      className: cx('dil-el', 'dil-board', props.bordered === true ? 'dil-board-grid' : undefined, surfaceClass(props.background, 'none')),
      style: props.height === undefined ? undefined : { height: Number(props.height) + 'px' },
    }, [
      el(ctx, 'div', {
        className: cx('dil-el', 'dil-board-canvas'),
        style: { width, height, transform: props.fit === true ? 'scale(var(--dil-board-fit, 1))' : undefined, transformOrigin: 'top left' },
      }, [
        drawn.length === 0 ? null : svgEl(ctx, 'svg', {
          className: 'dil-board-edges',
          viewBox: '0 0 ' + width + ' ' + height,
          width,
          height,
          'aria-hidden': 'true',
        }, [
          // One marker pair for the whole board. context-stroke makes the head
          // take the colour of the line it terminates, so a toned edge needs no
          // second definition.
          svgEl(ctx, 'defs', {}, [
            svgEl(ctx, 'marker', {
              id: 'arrowHead',
              viewBox: '0 0 10 10',
              refX: 9,
              refY: 5,
              markerWidth: 6,
              markerHeight: 6,
              orient: 'auto-start-reverse',
              markerUnits: 'strokeWidth',
            }, [svgEl(ctx, 'path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: 'context-stroke' }, [])]),
            svgEl(ctx, 'marker', {
              id: 'arrowTail',
              viewBox: '0 0 10 10',
              refX: 1,
              refY: 5,
              markerWidth: 6,
              markerHeight: 6,
              orient: 'auto-start-reverse',
              markerUnits: 'strokeWidth',
            }, [svgEl(ctx, 'path', { d: 'M 10 0 L 0 5 L 10 10 z', fill: 'context-stroke' }, [])]),
          ]),
          ...drawn,
        ]),
        ...panels,
        ...loose.map((child, index) => el(ctx, 'div', {
          key: 'board-loose-' + index,
          className: cx('dil-el', 'dil-board-node'),
          style: { position: 'absolute', left: padding + 'px', top: (laid.height + padding * 2 + index * 8) + 'px' },
        }, renderNode(child, ctx))),
      ]),
    ])
  },

  /* A node renders its children; the board owns its position. */
  node: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-node', props.tone === undefined ? undefined : toneClass(props.tone), props.accent === true ? 'dil-node-accent' : undefined),
  }, [
    props.title === undefined ? null : el(ctx, 'div', { className: cx('dil-el', 'dil-node-title') }, [
      props.icon === undefined ? null : el(ctx, 'span', { className: cx('dil-el', 'dil-node-icon', 'dil-tone-' + (props.tone === undefined ? 'brand' : props.tone)) }, str(props.icon)),
      el(ctx, 'span', undefined, str(props.title)),
    ]),
    el(ctx, 'div', { className: cx('dil-el', 'dil-node-body') }, kids(node, ctx)),
  ]),

  /* An edge draws nothing itself: the board collects them and routes once it
     knows where every panel landed. */
  edge: () => null,

  timeline: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-timeline', 'dil-gap-3', props.compact === true ? 'dil-timeline-compact' : undefined),
    style: { gap: props.compact === true ? 6 : 10 },
  }, (props.items === undefined ? [] : props.items).map((item, index) => el(ctx, 'div', {
    key: 'tl' + index,
    className: cx('dil-el', 'dil-timeline-item'),
  }, [
    el(ctx, 'span', {
      className: cx('dil-el', 'dil-timeline-dot', item !== null && item !== undefined && item.tone !== undefined ? fillClass(item.tone) : undefined),
    }, []),
    el(ctx, 'div', { className: cx('dil-el', 'dil-timeline-body') }, [
      el(ctx, 'span', { className: cx('dil-el', 'dil-timeline-head') }, [
        el(ctx, 'strong', {
          className: cx('dil-el', 'dil-timeline-title'),
        }, str(item === null || item === undefined ? '' : item.title)),
        item === null || item === undefined || item.time === undefined
          ? null : el(ctx, 'span', {
            className: cx('dil-el', 'dil-timeline-time'),
          }, str(item.time)),
      ]),
      item === null || item === undefined || item.body === undefined
        ? null : el(ctx, 'span', {
          className: cx('dil-el', 'dil-timeline-note'),
        }, str(item.body)),
    ]),
  ]))),

  steps: (node, props, ctx) => el(ctx, 'ol', {
    className: cx('dil-el', 'dil-steps'),
  }, (props.steps === undefined ? [] : props.steps).map((entry, index) => {
    const current = Number(props.current) || 0
    const item = entry === null || entry === undefined ? {} : entry
    const state = item.done === true ? 'dil-step-done' : index === current ? 'dil-step-current' : undefined
    return el(ctx, 'li', {
      key: 'st' + index,
      className: cx('dil-el', 'dil-step'),
    }, [
      el(ctx, 'span', {
        className: cx('dil-el', 'dil-step-number', state),
      }, item.done === true ? '\u2713' : String(index + 1)),
      el(ctx, 'span', { className: cx('dil-el', 'dil-step-text') }, [
        el(ctx, 'strong', { className: cx('dil-el', 'dil-step-title') }, str(item.title)),
        item.body === undefined ? null : el(ctx, 'span', {
          className: cx('dil-el', 'dil-step-note'),
        }, str(item.body)),
      ]),
    ])
  })),

  codeblock: (node, props, ctx) => el(ctx, 'figure', {
    className: cx('dil-el', 'dil-codeblock', props.wrap === true ? 'dil-codeblock-wrap' : undefined),
  }, [
    props.filename === undefined ? null : el(ctx, 'figcaption', {
      className: cx('dil-el', 'dil-codeblock-filename'),
    }, str(props.filename)),
    el(ctx, 'pre', undefined, el(ctx, 'code', undefined, textOf(node))),
  ]),

  json: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-json'),
  }, [
    props.label === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-json-label'),
    }, str(props.label)),
    el(ctx, 'pre', undefined, safeJson(props.value)),
  ]),
}

/** A button's variant, restricted to the ones the catalog validates. */
function buttonVariant(variant) {
  return variant === 'primary' || variant === 'danger' || variant === 'ghost' || variant === 'outline'
    ? variant
    : 'secondary'
}

/** \`trend\` is up | down | flat; anything else reads as "up", the neutral case. */
function statTrend(trend) {
  return trend === 'down' ? 'down' : trend === 'flat' ? 'flat' : 'up'
}

/** A sparkline tone as one of the tone classes theme.css paints. */
function sparkTone(tone) {
  return tone === 'neutral' || tone === 'muted' || tone === 'brand' || tone === 'success'
    || tone === 'warn' || tone === 'error' || tone === 'info' ? tone : 'brand'
}

/** The visible placeholder for a component this host cannot draw. */
function placeholder(node, ctx, why) {
  return el(ctx, 'div', {
    className: cx('dil-el', 'dil-placeholder'),
  }, [
    el(ctx, 'span', {
      className: cx('dil-el', 'dil-placeholder-title'),
    }, 'DIL: unsupported component <' + str(node.type) + '>'),
    el(ctx, 'span', undefined, why),
  ])
}

/**
 * Render one decoded node.
 * @param {object} node - a node decoded by core's decodeTree.
 * @param {object} ctx - { h, nodes }.
 */
export function renderNode(node, ctx) {
  if (node === undefined || node === null) return null
  if (node.type === '#text') return str(node.text)
  /* '#root' and '#fragment' are containers the runtime emits for the document
   * body; neither is a catalog component and neither draws a box. */
  if (node.type === '#root' || node.type === '#fragment') return kids(node, ctx)
  if (node.type === '#error') {
    return el(ctx, 'div', {
      className: cx('dil-el', 'dil-error'),
    }, str(node.props.message, 'DIL component failed'))
  }
  if (node.type === '#unsupported') {
    return placeholder(node, ctx, 'nesting depth exceeded: ' + str(node.props.why))
  }
  const renderer = RENDERERS[node.type]
  if (renderer === undefined) {
    const known = Object.prototype.hasOwnProperty.call(COMPONENTS, node.type)
    return placeholder(node, ctx, known
      ? 'the catalog knows this component; this host has no renderer for it yet'
      : 'not in the dil-core catalog')
  }
  const produced = renderer(node, node.props === undefined ? {} : node.props, ctx)
  if (produced !== null && typeof produced === 'object' && 'spacer' in produced) {
    return el(ctx, 'div', {
      className: cx('dil-el', 'dil-spacer'),
      style: { height: produced.spacer },
    }, [])
  }
  return produced
}

/**
 * Render one runtime batch.
 *
 * @param {object} batch - { ops, strings } as the runtime emitted it; an
 *   optional onHandler resolves handler ids into callables.
 * @param {object} options - { h, nodes?, onHandler? }; h is the element factory
 *   (React.createElement in the web shell, a stub in a test).
 * @returns {{ nodes: Map, root: object, element: Array }}
 */
export function renderBatch(batch, options) {
  const h = options === undefined ? undefined : options.h
  if (typeof h !== 'function') throw new Error('dil-plugin/render: a createElement function is required')
  const nodes = options.nodes === undefined ? new Map() : options.nodes
  const decoded = decodeBatch(batch, nodes)
  const ctx = { h, nodes: decoded.nodes }
  return { nodes: decoded.nodes, root: decoded.root, element: flatten(kids(decoded.root, ctx)) }
}

/** Which ends of an edge carry the arrowhead marker. */
function markerStyle(arrow) {
  if (arrow === 'none') return { markerStart: 'none', markerEnd: 'none' }
  // Marker ids are document fragments, not classes: keeping the dil- prefix off
  // them stops the class contract from reading an id as an undeclared class.
  if (arrow === 'start') return { markerStart: 'url(#arrowTail)', markerEnd: 'none' }
  if (arrow === 'both') return { markerStart: 'url(#arrowTail)', markerEnd: 'url(#arrowHead)' }
  return { markerStart: 'none', markerEnd: 'url(#arrowHead)' }
}

/** A spacing token that is absent falls back to its step, not to `undefined`. */
function nz(value, fallback) {
  return typeof value === 'number' ? value : (fallback === undefined ? 0 : fallback)
}

/**
 * The height a node occupies in the layout.
 *
 * The renderer is a pure function of the wire, so it cannot measure real text.
 * A declared height wins; otherwise the height follows the content the node
 * carries, counted in whole lines: a title row plus one row per child, with the
 * common blocks (a list, a chart, a table) given their natural size.
 */
function nodeHeight(node) {
  const props = node.props === undefined ? {} : node.props
  if (Number(props.height) > 0) return Number(props.height)
  let lines = 0
  if (props.title !== undefined) lines += 1
  for (const child of node.children === undefined ? [] : node.children) {
    if (child === null || child === undefined) continue
    const type = child.type
    const count = child.props !== undefined && Array.isArray(child.props.items)
      ? child.props.items.length
      : child.props !== undefined && Array.isArray(child.props.data)
        ? child.props.data.length
        : child.props !== undefined && Array.isArray(child.props.series)
          ? (Array.isArray(child.props.series[0]?.data) ? child.props.series[0].data.length : 1)
          : 1
    if (type === 'chart' || type === 'sparkline') lines += 4
    else if (type === 'table' || type === 'list') lines += Math.min(6, Math.max(1, count))
    else if (type === 'divider') lines += 0.5
    else lines += 1
  }
  // No upper cap: a clipped node is worse than a tall one, and the board
  // scrolls. The estimate only has to be close enough that content does not
  // spill over a neighbour.
  const body = Math.max(1, lines) * 22
  return Math.max(72, 20 + body)
}

/** React accepts nested arrays, but an empty fence must read as empty. */
function flatten(list, out = []) {
  for (const item of list) {
    if (Array.isArray(item)) flatten(item, out)
    else if (item !== null && item !== undefined) out.push(item)
  }
  return out
}

/** Component names the catalog knows; a host can report coverage with it. */
export function componentNames() {
  return Object.keys(COMPONENTS)
}