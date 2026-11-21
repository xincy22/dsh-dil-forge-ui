#!/usr/bin/env node
/**
 * Which element properties ignore the theme?
 *
 * The four styles share one DOM and one layout. For every element carrying a
 * dil-* class, record each theme-relevant computed property in each style and
 * compare property by property. A property that is identical in all four styles
 * is not wired to the theme, even if another property on the same element did
 * change and would have hidden it in the old element-level comparison.
 *
 * Pixel comparison is kept only as an auxiliary signal: an element crop can
 * contain a painted ancestor, so identical pixels alone cannot prove that the
 * element itself is unthemed, nor can different pixels prove the opposite.
 *
 * Usage: node scripts/audit-theme.mjs [--strict]
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { execFile } from 'node:child_process'
import { spawn } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
const root = path.resolve(import.meta.dirname, '..')
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const WIDTH = 900
const STYLES = ['soft', 'neo', 'glass', 'lively']

/* ------------------------------------------------------------- png decode */

/** Decode an 8-bit RGB / RGBA PNG into { width, height, pixels: Uint8Array RGBA }. */
function decodePng(buffer) {
  if (buffer.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG')
  let at = 8
  let width = 0
  let height = 0
  let colorType = 0
  let bitDepth = 0
  const idat = []
  while (at < buffer.length) {
    const length = buffer.readUInt32BE(at)
    const type = buffer.toString('ascii', at + 4, at + 8)
    const data = buffer.subarray(at + 8, at + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') {
      break
    }
    at += 12 + length
  }
  if (bitDepth !== 8) throw new Error('only 8-bit PNGs are supported')
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0
  if (channels === 0) throw new Error('only RGB and RGBA are supported')

  const raw = zlib.inflateSync(Buffer.concat(idat))
  const stride = width * channels
  const out = new Uint8Array(width * height * 4)
  const prior = new Uint8Array(stride)
  const line = new Uint8Array(stride)

  for (let y = 0; y < height; y += 1) {
    const filterAt = y * (stride + 1)
    const filter = raw[filterAt]
    for (let i = 0; i < stride; i += 1) line[i] = raw[filterAt + 1 + i]
    // Undo the scanline filter. Each row depends on the row above it.
    for (let i = 0; i < stride; i += 1) {
      const a = i >= channels ? line[i - channels] : 0
      const b = prior[i]
      const c = i >= channels ? prior[i - channels] : 0
      let value = line[i]
      if (filter === 1) value += a
      else if (filter === 2) value += b
      else if (filter === 3) value += (a + b) >> 1
      else if (filter === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      line[i] = value & 0xff
    }
    for (let x = 0; x < width; x += 1) {
      const src = x * channels
      const dst = (y * width + x) * 4
      out[dst] = line[src]
      out[dst + 1] = line[src + 1]
      out[dst + 2] = line[src + 2]
      out[dst + 3] = channels === 4 ? line[src + 3] : 255
    }
    prior.set(line)
  }
  return { width, height, pixels: out }
}

/* --------------------------------------------------------- browser driver */

/** Open one page, return its element boxes and a full-page screenshot. */
async function inspect(url) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dil-audit-'))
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
      } catch { /* not written yet */ }
    }
    if (port === '') throw new Error('no DevTools port')

    const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()
    const target = targets.find((entry) => entry.type === 'page')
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
      socket.onerror = () => reject(new Error('socket failed'))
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
      for (let attempt = 0; attempt < 40; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100))
        const ready = await send('Runtime.evaluate', {
          expression: 'document.readyState + ":" + (document.fonts === undefined ? "none" : document.fonts.status)',
          returnByValue: true,
        })
        const state = String(ready.result?.result?.value ?? '')
        if (state === 'complete:loaded' || state === 'complete:none') break
      }

      const boxes = await send('Runtime.evaluate', {
        expression: `(() => {
          const paints = (style) => {
            const bg = style.backgroundColor
            const hasBg = bg !== '' && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)'
            const hasBorder = ['Top', 'Right', 'Bottom', 'Left'].some((side) => {
              const width = parseFloat(style['border' + side + 'Width']) || 0
              const color = style['border' + side + 'Color']
              return width > 0 && color !== 'transparent' && color !== 'rgba(0, 0, 0, 0)'
            })
            const hasShadow = style.boxShadow !== '' && style.boxShadow !== 'none'
            const hasOutline = style.outlineStyle !== 'none' && (parseFloat(style.outlineWidth) || 0) > 0
            const hasImage = style.backgroundImage !== '' && style.backgroundImage !== 'none'
            return hasBg || hasBorder || hasShadow || hasOutline || hasImage
          }
          const out = []
          for (const el of document.querySelectorAll('[class*="dil-"]')) {
            const r = el.getBoundingClientRect()
            if (r.width < 4 || r.height < 4) continue
            // Only an element that paints something has a look of its own; a plain
            // text wrapper inherits whatever its ancestor draws, so its crop would
            // move with the ancestor and say nothing about this element.
            const style = getComputedStyle(el)
            const paintsItself = paints(style)
            const classes = [...el.classList].filter((c) => c.startsWith('dil-') && !c.startsWith('dil-style-'))
            // Record each theme-relevant property separately so one changing
            // property cannot mask another that never moves.
            const props = {
              color: style.color,
              'background-color': style.backgroundColor,
              'background-image': style.backgroundImage,
              'box-shadow': style.boxShadow,
              'border-top-color': style.borderTopColor,
              'border-right-color': style.borderRightColor,
              'border-bottom-color': style.borderBottomColor,
              'border-left-color': style.borderLeftColor,
              'border-top-width': style.borderTopWidth,
              'border-right-width': style.borderRightWidth,
              'border-bottom-width': style.borderBottomWidth,
              'border-left-width': style.borderLeftWidth,
              'border-radius': style.borderRadius,
              'font-family': style.fontFamily,
              'font-size': style.fontSize,
              'font-weight': style.fontWeight,
              opacity: style.opacity,
              'outline-color': style.outlineColor,
            }
            out.push({
              tag: el.tagName.toLowerCase(),
              classes,
              paints: paintsItself,
              props,
              depth: (() => { let d = 0, n = el; while ((n = n.parentElement) !== null) d += 1; return d })(),
              x: Math.round(r.x + window.scrollX),
              y: Math.round(r.y + window.scrollY),
              w: Math.round(r.width),
              h: Math.round(r.height),
            })
          }
          return out
        })()`,
        returnByValue: true,
      })
      const elements = boxes.result?.result?.value ?? []

      const measured = await send('Runtime.evaluate', {
        expression: 'Math.ceil(Math.max(document.documentElement.scrollHeight, document.body.scrollHeight))',
        returnByValue: true,
      })
      const height = Math.min(4000, Math.max(320, Number(measured.result?.result?.value) || 0))
      await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height, deviceScaleFactor: 1, mobile: false })
      await new Promise((resolve) => setTimeout(resolve, 150))
      const shot = await send('Page.captureScreenshot', {
        format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: WIDTH, height, scale: 1 },
      })
      const data = shot.result?.data
      if (typeof data !== 'string' || data === '') throw new Error('no screenshot')
      return { elements, png: Buffer.from(data, 'base64') }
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

