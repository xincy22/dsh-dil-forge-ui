#!/usr/bin/env node
/**
 * Render a Markdown answer with interleaved ```dil fences as one long light/dark picture.
 *
 * This is a looking aid, not part of the plugin: DSH itself renders the prose as
 * chat Markdown and each fence as its own card. This script reproduces that
 * shape off-line so the interleaving can be inspected before a reply ships.
 *
 *   * prose is rendered by the small scanner below (h1-h3, p, ul, blockquote);
 *   * every fence is compiled and run in its own fresh node map, so two fences
 *     may declare the same state name;
 *   * TeX is handed to KaTeX here, while the fence layer leaves it to the host;
 *   * MAX_HEIGHT is a hard ceiling: a taller page fails instead of being cut.
 *
 * Usage: node scripts/preview-answer.mjs [docs/answer.md] [stem] [--max-height=12000]
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { runInNewContext } from 'node:vm'

import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import katex from 'katex'

import { buildSync } from 'esbuild'

import { compileDil } from '../packages/core/src/emit/index.js'
import { decodeBatch, renderBatch } from '../packages/core/src/render/index.js'
import { themeCss } from '../packages/core/src/theme/index.js'

const root = path.resolve(import.meta.dirname, '..')
const argv = process.argv.slice(2)
const flagValue = (name, fallback) => {
  const hit = argv.find(item => item.startsWith(name + '='))
  return hit === undefined ? fallback : hit.slice(name.length + 1)
}
const hasFlag = (name) => argv.includes(name)
const positional = argv.filter(item => !item.startsWith('--'))
const sourceArg = positional[0] === undefined ? 'showcase-nvidia-gpu.md' : positional[0]
const stemArg = positional[1] === undefined ? path.basename(sourceArg, path.extname(sourceArg)) : positional[1]
const source = path.isAbsolute(sourceArg) ? sourceArg : path.join(root, 'docs', sourceArg)
const outDirArg = flagValue('--out-dir', '')
const TEMP_DIR = outDirArg !== '' ? path.resolve(outDirArg) : path.join(os.tmpdir(), 'dil-preview-answer')
fs.mkdirSync(TEMP_DIR, { recursive: true })
const INTERACTIVE = hasFlag('--interactive')
const HIDE_META = hasFlag('--no-meta')
const MAX_HEIGHT = Number(flagValue('--max-height', process.env.PREVIEW_MAX_HEIGHT === undefined ? 16000 : process.env.PREVIEW_MAX_HEIGHT))
const WIDTH = Number(flagValue('--width', process.env.PREVIEW_WIDTH === undefined ? 1400 : process.env.PREVIEW_WIDTH))
if (!Number.isFinite(MAX_HEIGHT) || MAX_HEIGHT < 320) throw new Error('MAX_HEIGHT must be at least 320')
if (!Number.isFinite(WIDTH) || WIDTH < 320) throw new Error('WIDTH must be at least 320')

const THEME_CSS = themeCss()
const katexCss = fs.readFileSync(path.join(root, 'node_modules', 'katex', 'dist', 'katex.min.css'), 'utf8')
const katexJs = INTERACTIVE ? fs.readFileSync(path.join(root, 'node_modules', 'katex', 'dist', 'katex.min.js'), 'utf8') : ''
const interactiveBundle = INTERACTIVE ? buildSync({
  stdin: {
    contents: `
      import React from 'react'
      import { createRoot } from 'react-dom/client'
      import { createDilRuntime } from './packages/core/src/runtime.js'
      import { buildComposites } from './packages/core/src/composite.js'
      import { decodeBatch, renderBatch } from './packages/core/src/render/index.js'
      import { enhanceDilRoot } from './packages/plugin/src/enhance.js'

      const VOID_TAGS = new Set(['input', 'img', 'br', 'hr'])

      function collectText(children) {
        if (children === null || children === undefined || typeof children === 'boolean') return ''
        if (typeof children === 'string' || typeof children === 'number') return String(children)
        if (Array.isArray(children)) return children.map(collectText).join('')
        if (typeof children === 'object' && children.props) return collectText(children.props.children)
        return ''
      }

      function normalizeTree(node) {
        if (Array.isArray(node)) return node.map(normalizeTree)
        if (!React.isValidElement(node)) return node
        if (VOID_TAGS.has(node.type)) {
          const { children: _drop, ...rest } = node.props || {}
          return React.createElement(node.type, { ...rest, key: node.key })
        }
        const props = node.props || {}
        const cls = typeof props.className === 'string' ? props.className : ''
        if (node.type === 'span' && (cls.includes('dil-math') || cls.includes('dil-inline-math')) && window.katex) {
          const tex = collectText(props.children)
          const block = !cls.includes('dil-inline-math') && cls.includes('dil-math')
          try {
            const html = window.katex.renderToString(tex, { displayMode: block, throwOnError: false, trust: false, output: 'htmlAndMathml' })
            return React.createElement('span', {
              key: node.key,
              className: block ? 'katex-host is-block' : 'katex-host',
              dangerouslySetInnerHTML: { __html: html },
            })
          } catch {}
        }
        if (props.children !== undefined) {
          const nextKids = normalizeTree(props.children)
          if (nextKids !== props.children) {
            return Array.isArray(nextKids)
              ? React.cloneElement(node, null, ...nextKids)
              : React.cloneElement(node, null, nextKids)
          }
        }
        return node
      }

      function FenceApp({ prog, host }) {
        const stateRef = React.useRef(null)
        const [tick, setTick] = React.useState(0)
        if (stateRef.current === null) {
          const rt = createDilRuntime({ catalog: buildComposites })
          const nodes = new Map()
          const onHandler = (id) => (...args) => {
            const res = rt.dispatch({ handler: id, args })
            if (res && res.ok) {
              decodeBatch(res, nodes, { onHandler })
              setTick((v) => v + 1)
            }
          }
          const first = rt.loadProgram({ code: prog.code, constants: prog.constants })
          if (first && first.ok) decodeBatch(first, nodes, { onHandler })
          stateRef.current = { rt, nodes }
        }
        const painted = renderBatch({ ops: [], strings: [] }, { h: React.createElement, nodes: stateRef.current.nodes }).element
        React.useEffect(() => enhanceDilRoot(host), [tick, host])
        return React.createElement(React.Fragment, null, normalizeTree(painted))
      }

      window.__DIL_HYDRATE__ = function(programs) {
        const hosts = document.querySelectorAll('.dil-fence[data-fence-index]')
        for (const host of hosts) {
          const idx = Number(host.dataset.fenceIndex)
          const prog = programs[idx]
          if (!prog) continue
          const root = createRoot(host)
          root.render(React.createElement(FenceApp, { prog, host }))
        }
      }
    `,
    resolveDir: root,
    loader: 'js',
  },
  bundle: true,
  write: false,
  format: 'iife',
  define: { 'process.env.NODE_ENV': '"production"' },
  minify: true,
}).outputFiles[0].text : ''
const generated = fs.readFileSync(path.join(root, 'packages/plugin/src/generated/runner-source.js'), 'utf8')
const generatedAt = generated.indexOf('export const RUNNER_SOURCE = ')
if (generatedAt === -1) throw new Error('run npm run build:runner first')
const RUNNER = JSON.parse(generated.slice(generatedAt + 'export const RUNNER_SOURCE = '.length).trim().replace(/;\s*$/, ''))

const TICKS = String.fromCharCode(96).repeat(3)
const BACKTICK = String.fromCharCode(96)
const NUL = String.fromCharCode(0)

/** Split the answer into prose and fence segments, preserving document order. */
function segmentsOf(markdown) {
  const lines = String(markdown).split(/[\r]?\n/)
  const segments = []
  let prose = []
  const flush = () => {
    if (prose.length === 0) return
    segments.push({ kind: 'prose', lines: prose })
    prose = []
  }
  let index = 0
  while (index < lines.length) {
    const opener = new RegExp('^\\s*(?:' + TICKS + '|~~~)\\s*dil\\b', 'i').exec(lines[index])
    if (opener === null) {
      prose.push(lines[index])
      index += 1
      continue
    }
    flush()
    const marker = lines[index].trim().slice(0, 3)
    const code = []
    index += 1
    while (index < lines.length && !lines[index].trim().startsWith(marker)) {
      code.push(lines[index])
      index += 1
    }
    segments.push({ kind: 'fence', code: code.join('\n') })
    index += 1
  }
  flush()
  return segments
}

