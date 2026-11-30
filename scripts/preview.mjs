#!/usr/bin/env node
/**
 * Render docs/demo.dil through the plugin's own renderer and write a PNG.
 *
 * This is a looking aid, not part of the plugin: it runs the same runner, the
 * same operation stream and the same renderer the fence layer uses, then lets
 * headless Edge take a picture. Four things differ from a real DSH card, and
 * they are why the image is evidence rather than a promise:
 *
 *   * it hands TeX to KaTeX itself; the fence layer leaves it as source and
 *     lets the host typeset it,
 *   * the --dsw-* theme variables fall back to this file's own colours,
 *   * nothing is interactive,
 *   * it renders the finished document, not the streamed prefixes.
 *
 * Usage: node scripts/preview.mjs [demo.dil] [stem] [--no-meta]
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { runInNewContext } from 'node:vm'

import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import katex from 'katex'

import { compileDil } from '../packages/core/src/emit/index.js'
import { decodeBatch, renderBatch } from '../packages/core/src/render/index.js'
import { themeCss } from '../packages/core/src/theme/index.js'

const root = path.resolve(import.meta.dirname, '..')
const TEMP_DIR = path.join(os.tmpdir(), 'dil-preview-neo')
fs.mkdirSync(TEMP_DIR, { recursive: true })
/* Command line: the document and the output stem, so a new sample needs no code
 * change. Defaults keep the card preview working. */
const argv = process.argv.slice(2)
const HIDE_META = argv.includes('--no-meta')
const positional = argv.filter((arg) => !arg.startsWith('--'))
const sourceArg = positional[0] === undefined ? 'demo.dil' : positional[0]
const stemArg = positional[1] === undefined ? 'plugin-preview' : positional[1]
const source = path.isAbsolute(sourceArg) ? sourceArg : path.join(root, 'docs', sourceArg)

/**
 * The same design layer the plugin and the CLI use, inlined rather than fetched.
 *
 * Every sheet the plugin's `styles.js` joins is read here too: a preview that
 * skipped one would show a card the chat does not produce.
 */
const THEME_CSS = themeCss()

/** The runner text, unwrapped from its generated module. */
const generated = fs.readFileSync(path.join(root, 'packages/plugin/src/generated/runner-source.js'), 'utf8')
const generatedAt = generated.indexOf('export const RUNNER_SOURCE = ')
if (generatedAt === -1) throw new Error('run npm run build:runner first')
const RUNNER = JSON.parse(generated.slice(generatedAt + 'export const RUNNER_SOURCE = '.length).trim().replace(/;\s*$/, ''))

/** Evaluate the runner in a scope that answers postMessage the way a Worker does. */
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

/**
 * Clone the painted tree, typesetting TeX.
 *
 * The tree is already React elements, so it is cloned rather than rebuilt: a
 * rebuilt tree loses the renderer's own children shape, and React rejects
 * children on a void tag such as <input>.
 */
const VOID = new Set(['input', 'img', 'br', 'hr', 'textarea'])

function typeset(node) {
  if (!React.isValidElement(node)) return node
  if (VOID.has(node.type)) {
    const { children: _dropped, ...rest } = node.props
    return React.createElement(node.type, { ...rest, ...(node.key != null ? { key: node.key } : {}) })
  }
  const kids = React.Children.toArray(node.props.children)
  const cls = typeof node.props.className === 'string' ? node.props.className : ''
  const isInlineMath = /\bdil-inline-math\b/.test(cls)
  const isBlockMath = !isInlineMath && /\bdil-math\b/.test(cls)
  if (node.type === 'span' && (isInlineMath || isBlockMath) && kids.length === 1 && typeof kids[0] === 'string') {
    const display = isBlockMath
    return React.createElement('span', {
      ...(node.key != null ? { key: node.key } : {}),
      className: display ? 'katex-host is-block' : 'katex-host',
      dangerouslySetInnerHTML: {
        __html: katex.renderToString(kids[0], { displayMode: display, throwOnError: false, trust: false, output: 'htmlAndMathml' }),
      },
    })
  }
  return React.cloneElement(node, node.props, ...kids.map(typeset))
}

const document = fs.readFileSync(source, 'utf8')
const { compiled, painted } = runProgram(document)
const body = renderToStaticMarkup(React.createElement(React.Fragment, null, ...painted.map(typeset)))

/* KaTeX ships its rules in one stylesheet. Without it htmlAndMathml paints both
 * layers, so every formula reads twice. */
const katexCss = fs.readFileSync(path.join(root, 'node_modules', 'katex', 'dist', 'katex.min.css'), 'utf8')
const stats = compiled.stats

/* Two pages of the one theme: a light board and its dark derivation. */
const VARIANTS = ['light', 'dark']

/**
 * Render one page for one style.
 * @param {string} variant - light or dark.
 * @returns the document text.
 */
