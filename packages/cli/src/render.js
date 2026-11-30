/**
 * dil render - compile a document and draw it as a static HTML page.
 *
 * The page is a paint-only host. It does not own a second component renderer:
 *
 *   * compileDil and buildComposites come from dil-core public entry;
 *   * createDilRuntime (dil-core/runtime) evaluates the program into one batch;
 *   * decodeBatch and renderBatch (dil-core/render) decode that batch and draw
 *     the catalog, exactly as the plugin card does with React.createElement.
 *
 * This file contributes the neutral piece: an HTML element factory, a serializer
 * that keeps the page free of scripts and live controls, and the page shell
 * around the drawing. Component classes and DOM structure come from core/render
 * alone, so the static page and the plugin card cannot drift apart. The runtime
 * and render modules are loaded from their subpaths so the compiler-facing main
 * entry stays light.
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { buildComposites, compileDil } from 'dil-core'
import { themeCss } from 'dil-core/theme'
import { createDilRuntime } from 'dil-core/runtime'
import { decodeBatch, renderBatch } from 'dil-core/render'

const USAGE = 'usage: dil render <file.dil|-> [--out <path>] [--title <text>]'

const THEME_CSS = themeCss()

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

/* ------------------------------------------------------------------ *
 * HTML element factory and serializer
 * ------------------------------------------------------------------ */

/** Tags the renderer never gives children; kept here for the serializer. */
const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
])

/** Tags whose children stay in one text run, with no formatting whitespace. */
const INLINE_TAGS = new Set([
  'a', 'b', 'cite', 'code', 'em', 'i', 'kbd', 'label', 'mark', 'output',
  'pre', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u',
])

/** Interactive tags the static page always disables, whatever the runtime said. */
const STATIC_TAGS = new Set(['input', 'select', 'textarea', 'button', 'option'])

/** SVG attributes are case-sensitive; keep the names the renderer chose. */
const SVG_CASE_ATTRIBUTES = new Set([
  'viewBox', 'preserveAspectRatio', 'gradientUnits', 'gradientTransform',
  'patternUnits', 'patternTransform', 'clipPathUnits', 'markerUnits',
  'markerWidth', 'markerHeight', 'refX', 'refY', 'spreadMethod',
  'attributeName', 'attributeType', 'baseFrequency', 'numOctaves',
  'stdDeviation', 'kernelMatrix', 'targetX', 'targetY',
  'xChannelSelector', 'yChannelSelector',
])

/** React camelCase DOM attribute names that map to lowercase HTML attributes. */
const HTML_ATTR_MAP = Object.freeze({
  tabIndex: 'tabindex',
  readOnly: 'readonly',
  colSpan: 'colspan',
  rowSpan: 'rowspan',
  maxLength: 'maxlength',
  minLength: 'minlength',
  autoComplete: 'autocomplete',
  contentEditable: 'contenteditable',
  spellCheck: 'spellcheck',
})

/** CSS properties that take unitless numbers (never append 'px'). */
const UNITLESS_CSS = new Set([
  'animationIterationCount', 'aspectRatio', 'borderImageOutset', 'borderImageSlice',
  'borderImageWidth', 'boxFlex', 'boxFlexGroup', 'boxOrdinalGroup', 'columnCount',
  'columns', 'fillOpacity', 'flex', 'flexGrow', 'flexNegative', 'flexOrder',
  'flexPositive', 'flexShrink', 'floodOpacity', 'fontWeight', 'gridArea',
  'gridColumn', 'gridColumnEnd', 'gridColumnSpan', 'gridColumnStart', 'gridRow',
  'gridRowEnd', 'gridRowSpan', 'gridRowStart', 'lineClamp', 'lineHeight',
  'opacity', 'order', 'orphans', 'scale', 'stopOpacity', 'strokeDashoffset',
  'strokeMiterlimit', 'strokeOpacity', 'strokeWidth', 'tabSize', 'widows',
  'zIndex', 'zoom',
])

const BOOLEAN_ATTRIBUTES = new Set([
  'checked', 'disabled', 'open', 'selected', 'multiple', 'readonly', 'required', 'hidden',
])

/** camelCase to kebab-case, leaving CSS custom properties, SVG names and HTML aliases accurate. */
function attributeName(name) {
  if (name.startsWith('--') || SVG_CASE_ATTRIBUTES.has(name)) return name
  if (Object.prototype.hasOwnProperty.call(HTML_ATTR_MAP, name)) return HTML_ATTR_MAP[name]
  return name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase())
}