function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Guard against currency text such as $29 being read as a formula. */
function looksLikeMath(source) {
  const text = String(source === undefined || source === null ? '' : source).trim()
  if (text === '' || /^[0-9\s.,:：，。]+$/.test(text)) return false
  return /[A-Za-z\\^_=+\-*/(){}]/.test(text)
}

/** KaTeX with the same options the fence renderer uses. */
function katexHtml(source, display) {
  return katex.renderToString(source, {
    displayMode: display,
    throwOnError: false,
    trust: false,
    output: 'htmlAndMathml',
  })
}

/**
 * Inline Markdown plus TeX. Math is pulled out before escaping so backslashes
 * reach KaTeX intact; the rendered HTML is put back after escaping.
 */
function inline(value) {
  const math = []
  const stash = (src, display) => {
    math.push(katexHtml(src, display))
    return NUL + 'M' + String(math.length - 1) + NUL
  }
  /* Dollar delimiters are the fallback: DIL prose may use $…$ while the
   * original reference uses \(…\). Both are protected before HTML escaping. */
  let text = String(value)
    .replace(/\$\$([\s\S]+?)\$\$/g, (all, src) => looksLikeMath(src) ? stash(src, true) : all)
    .replace(/\$([^$\n]+)\$/g, (all, src) => looksLikeMath(src) ? stash(src, false) : all)
    .replace(/\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g, (all, display, inlineSource) => {
      const src = display === undefined ? inlineSource : display
      return looksLikeMath(src) ? stash(src, display !== undefined) : all
    })
  text = escapeHtml(text)
  /* One code span at a time, on one line: a triple fence must never be eaten
   * as a pair of inline backticks. */
  text = text.replace(new RegExp('(^|[^' + BACKTICK + '\\n])' + BACKTICK + '([^' + BACKTICK + '\\n]+)' + BACKTICK + '(?!' + BACKTICK + ')', 'g'),
    (all, prefix, code) => prefix + '<code>' + code + '</code>')
  text = text.replace(/\*\*([^*]+)\*\*/g, (all, inner) => '<strong>' + inner + '</strong>')
  text = text.replace(/\*([^*]+)\*/g, (all, inner) => '<em>' + inner + '</em>')
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (all, label, href) =>
    /^https?:\/\//i.test(href) ? '<a href="' + escapeHtml(href) + '" rel="noopener">' + label + '</a>' : all)
  return text.replace(new RegExp(NUL + 'M([0-9]+)' + NUL, 'g'), (all, at) => math[Number(at)])
}