function pageFor(variant) {
const html = `<!doctype html>
<html lang="zh"><head><meta charset="utf-8"><title>DIL plugin preview</title>
<style>
/* The renderer's own design layer: tokens, components, dark scheme. */
${THEME_CSS}
/* KaTeX ships its rules in one stylesheet; it comes after the theme so a
   formula keeps its own metrics. */
${katexCss}
/* Only the page around the card is left to this file. The card the fence
   paints gets no extra chrome here: what is in the picture is what the
   renderer and theme.css produce. */
  :root { color-scheme: ${variant === 'dark' ? 'dark' : 'light'}; }
  html { background: ${variant === 'dark' ? '#1b1b1d' : '#ffffff'}; min-height: 100%; }
  body { margin: 0; min-height: 100%; background: var(--dil-page); font-family: var(--dil-font); font-size: 15px; line-height: 1.75; }
  .shell { width: 100%; max-width: 820px; margin: 0 auto; padding: 34px 24px 80px; }
  @media (max-width: 520px) { .shell { padding: 25px 16px 55px; } }
  .meta { display: flex; flex-wrap: wrap; gap: 4px 8px; margin-bottom: 16px; padding-bottom: 14px; border-bottom: 1px solid var(--dil-border); color: var(--dil-muted); font-family: var(--dil-mono); font-size: 12px; line-height: 1.5; }
  .meta > span:not(:first-child)::before { content: "·"; margin-right: 8px; color: var(--dil-faint); }
  .shell > .dil-fence { display: flex; flex-direction: column; gap: var(--dil-space-group); }
  .katex-host { display: inline-block; }
  .katex-host.is-block { display: block; margin: 8px 0; }
</style></head><body class="dil-el dil-fence${variant === 'dark' ? ' dil-dark' : ''}" data-dil-style="neo">
<div class="shell">
${HIDE_META ? '' : `  <div class="meta"><span>nodes ${stats.nodes}</span><span>constants ${stats.constants}</span><span>statements ${stats.statements}</span><span>math ${stats.math}</span><span>diagnostics ${compiled.diagnostics.length}</span></div>\n`}  <div class="dil-el dil-fence">${body}</div>
</div></body></html>`

return html
}

const pages = VARIANTS.map((variant) => {
  const page = path.join(TEMP_DIR, `${stemArg}-${variant}.html`)
  fs.writeFileSync(page, pageFor(variant), 'utf8')
  return page
})

/* A picture needs a browser; one on this machine is enough.
 *
 * The page height is measured in the browser first and then captured whole:
 * a fixed --window-size crops whatever runs past it, which is exactly the
 * failure this picture exists to catch. Drive DevTools over the port the
 * browser publishes in its profile, so no Node dependency is added. */
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const WIDTH = Number(process.env.PREVIEW_WIDTH) > 0 ? Number(process.env.PREVIEW_WIDTH) : 900
const MAX_HEIGHT = 4000

async function capture(url, file) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dil-preview-'))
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
      /* Measure in an ordinary viewport: a document measured at the capture
       * height would report that height back, whatever the content is. */
      await send('Emulation.setDeviceMetricsOverride', {
        width: WIDTH, height: 720, deviceScaleFactor: 1, mobile: false,
      })
      await send('Page.navigate', { url })
      // Wait for the document to stop changing: KaTeX and the fonts settle late.
      for (let attempt = 0; attempt < 40; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100))
        const ready = await send('Runtime.evaluate', {
          expression: 'document.readyState + ":" + (document.fonts === undefined ? "none" : document.fonts.status)',
          returnByValue: true,
        })
        const state = ready.result === undefined ? '' : String(ready.result.result.value)
        if (state === 'complete:loaded' || state === 'complete:none') break
      }
      // Fit a board into its slot before measuring: a diagram clipped at the
      // right edge is not a picture of the diagram.
      await send('Runtime.evaluate', {
        expression: `(() => {
          for (const board of document.querySelectorAll('.dil-board')) {
            const canvas = board.querySelector('.dil-board-canvas')
            if (canvas === null) continue
            const available = board.clientWidth
            const needed = canvas.scrollWidth
            if (needed > available && available > 0) {
              const scale = available / needed
              canvas.style.transform = 'scale(' + scale + ')'
              canvas.style.transformOrigin = 'top left'
              board.style.height = Math.ceil(canvas.scrollHeight * scale) + 'px'
              board.style.overflow = 'hidden'
            }
          }
        })()`,
        returnByValue: true,
      })
      await new Promise((resolve) => setTimeout(resolve, 120))

      const measured = await send('Runtime.evaluate', {
        expression: 'Math.ceil(document.body.getBoundingClientRect().height)',
        returnByValue: true,
      })
      const height = Math.min(MAX_HEIGHT, Math.max(320, Number(measured.result.result.value) || 0))
      await send('Emulation.setDeviceMetricsOverride', {
        width: WIDTH, height, deviceScaleFactor: 1, mobile: false,
      })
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
      try { fs.rmSync(profile, { recursive: true, force: true }); break } catch { await new Promise((r) => setTimeout(r, 100)) }
    }
  }
}

/* One picture per scheme, both written under the system Temp directory. */
for (const [index, pagePath] of pages.entries()) {
  const variant = VARIANTS[index]
  const shot = path.join(TEMP_DIR, `${stemArg}-${variant}.png`)
  const height = await capture('file:///' + pagePath.replace(/\\/g, '/'), shot)
  const bytes = fs.statSync(shot).size
  process.stdout.write('wrote ' + shot + ' (' + WIDTH + 'x' + height + ', ' + bytes + ' bytes)\n')
}