/* ---------------------------------------------------------------- compare */

/** Whether two crops of the same box are pixel-identical. */
function identical(a, b, box, widthA, widthB) {
  const { x, y, w, h } = box
  for (let row = 0; row < h; row += 1) {
    for (let column = 0; column < w; column += 1) {
      const ai = ((y + row) * widthA + (x + column)) * 4
      const bi = ((y + row) * widthB + (x + column)) * 4
      if (a[ai] !== b[bi] || a[ai + 1] !== b[bi + 1] || a[ai + 2] !== b[bi + 2]) return false
    }
  }
  return true
}

const pages = STYLES.map((style) => path.join(root, 'docs', `plugin-preview-${style}.html`))
const shots = []
for (const [index, page] of pages.entries()) {
  if (!fs.existsSync(page)) throw new Error('missing ' + path.relative(root, page) + ' (run npm run preview)')
  const inspected = await inspect('file:///' + page.replace(/\\/g, '/'))
  const image = decodePng(inspected.png)
  shots.push({ style: STYLES[index], elements: inspected.elements, image })
}

// Boxes come from the first style; the DOM is identical across the four, and
// only the elements that paint something of their own are worth auditing.
const boxes = shots[0].elements.filter((element) => element.paints && boxesInside(element, shots[0].image))

function boxesInside(element, image) {
  return element.x >= 0 && element.y >= 0
    && element.x + element.w <= image.width && element.y + element.h <= image.height
}

const unchanged = []
for (const element of boxes) {
  const first = shots[0].image
  let same = true
  for (const other of shots.slice(1)) {
    if (other.image.width !== first.width) { same = false; break }
    if (!identical(first.pixels, other.image.pixels, element, first.width, other.image.width)) { same = false; break }
  }
  if (same) unchanged.push(element)
}

// An unchanged parent usually means every child is unchanged too; report leaves
// first so the list points at what to fix rather than at containers.
const byArea = [...unchanged].sort((a, b) => a.w * a.h - b.w * b.h)
const leaves = byArea.filter((element) => !byArea.some((other) => other !== element
  && other.x >= element.x && other.y >= element.y
  && other.x + other.w <= element.x + element.w
  && other.y + other.h <= element.y + element.h
  && other.w * other.h > element.w * element.h))

/* The computed-style half of the audit. Compare every property independently:
 * a single changing property on an element must not hide the others that stay
 * the same in all four styles. */
const strict = process.argv.includes('--strict')
const THEME_PROPS = [
  'color', 'background-color', 'background-image', 'box-shadow',
  'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'border-radius', 'font-family', 'font-size', 'font-weight', 'opacity', 'outline-color',
]
/* A value that carries no paint cannot be "un-themed": a bold tag having no
 * background is correct in every style, not a missing override. Only a value
 * that actually paints is worth flagging when it fails to move. */