function cssPropertyName(name) {
  if (name.startsWith('--')) return name
  return name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase())
}

/**
 * The element factory handed to core/render.
 *
 * It returns a plain element record, the same shape a test host uses and the
 * arguments React.createElement receives on the plugin side. Nothing here names
 * a catalog component: every tag and class comes from core/render.
 */
export function htmlElement(type, props, ...children) {
  return {
    type: type,
    props: props === undefined || props === null ? {} : props,
    children: children,
  }
}

function flatChildren(children) {
  const out = []
  const push = (item) => {
    if (item === null || item === undefined || item === false || item === true) return
    if (Array.isArray(item)) { item.forEach(push); return }
    out.push(item)
  }
  push(children)
  return out
}

function styleText(style) {
  if (typeof style === 'string') return style === '' ? undefined : style
  if (style === null || typeof style !== 'object') return undefined
  const parts = []
  for (const [name, value] of Object.entries(style)) {
    if (value === undefined || value === null || value === false) continue
    let text = value
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) continue
      text = value === 0 || name.startsWith('--') || UNITLESS_CSS.has(name) ? String(value) : value + 'px'
    }
    parts.push(cssPropertyName(name) + ': ' + text)
  }
  return parts.length === 0 ? undefined : parts.join('; ')
}

/** The attributes that survive on a static page; no handlers, no React keys. */
function attributesOf(node, selectedValue) {
  const props = node.props || {}
  const parts = []
  const tag = node.type
  for (const [name, value] of Object.entries(props)) {
    if (name === 'children' || name === 'key' || name === 'className' || name === 'style') continue
    if (/^on[A-Z]/.test(name)) continue
    if (name === 'value') {
      // A select carries its value on the chosen option, not on the container.
      if (tag === 'select') continue
      if (tag === 'textarea') continue
      if (tag === 'option' && selectedValue !== undefined && String(value) === selectedValue) {
        parts.push('selected')
      }
      parts.push('value="' + esc(value) + '"')
      continue
    }
    if (value === undefined || value === null) continue
    const htmlName = attributeName(name)
    if (typeof value === 'boolean') {
      if (htmlName.startsWith('aria-') || htmlName.startsWith('data-')) {
        parts.push(htmlName + '="' + (value ? 'true' : 'false') + '"')
        continue
      }
      if (!value) continue
      if (BOOLEAN_ATTRIBUTES.has(htmlName)) { parts.push(htmlName); continue }
      parts.push(htmlName + '="true"')
      continue
    }
    parts.push(htmlName + '="' + esc(value) + '"')
  }
  if (STATIC_TAGS.has(tag) && !parts.includes('disabled')) parts.push('disabled')
  const className = props.className
  if (className !== undefined && className !== null) {
    const text = Array.isArray(className) ? className.filter(Boolean).join(' ') : String(className)
    if (text !== '') parts.unshift('class="' + esc(text) + '"')
  }
  const style = styleText(props.style)
  if (style !== undefined) parts.push('style="' + esc(style) + '"')
  return parts.length === 0 ? '' : ' ' + parts.join(' ')
}

function serializeNode(node, depth, selectedValue) {
  if (node === null || node === undefined || node === false || node === true) return ''
  if (typeof node === 'string' || typeof node === 'number') return esc(node)
  if (Array.isArray(node)) {
    return flatChildren(node)
      .map((child) => serializeNode(child, depth, selectedValue))
      .filter((text) => text !== '')
      .join('')
  }
  const tag = String(node.type)
  const open = '<' + tag + attributesOf(node, selectedValue)
  if (VOID_TAGS.has(tag)) return open + '>'
  const children = flatChildren(node.children)
  const inline = INLINE_TAGS.has(tag) || children.some((child) => typeof child === 'string' || typeof child === 'number')
  if (tag === 'textarea') {
    const value = (node.props || {}).value
    return open + '>' + esc(value === undefined || value === null ? '' : value) + '</textarea>'
  }
  const nextSelected = tag === 'select'
    ? (node.props && node.props.value !== undefined ? String(node.props.value) : undefined)
    : undefined
  if (children.length === 0) return open + '></' + tag + '>'
  const body = children
    .map((child) => serializeNode(child, inline ? depth : depth + 1, nextSelected))
    .filter((text) => text !== '')
  if (inline) return open + '>' + body.join('') + '</' + tag + '>'
  return open + '>\n' + body.map((text) => pad(depth + 1) + text).join('\n') + '\n' + pad(depth) + '</' + tag + '>'
}