/** Minimal block renderer: h1-h3, p, ordered/unordered lists, quotes, fenced code. */
function renderProse(lines) {
  const out = []
  let list = null
  let listTag = null
  let quote = null
  let paragraph = []
  const flushParagraph = () => {
    if (paragraph.length === 0) return
    out.push('<p>' + inline(paragraph.join(' ')) + '</p>')
    paragraph = []
  }
  const flushList = () => {
    if (list === null) return
    out.push('<' + listTag + '>' + '\n' + list.map(item => '<li>' + inline(item) + '</li>').join('\n') + '\n</' + listTag + '>')
    list = null
    listTag = null
  }
  const flushQuote = () => {
    if (quote === null) return
    const inner = quote
      .map((line) => line.trim())
      .filter((line) => line !== '')
      .map((line) => {
        const heading = /^(#{1,3})\s+(.*)$/.exec(line)
        if (heading !== null) return '<h' + heading[1].length + '>' + inline(heading[2]) + '</h' + heading[1].length + '>'
        return '<p>' + inline(line) + '</p>'
      })
      .join('')
    out.push('<blockquote>' + inner + '</blockquote>')
    quote = null
  }
  const startList = (tag, item) => {
    flushParagraph(); flushQuote()
    if (list !== null && listTag !== tag) flushList()
    if (list === null) { list = []; listTag = tag }
    list.push(item)
  }
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim()
    /* A non-DIL fence is a code block: keep its lines and its newlines. */
    const fence = new RegExp('^(' + BACKTICK + '{3,}|~{3,})\\s*([\\w+-]*)\\s*$').exec(trimmed)
    if (fence !== null) {
      flushParagraph(); flushList(); flushQuote()
      const marker = fence[1].charAt(0)
      const lang = fence[2] === '' ? '' : ' class="language-' + fence[2].replace(/[^\w+-]/g, '') + '"'
      const code = []
      i += 1
      while (i < lines.length && !lines[i].trim().startsWith(marker)) {
        code.push(lines[i])
        i += 1
      }
      out.push('<pre><code' + lang + '>' + escapeHtml(code.join('\n')) + '</code></pre>')
      continue
    }
    if (trimmed === '') {
      flushParagraph(); flushList(); flushQuote()
      continue
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph(); flushList(); flushQuote()
      out.push('<hr>')
      continue
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(trimmed)
    if (heading !== null) {
      flushParagraph(); flushList(); flushQuote()
      const level = heading[1].length
      out.push('<h' + level + '>' + inline(heading[2]) + '</h' + level + '>')
      continue
    }
    const unordered = /^[-*]\s+(.*)$/.exec(trimmed)
    if (unordered !== null) {
      startList('ul', unordered[1])
      continue
    }
    const ordered = /^\d+\.\s+(.*)$/.exec(trimmed)
    if (ordered !== null) {
      startList('ol', ordered[1])
      continue
    }
    const quoted = /^>\s?(.*)$/.exec(trimmed)
    if (quoted !== null) {
      flushParagraph(); flushList()
      if (quote === null) quote = []
      quote.push(quoted[1])
      continue
    }
    flushList(); flushQuote()
    paragraph.push(trimmed)
  }
  flushParagraph(); flushList(); flushQuote()
  return out.join('\n')
}

/** Evaluate one fence in a fresh runner, exactly like preview.mjs. */
function runProgram(document) {
  const batches = []
  const listeners = []
  const scope = {}
  Object.defineProperties(scope, {
    postMessage: { value: (message) => { for (const listener of listeners) listener({ data: message }) }, enumerable: true },
    addEventListener: { value: () => {}, enumerable: true },
    onmessage: { get: () => scope.handler, set: (value) => { scope.handler = value }, enumerable: true },
  })
  runInNewContext(RUNNER, {
    self: scope, globalThis: scope, console,
    Symbol, Object, Array, String, Number, Boolean, JSON, Math, Map, Set, WeakMap, WeakSet,
    Proxy, Reflect, Error, TypeError, RangeError, Function, Promise, Date, RegExp,
  })
  listeners.push((event) => batches.push(event.data))

  const compiled = compileDil(document)
  scope.onmessage({ data: { t: 'lockdown', nonce: 1 } })
  scope.onmessage({ data: { t: 'program', nonce: 2, code: compiled.code, constants: compiled.constants } })
  const nodes = new Map()
  for (const message of batches) {
    if (message.t !== 'batch') continue
    if (message.ok !== true) throw new Error('runner failed: ' + JSON.stringify(message.error))
    decodeBatch(message, nodes)
  }
  return { compiled, painted: renderBatch({ ops: [], strings: [] }, { h: React.createElement, nodes }).element }
}

const VOID = new Set(['input', 'img', 'br', 'hr', 'textarea'])

/** Typeset dollar-delimited math inside DIL text that also carries prose. */
function typesetDollarText(text) {
  const parts = []
  let last = 0
  const pattern = /\$\$([\s\S]+?)\$\$|\$([^$\n]+)\$/g
  let match = pattern.exec(text)
  while (match !== null) {
    const src = match[1] === undefined ? match[2] : match[1]
    if (looksLikeMath(src)) {
      parts.push(escapeHtml(text.slice(last, match.index)))
      parts.push(katexHtml(src, match[1] !== undefined))
      last = match.index + match[0].length
    }
    match = pattern.exec(text)
  }
  if (parts.length === 0) return null
  parts.push(escapeHtml(text.slice(last)))
  return parts.join('')
}

function typeset(node) {
  if (!React.isValidElement(node)) return node
  if (VOID.has(node.type)) {
    const { children: dropped, ...rest } = node.props
    return React.createElement(node.type, { ...rest, key: node.key })
  }
  const kids = React.Children.toArray(node.props.children)
  if (node.type === 'span' && kids.length === 1 && typeof kids[0] === 'string') {
    const raw = kids[0]
    const cls = typeof node.props.className === 'string' ? node.props.className : ''
    const isMathNode = cls.includes('dil-math') || cls.includes('dil-inline-math')
    if (isMathNode || /\\[a-zA-Z(\[]/.test(raw)) {
      const display = cls.includes('dil-math') || (node.props.style !== undefined && node.props.style.display === 'block')
      return React.createElement('span', {
        className: display ? 'katex-host is-block' : 'katex-host',
        dangerouslySetInnerHTML: { __html: katexHtml(raw, display) },
      })
    }
    const mixed = typesetDollarText(raw)
    if (mixed !== null) {
      return React.createElement('span', {
        className: 'katex-host',
        dangerouslySetInnerHTML: { __html: mixed },
      })
    }
  }
  return React.cloneElement(node, node.props, ...kids.map(typeset))
}

const answer = fs.readFileSync(source, 'utf8')
const segments = segmentsOf(answer)
const stats = { fences: 0, nodes: 0, statements: 0, math: 0, diagnostics: 0 }
const interactivePrograms = []
const body = segments.map((segment) => {
  if (segment.kind === 'prose') return '<div class="prose">\n' + renderProse(segment.lines) + '\n</div>'
  const { compiled, painted } = runProgram(segment.code)
  const fenceIndex = stats.fences
  stats.fences += 1
  stats.nodes += compiled.stats.nodes
  stats.statements += compiled.stats.statements
  stats.math += compiled.stats.math
  stats.diagnostics += compiled.diagnostics.length
  if (INTERACTIVE) {
    interactivePrograms.push({ code: compiled.code, constants: compiled.constants })
  }
  return '<div class="dil-el dil-fence" data-fence-index="' + fenceIndex + '">\n' + renderToStaticMarkup(React.createElement(React.Fragment, null, painted.map(typeset))) + '\n</div>'
}).join('\n')
if (stats.fences === 0) throw new Error('no ' + TICKS + 'dil fence found in ' + source)

function safeInlineJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}

function pageFor(variant) {
  const hydration = INTERACTIVE
    ? `<script>${katexJs.replace(/<\/script/gi, '<\\/script')}</script>\n<script>${interactiveBundle.replace(/<\/script/gi, '<\\/script')}</script>\n<script>window.__DIL_HYDRATE__(${safeInlineJson(interactivePrograms)});</script>`
    : ''
  return `<!doctype html>
<html lang="zh"><head><meta charset="utf-8"><title>DIL answer preview</title>
<style>
${THEME_CSS}
${katexCss}
:root { color-scheme: ${variant === 'dark' ? 'dark' : 'light'}; }
body { margin: 0; background: var(--dil-surface-page); color: var(--dil-text-primary); font-family: var(--dil-font); }
.shell { width: 100%; max-width: 820px; margin: 0 auto; padding: 34px 24px 80px; }
@media (max-width: 520px) { .shell { padding: 25px 16px 55px; } }
.meta { margin-bottom: 20px; padding-bottom: 12px; border-bottom: 1px solid var(--dil-border-subtle); color: var(--dil-text-secondary); font-family: var(--dil-mono); font-size: 12px; }
.prose { color: var(--dil-text-primary); font-size: 15px; line-height: 1.75; }
.prose h1 { margin: 8px 0 8px; font-size: 29px; line-height: 1.3; letter-spacing: -0.7px; }
.prose h2 { margin: 34px 0 14px; font-size: 21px; line-height: 1.4; letter-spacing: -0.35px; }
.prose h3 { margin: 26px 0 12px; font-size: 17px; line-height: 1.5; }
.prose p { margin: 11px 0; }
.prose hr { border: 0; border-top: 1px solid var(--dil-border-subtle); margin: 28px 0; }
.prose ul { margin: 8px 0; padding-left: 1.5em; }
.prose li { margin: 4px 0; }
.prose blockquote { margin: 20px 0; padding: 2px 0 2px 17px; border-left: 3px solid var(--dil-border-subtle); color: var(--dil-text-primary); }
.prose blockquote h2 { margin: 0 0 8px; font-size: 20px; }
.prose blockquote p { margin: 6px 0; }
.prose code { padding: 1px 5px; border-radius: 5px; background: var(--dil-surface-sunken); font-family: var(--dil-mono); font-size: 0.9em; }
.prose pre { margin: 12px 0; padding: 14px 16px; overflow-x: auto; border-radius: var(--dil-radius-md); background: var(--dil-surface-sunken); }
.prose pre code { padding: 0; background: transparent; font-size: 13px; line-height: 1.6; white-space: pre; }
.prose a { color: inherit; }
/* The fence wrapper mirrors the client's own: a .dil-el.dil-fence around the
   painted root, with no surface and no inset, so the card the renderer paints
   is the block's frame. Vertical rhythm is the page's business and stays here. */
.shell > .dil-fence { display: flex; flex-direction: column; gap: var(--dil-space-group); margin: 14px 0; }
.katex-host { display: inline-block; }
.katex-host.is-block { display: block; margin: 12px 0; text-align: center; overflow-x: auto; }
</style></head><body class="dil-el dil-fence${variant === 'dark' ? ' dil-dark' : ''}" data-dil-style="neo">
<div class="shell">
${HIDE_META ? '' : `  <div class="meta">fences ${stats.fences} · nodes ${stats.nodes} · statements ${stats.statements} · math ${stats.math} · diagnostics ${stats.diagnostics} · max-height ${MAX_HEIGHT}</div>\n`}${body}
</div>${hydration}</body></html>`
}

const pages = ['light', 'dark'].map((variant) => {
  const page = path.join(TEMP_DIR, stemArg + '-' + variant + '.html')
  fs.writeFileSync(page, pageFor(variant), 'utf8')
  return { variant, page }
})

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
async function capture(url, file) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dil-preview-answer-'))
  const child = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
  ], { stdio: 'ignore' })
  try {
    const portFile = path.join(profile, 'DevToolsActivePort')
    let port = ''
    for (let attempt = 0; attempt < 120; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100))
      try {
        port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim()
        if (port !== '') break
      } catch { /* the browser has not written its port yet */ }
    }
    if (port === '') throw new Error('the headless browser never published a DevTools port')

    const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()
    const target = targets.find((entry) => entry.type === 'page')
    if (target === undefined) throw new Error('the headless browser opened no page')
    const socket = new WebSocket(target.webSocketDebuggerUrl)
    const pending = new Map()
    let sequence = 0
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data)
      const resolve = pending.get(message.id)
      if (resolve !== undefined) { pending.delete(message.id); resolve(message) }
    }
    await new Promise((resolve, reject) => {
      socket.onopen = resolve
      socket.onerror = () => reject(new Error('the DevTools socket failed'))
    })
    const send = (method, params) => new Promise((resolve) => {
      sequence += 1
      pending.set(sequence, resolve)
      socket.send(JSON.stringify({ id: sequence, method, params }))
    })

    try {
      await send('Page.enable', {})
      await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: 720, deviceScaleFactor: 1, mobile: false })
      await send('Page.navigate', { url })
      for (let attempt = 0; attempt < 60; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100))
        const ready = await send('Runtime.evaluate', {
          expression: 'document.readyState + ":" + (document.fonts === undefined ? "none" : document.fonts.status)',
          returnByValue: true,
        })
        const state = ready.result === undefined ? '' : String(ready.result.result.value)
        if (state === 'complete:loaded' || state === 'complete:none') break
      }
      await send('Runtime.evaluate', {
        expression: `(() => {
          for (const board of document.querySelectorAll('.dil-board')) {
            const canvas = board.querySelector('.dil-board-canvas')
            if (canvas === null) continue
            const available = board.clientWidth
            const needed = canvas.scrollWidth
            if (needed > available && needed > 0) {
              const scale = available / needed
              canvas.style.transform = 'scale(' + scale + ')'
              canvas.style.transformOrigin = 'top left'
              board.style.height = Math.ceil(canvas.scrollHeight * scale) + 'px'
            }
          }
        })()`,
        returnByValue: true,
      })
      await new Promise((resolve) => setTimeout(resolve, 120))
      const measured = await send('Runtime.evaluate', {
        expression: 'Math.ceil(Math.max(document.documentElement.scrollHeight, document.body.scrollHeight))',
        returnByValue: true,
      })
      const height = Math.max(320, Number(measured.result.result.value) || 0)
      if (height > MAX_HEIGHT) {
        throw new Error('content height ' + height + ' exceeds MAX_HEIGHT ' + MAX_HEIGHT + '; pass --max-height=' + height)
      }
      await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height, deviceScaleFactor: 1, mobile: false })
      await new Promise((resolve) => setTimeout(resolve, 150))
      const shot = await send('Page.captureScreenshot', {
        format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: WIDTH, height, scale: 1 },
      })
      const data = shot.result === undefined ? '' : shot.result.data
      if (typeof data !== 'string' || data === '') throw new Error('the browser returned no screenshot')
      fs.writeFileSync(file, Buffer.from(data, 'base64'))
      return height
    } finally {
      socket.close()
    }
  } finally {
    child.kill()
    for (let attempt = 0; attempt < 20; attempt += 1) {
      try { fs.rmSync(profile, { recursive: true, force: true }); break } catch { await new Promise((resolve) => setTimeout(resolve, 100)) }
    }
  }
}

for (const { variant, page } of pages) {
  const shot = path.join(TEMP_DIR, stemArg + '-' + variant + '.png')
  const height = await capture('file:///' + page.replace(/\\/g, '/'), shot)
  process.stdout.write('wrote ' + shot + ' (' + WIDTH + 'x' + height + ', ' + fs.statSync(shot).size + ' bytes)\n')
}