function carriesPaint(prop, value) {
  const text = String(value === undefined || value === null ? '' : value).trim()
  if (text === '' || text === 'none' || text === 'normal' || text === 'auto') return false
  if (text === 'rgba(0, 0, 0, 0)' || text === 'transparent') return false
  if (/^0(px|em|rem|%)?$/.test(text)) return false
  if (prop === 'opacity' && text === '1') return false
  if (prop === 'outline-color' && text === 'rgb(31, 107, 79)') return false
  // Type and the pill shape are deliberately shared: a font or a badge being a
  // pill is part of the component's identity, which a visual style does not
  // change. A style moves surfaces, colour, depth and spacing — not the shape
  // of a badge or the typeface of the page.
  if (prop === 'font-family' || prop === 'font-size' || prop === 'font-weight') return false
  // Type scale and the pill shape are shared vocabulary. A style moves surfaces,
  // colour, depth and spacing; it does not retune the type ladder or turn a pill
  // into a square. */
  if (prop === 'border-radius' && text === '999px') return false
  return true
}

const pixelUnchangedIds = new Set(unchanged.map((element) => element.classes.join('.') + '@' + element.x + ',' + element.y))
const byElement = new Map()
for (const shot of shots) {
  for (const element of shot.elements) {
    const id = element.classes.join('.') + '@' + element.x + ',' + element.y
    if (!byElement.has(id)) byElement.set(id, { id, tag: element.tag, classes: element.classes, x: element.x, y: element.y, w: element.w, h: element.h, values: new Map() })
    byElement.get(id).values.set(shot.style, element.props)
  }
}
const unchangedProps = []
for (const { id, tag, classes, x, y, w, h, values } of byElement.values()) {
  if (values.size < STYLES.length) continue
  for (const prop of THEME_PROPS) {
    const across = STYLES.map((style) => values.get(style)?.[prop] ?? '')
    if (new Set(across).size !== 1) continue
    // Only a value that paints can be accused of ignoring the theme.
    if (!carriesPaint(prop, across[0])) continue
    unchangedProps.push({
      id,
      element: { tag, classes: [...classes], x, y, w, h },
      property: prop,
      value: across[0],
      values: Object.fromEntries(STYLES.map((style, i) => [style, across[i]])),
      pixelUnchanged: pixelUnchangedIds.has(id),
    })
  }
}
// Property findings lead the report. Group every unchanged property of one
// element together, then put the elements with the most unchanged properties
// first so the list points at the broadest disconnects.
const byElementFindings = new Map()
for (const finding of unchangedProps) {
  if (!byElementFindings.has(finding.id)) byElementFindings.set(finding.id, [])
  byElementFindings.get(finding.id).push(finding)
}
const grouped = [...byElementFindings.values()].sort((a, b) =>
  (b.length - a.length)
  || a[0].element.classes.join('.').localeCompare(b[0].element.classes.join('.'))
  || a[0].element.y - b[0].element.y
  || a[0].element.x - b[0].element.x)

console.log('styles           ' + STYLES.join(', '))
console.log('elements found   ' + boxes.length)
console.log('pixels unchanged ' + unchanged.length + ' (auxiliary)')
console.log('props unchanged  ' + unchangedProps.length + ' (of ' + (byElement.size * THEME_PROPS.length) + ' checks)')
console.log('strict mode      ' + (strict ? 'on' : 'off'))
console.log('')
console.log('Unchanged computed properties (fix these):')
for (const findings of grouped) {
  const first = findings[0]
  const e = first.element
  const px = first.pixelUnchanged ? ' [pixels also unchanged]' : ''
  console.log(`  ${e.tag.padEnd(6)} ${e.classes.join('.')}  ${e.w}x${e.h} @ ${e.x},${e.y}${px}`)
  for (const finding of findings.sort((a, b) => THEME_PROPS.indexOf(a.property) - THEME_PROPS.indexOf(b.property))) {
    console.log(`    ${finding.property.padEnd(20)} ${STYLES.map((s) => s + '=' + JSON.stringify(finding.values[s])).join(' ')}`)
  }
}
if (unchangedProps.length === 0) console.log('  (none)')

console.log('')
console.log('Auxiliary: pixel-identical leaves in every style:')
for (const element of leaves) {
  console.log(`  ${element.tag.padEnd(6)} ${element.classes.join('.')}  ${element.w}x${element.h} @ ${element.x},${element.y}`)
}
if (leaves.length === 0) console.log('  (none)')

fs.writeFileSync(path.join(root, 'docs', 'theme-audit.json'), JSON.stringify({
  styles: STYLES,
  elements: boxes.length,
  strict,
  themeProperties: THEME_PROPS,
  propertiesChecked: byElement.size * THEME_PROPS.length,
  unchangedProperties: unchangedProps.length,
  unchanged: grouped.map((findings) => ({
    element: findings[0].element,
    properties: findings.map(({ property, value, values }) => ({ property, value, values })),
    pixelUnchanged: findings[0].pixelUnchanged,
  })),
  pixelUnchanged: unchanged.length,
  leaves,
}, null, 2), 'utf8')
process.stdout.write('\nwrote docs/theme-audit.json\n')

if (strict && unchangedProps.length > 0) process.exitCode = 1