/** Serialize the painted element list; exported so a host can reuse the policy. */
export function serializeElements(elements, depth = 0) {
  return flatChildren(elements)
    .map((node) => serializeNode(node, depth))
    .filter((text) => text !== '')
    .join('\n')
}

/* ------------------------------------------------------------------ *
 * One renderer, two hosts
 * ------------------------------------------------------------------ */

/**
 * Compile, evaluate and paint one document through core single renderer.
 *
 * The empty batch handed to renderBatch is deliberate: decodeBatch has already
 * applied the runtime ops to the node map, the same way the plugin card decodes
 * a worker message and then paints the nodes it keeps.
 *
 * @returns {{ element: Array, nodes: Map, stats: object, diagnostics: Array, problems: Array }}
 */
export function paintDocument(source) {
  const text = String(source === undefined || source === null ? '' : source)
  const compiled = compileDil(text)
  const runtime = createDilRuntime({ catalog: buildComposites })
  const batch = runtime.loadProgram({ code: compiled.code, constants: compiled.constants })
  if (batch.ok !== true) {
    const error = batch.error === undefined || batch.error === null ? {} : batch.error
    throw new Error('DIL program failed: ' + (error.message === undefined ? String(error) : error.message))
  }
  const nodes = new Map()
  decodeBatch(batch, nodes)
  const painted = renderBatch({ ops: [], strings: [] }, {
    h: htmlElement,
    nodes: nodes,
    diagnostics: compiled.diagnostics,
    source: text,
  })
  return {
    element: painted.element,
    nodes: painted.nodes,
    stats: compiled.stats,
    diagnostics: compiled.diagnostics,
    problems: painted.problems,
  }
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
 * Page chrome only: the document around the card. Component classes and their
 * look belong to themeCss and to core/render; this list never restates them.
 */
const PAGE_CSS = [
  '      body.dil-page-body { margin: 0; background: var(--dil-page); color: var(--dil-ink); font-family: var(--dil-font); }',
  '      .dil-page { width: 100%; max-width: 820px; margin: 0 auto; padding: 34px 24px 80px; }',
  '      @media (max-width: 520px) { .dil-page { padding: 25px 16px 55px; } }',
  '      .dil-meta { display: flex; flex-direction: column; gap: 6px; padding-bottom: 16px; margin-bottom: 24px; border-bottom: 1px solid var(--dil-border); }',
  '      .dil-page-summary { margin: 0; color: var(--dil-muted); font-family: var(--dil-mono); font-size: var(--dil-size-sm); line-height: 1.5; }',
  '      .dil-ok { margin: 0; color: var(--dil-success); font-size: var(--dil-size-sm); }',
  '      .dil-diagnostics { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 10px 12px; border-radius: var(--dil-radius-md); background: var(--dil-danger-soft); color: var(--dil-badge-danger); font-size: var(--dil-size-sm); list-style: none; }',
  '      .dil-diagnostics code { font-family: var(--dil-mono); }',
  '      .dil-root { display: flex; flex-direction: column; gap: 16px; min-width: 0; }',
].join('\n')

/** Compile one source and produce the standalone page; pure, so tests can call it. */
export function renderDocument(source, options = {}) {
  const painted = paintDocument(source)
  const stats = painted.stats
  const summary = 'nodes ' + stats.nodes + ', constants ' + stats.constants +
    ', statements ' + stats.statements + ', expressions ' + stats.expressions +
    ', math ' + stats.math
  const diagnostics = painted.diagnostics.length === 0
    ? '<p class="dil-ok">no diagnostics</p>'
    : '<ul class="dil-diagnostics">' + painted.diagnostics
      .map((diagnostic) => '<li><code>' + esc(diagnosticLine(diagnostic)) + '</code></li>')
      .join('') + '</ul>'
  const title = options.title || 'DIL structure'
  const body = serializeElements(painted.element)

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
    '      <header class="dil-meta">',
    '        <h1 class="dil-title">' + esc(title) + '</h1>',
    '        <p class="dil-page-summary">' + esc(summary) + '</p>',
    '        ' + diagnostics,
    '      </header>',
    '      <main class="dil-root">',
    body === '' ? '        <p>(empty document)</p>' : '        ' + body,
    '      </main>',
    '    </div>',
    '  </body>',
    '</html>',
  ].join('\n') + '\n'

  return { html: html, stats: stats, diagnostics: painted.diagnostics, title: title }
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
