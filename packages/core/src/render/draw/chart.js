/**
 * DIL — the chart family.
 *
 * chart and sparkline. Pure SVG, zero external libraries, zero network calls.
 * Geometry stays inline (it is the series); every colour resolves through a
 * theme CSS variable so light and dark modes re-paint together.
 *
 * @module dil-core/render/draw/chart
 */
import { cx, fillClass } from '../../theme/index.js'
import { el, svgEl, str } from '../dom.js'
import { register } from '../registry.js'
import { sparkTone } from '../misc-helpers.js'

const TONE_VAR = Object.assign(Object.create(null), {
  neutral: 'var(--dil-ink)',
  muted: 'var(--dil-faint)',
  brand: 'var(--dil-accent-brand, var(--dil-brand))',
  success: 'var(--dil-accent-success, var(--dil-badge-success))',
  warn: 'var(--dil-accent-warning, var(--dil-badge-warning))',
  error: 'var(--dil-accent-danger, var(--dil-badge-danger))',
  info: 'var(--dil-accent-info, var(--dil-badge-info))',
})

function chartColor(tone, index) {
  if (tone !== undefined && Object.prototype.hasOwnProperty.call(TONE_VAR, tone)) return TONE_VAR[tone]
  return 'var(--dil-chart-' + ((index % 6) + 1) + ')'
}

function compactNum(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return '0'
  if (Math.abs(num) >= 1000) return String(Math.round(num))
  if (Math.abs(num) >= 100) return String(Math.round(num * 10) / 10)
  return String(Math.round(num * 100) / 100)
}

function formatTick(value, format) {
  const text = compactNum(value)
  if (format === 'currency') return '$' + text
  if (format === 'percent') return text + '%'
  return text
}

function niceCeiling(value) {
  if (value <= 0) return 1
  const raw = value / 4
  const pow = Math.pow(10, Math.floor(Math.log10(raw)))
  const frac = raw / pow
  const step = frac <= 1 ? 1
    : frac <= 1.5 ? 1.5
    : frac <= 2 ? 2
    : frac <= 2.5 ? 2.5
    : frac <= 3 ? 3
    : frac <= 5 ? 5
    : frac <= 6 ? 6
    : frac <= 8 ? 8
    : 10
  return step * pow * 4
}

function logScale(rawMin, rawMax) {
  const posMin = Math.max(1e-9, Math.min(rawMin, rawMax))
  const posMax = Math.max(posMin, Math.max(rawMin, rawMax))
  const minExp = Math.floor(Math.log10(posMin))
  const maxExp = Math.ceil(Math.log10(posMax))
  const steps125 = []
  for (let e = minExp - 1; e <= maxExp + 1; e += 1) {
    const base = Math.pow(10, e)
    for (const m of [1, 2, 5]) steps125.push(m * base)
  }
  let lo = steps125[0]
  for (const s of steps125) if (s <= posMin * 1.0001) lo = s
  let hi = steps125[steps125.length - 1]
  for (const s of steps125) { if (s >= posMax * 0.9999) { hi = s; break } }
  if (hi <= lo) hi = lo * 10
  let ticks = steps125.filter((s) => s >= lo * 0.9999 && s <= hi * 1.0001)
  if (ticks.length > 7) {
    const dMin = Math.floor(Math.log10(lo))
    const dMax = Math.ceil(Math.log10(hi))
    lo = Math.pow(10, dMin)
    hi = Math.pow(10, Math.max(dMin + 1, dMax))
    ticks = []
    for (let e = dMin; e <= Math.round(Math.log10(hi)); e += 1) ticks.push(Math.pow(10, e))
  }
  return { yMin: lo, yMax: hi, ticks }
}

/** Smooth cubic Bezier path through ordered points using Catmull-Rom tangents. */
function smoothPath(coords) {
  if (coords.length === 0) return ''
  if (coords.length === 1) return 'M ' + coords[0].x + ' ' + coords[0].y
  let d = 'M ' + coords[0].x + ' ' + coords[0].y
  for (let i = 0; i < coords.length - 1; i += 1) {
    const p0 = coords[Math.max(0, i - 1)]
    const p1 = coords[i]
    const p2 = coords[i + 1]
    const p3 = coords[Math.min(coords.length - 1, i + 2)]
    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = p1.y + (p2.y - p0.y) / 6
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = p2.y - (p3.y - p1.y) / 6
    d += ' C ' + cp1x.toFixed(1) + ' ' + cp1y.toFixed(1)
      + ', ' + cp2x.toFixed(1) + ' ' + cp2y.toFixed(1)
      + ', ' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1)
  }
  return d
}

function readPoints(data) {
  const list = Array.isArray(data) ? data : []
  return list.map((point, index) => {
    if (typeof point === 'number') return { x: index, y: Number.isFinite(point) ? point : 0, hasX: false, label: undefined, tone: undefined }
    if (Array.isArray(point)) {
      const x = point[0]
      const y = Number(point[1])
      return { x, y: Number.isFinite(y) ? y : 0, hasX: x !== undefined && x !== null, label: typeof x === 'string' ? x : undefined, tone: undefined }
    }
    if (point === null || point === undefined) return { x: index, y: 0, hasX: false, label: undefined, tone: undefined }
    const y = Number(point.y !== undefined ? point.y : point.value)
    return {
      x: point.x !== undefined ? point.x : index,
      y: Number.isFinite(y) ? y : 0,
      hasX: point.x !== undefined,
      label: point.label !== undefined ? String(point.label) : (typeof point.x === 'string' ? point.x : undefined),
      tone: point.tone,
    }
  })
}

register({
  chart: (node, props, ctx) => {
    const series = (Array.isArray(props.series) ? props.series : [])
      .filter((entry) => entry !== null && entry !== undefined)
    const type = props.type === undefined ? 'bar' : props.type
    const height = Math.max(80, Math.min(Number(props.height) || 220, 420))
    const families = series.map((entry, index) => {
      const points = readPoints(entry.data)
      return {
        entry,
        type: entry.type || type,
        name: str(entry.name, 'series ' + (index + 1)),
        tone: entry.tone,
        color: chartColor(entry.tone, index),
        points,
        values: points.map((pt) => pt.y),
      }
    })
    const allValues = families.flatMap((family) => family.values)
    const empty = families.length === 0 || allValues.length === 0
    const boxed = props.frame === true
    const frameClass = cx('dil-el', 'dil-chart-frame', boxed ? 'dil-chart-frame-boxed' : 'dil-chart-frame-plain')

    if (empty) {
      return el(ctx, 'figure', { className: cx('dil-el', 'dil-chart') }, [
        el(ctx, 'div', { className: cx('dil-el', 'dil-chart-empty') }, 'chart: no series to draw'),
      ])
    }

    /* ---- Pie & Donut ---- */
    if (type === 'pie' || type === 'donut') {
      const slices = []
      families.forEach((family, fi) => {
        family.points.forEach((pt, vi) => {
          const singleSeriesSlice = family.points.length === 1
          const color = pt.tone !== undefined ? chartColor(pt.tone, slices.length)
            : (singleSeriesSlice && family.tone !== undefined) ? family.color
            : chartColor(undefined, slices.length)
          slices.push({
            label: pt.label || (singleSeriesSlice ? family.name : family.name + ' ' + (vi + 1)),
            value: Math.max(0, Math.abs(pt.y)),
            color,
          })
        })
      })
      const total = slices.reduce((sum, slice) => sum + slice.value, 0) || 1
      const size = 160
      const cx0 = size / 2
      const cy0 = size / 2
      const shapes = []
      if (type === 'donut') {
        const radius = 58
        const strokeWidth = 18
        const circumference = 2 * Math.PI * radius
        shapes.push(svgEl(ctx, 'circle', {
          key: 'track', cx: cx0, cy: cy0, r: radius, fill: 'none',
          strokeWidth, className: 'dil-chart-ring-track',
        }, []))
        let offset = 0
        slices.forEach((slice, index) => {
          const length = (slice.value / total) * circumference
          const visible = Math.max(0, length - (slices.length > 1 ? 1.5 : 0))
          shapes.push(svgEl(ctx, 'circle', {
            key: 'arc' + index, cx: cx0, cy: cy0, r: radius, fill: 'none',
            stroke: slice.color, strokeWidth,
            strokeDasharray: visible.toFixed(2) + ' ' + Math.max(0, circumference - visible).toFixed(2),
            strokeDashoffset: (-offset).toFixed(2),
            transform: 'rotate(-90 ' + cx0 + ' ' + cy0 + ')',
            className: 'dil-chart-arc',
          }, []))
          offset += length
        })
        if (props.centerLabel !== undefined) {
          shapes.push(svgEl(ctx, 'text', {
            key: 'center-val', x: cx0, y: props.centerSub === undefined ? cy0 + 6 : cy0 + 1,
            textAnchor: 'middle', className: 'dil-chart-center-value',
          }, str(props.centerLabel)))
        }
        if (props.centerSub !== undefined) {
          shapes.push(svgEl(ctx, 'text', {
            key: 'center-sub', x: cx0, y: cy0 + 18,
            textAnchor: 'middle', className: 'dil-chart-center-sub',
          }, str(props.centerSub)))
        }
      } else {
        const radius = 64
        let offset = 0
        slices.forEach((slice, index) => {
          const share = slice.value / total
          if (share >= 0.9999) {
            shapes.push(svgEl(ctx, 'circle', {
              key: 'slice' + index, cx: cx0, cy: cy0, r: radius, fill: slice.color, className: 'dil-chart-slice',
            }, []))
            if (props.labels === true) {
              shapes.push(svgEl(ctx, 'text', {
                key: 'lbl' + index, x: cx0, y: cy0 + 4, textAnchor: 'middle', className: 'dil-chart-value-label',
              }, '100%'))
            }
            offset += slice.value
            return
          }
          const start = (offset / total) * Math.PI * 2 - Math.PI / 2
          offset += slice.value
          const end = (offset / total) * Math.PI * 2 - Math.PI / 2
          const large = end - start > Math.PI ? 1 : 0
          const d = 'M ' + cx0 + ' ' + cy0 + ' L ' + (cx0 + radius * Math.cos(start)).toFixed(2) + ' ' + (cy0 + radius * Math.sin(start)).toFixed(2)
            + ' A ' + radius + ' ' + radius + ' 0 ' + large + ' 1 ' + (cx0 + radius * Math.cos(end)).toFixed(2) + ' ' + (cy0 + radius * Math.sin(end)).toFixed(2) + ' Z'
          shapes.push(svgEl(ctx, 'path', { key: 'slice' + index, d, fill: slice.color, className: 'dil-chart-slice' }, []))
          if (props.labels === true && share >= 0.08) {
            const mid = (start + end) / 2
            shapes.push(svgEl(ctx, 'text', {
              key: 'lbl' + index,
              x: (cx0 + radius * 0.62 * Math.cos(mid)).toFixed(1),
              y: (cy0 + radius * 0.62 * Math.sin(mid) + 4).toFixed(1),
              textAnchor: 'middle',
              className: 'dil-chart-value-label',
            }, Math.round(share * 100) + '%'))
          }
        })
      }

      const radialMeta = JSON.stringify({
        kind: 'radial',
        size,
        cx: cx0,
        cy: cy0,
        innerRadius: type === 'donut' ? 49 : 0,
        outerRadius: type === 'donut' ? 67 : 64,
        total,
        unit: props.unit !== undefined ? str(props.unit) : (props.centerSub !== undefined ? str(props.centerSub) : ''),
        valueFormat: props.valueFormat || '',
        slices: slices.reduce((acc, slice) => {
          const prev = acc.length === 0 ? 0 : acc[acc.length - 1].end
          const span = (slice.value / total) * Math.PI * 2
          acc.push({
            label: slice.label,
            value: slice.value,
            text: formatTick(slice.value, props.valueFormat),
            pct: Math.round((slice.value / total) * 1000) / 10,
            color: slice.color,
            start: prev,
            end: prev + span,
          })
          return acc
        }, []),
      })

      return el(ctx, 'figure', { className: cx('dil-el', 'dil-chart', 'dil-chart-radial') }, [
        el(ctx, 'div', { className: cx(frameClass, 'dil-chart-frame-radial'), 'data-dil-chart': radialMeta }, [
          svgEl(ctx, 'svg', {
            viewBox: '0 0 ' + size + ' ' + size,
            preserveAspectRatio: 'xMidYMid meet',
            style: { width: height + 'px', height: height + 'px' },
            className: 'dil-chart-svg dil-chart-svg-radial',
          }, shapes),
        ]),
        props.legend === true && slices.length > 0
          ? el(ctx, 'figcaption', { className: cx('dil-el', 'dil-chart-legend') },
            slices.map((slice, index) => el(ctx, 'span', { key: 'lg' + index }, [
              el(ctx, 'span', { className: cx('dil-el', 'dil-chart-swatch'), style: { background: slice.color } }, []),
              slice.label,
            ])))
          : null,
      ])
    }

    /* ---- Horizontal Bar ---- */
    if (type === 'bar' && props.horizontal === true) {
      const count = Math.max(1, ...families.map((family) => family.values.length))
      const rawCategories = Array.isArray(props.categories) ? props.categories : []
      const labels = Array.from({ length: count }, (_, i) =>
        rawCategories[i] !== undefined ? String(rawCategories[i]) : (families[0].points[i] && families[0].points[i].label) || String(i + 1))
      const rawMaxProp = Number(props.max)
      const rawDataMax = props.stacked === true
        ? Math.max(0, ...Array.from({ length: count }, (_, i) => families.reduce((s, f) => s + Math.max(0, f.values[i] || 0), 0)))
        : Math.max(0, ...allValues)
      const maxVal = props.max !== undefined && Number.isFinite(rawMaxProp) && rawMaxProp > 0
        ? rawMaxProp
        : niceCeiling(rawDataMax > 0 ? rawDataMax : 1)
      const W = 640
      const rowH = Math.max(26, Math.min(38, Math.floor((height - 32) / count)))
      const H = Math.max(height, count * rowH + 40)
      const left = 96
      const right = 54
      const top = 16
      const bottom = 26
      const plotW = W - left - right
      const shapes = []
      for (let t = 0; t <= 4; t += 1) {
        const val = (maxVal * t) / 4
        const gx = left + (plotW * t) / 4
        shapes.push(svgEl(ctx, 'line', {
          key: 'gx' + t, x1: gx, x2: gx, y1: top, y2: H - bottom, className: 'dil-chart-gridline',
        }, []))
        shapes.push(svgEl(ctx, 'text', {
          key: 'xt' + t, x: gx, y: H - 8, textAnchor: 'middle', className: 'dil-chart-tick',
        }, formatTick(val, props.valueFormat)))
      }
      shapes.push(svgEl(ctx, 'line', {
        key: 'axis-y', x1: left, x2: left, y1: top, y2: H - bottom, className: 'dil-chart-axis-line',
      }, []))
      for (let i = 0; i < count; i += 1) {
        const cy = top + rowH * (i + 0.5)
        shapes.push(svgEl(ctx, 'text', {
          key: 'cat' + i, x: left - 8, y: cy + 4, textAnchor: 'end', className: 'dil-chart-cat',
        }, labels[i]))
        if (props.stacked === true) {
          let acc = 0
          const bh = Math.max(10, rowH * 0.56)
          families.forEach((family, fi) => {
            const val = Math.max(0, family.values[i] || 0)
            const bw = (val / maxVal) * plotW
            shapes.push(svgEl(ctx, 'rect', {
              key: 'hbar-' + fi + '-' + i, x: left + acc, y: cy - bh / 2, width: Math.max(1, bw), height: bh, rx: 3,
              fill: family.color, className: 'dil-chart-bar',
            }, []))
            acc += bw
          })
        } else {
          const bh = Math.max(6, (rowH * 0.64) / families.length)
          families.forEach((family, fi) => {
            const val = Math.max(0, family.values[i] || 0)
            const bw = (val / maxVal) * plotW
            const by = cy - (bh * families.length) / 2 + fi * bh
            shapes.push(svgEl(ctx, 'rect', {
              key: 'hbar-' + fi + '-' + i, x: left, y: by, width: Math.max(1, bw), height: Math.max(2, bh - 2), rx: 3,
              fill: family.color, className: 'dil-chart-bar',
            }, []))
            if (props.labels === true) {
              shapes.push(svgEl(ctx, 'text', {
                key: 'hlbl-' + fi + '-' + i, x: left + bw + 6, y: by + bh / 2 + 3,
                textAnchor: 'start', className: 'dil-chart-value-label',
              }, formatTick(val, props.valueFormat)))
            }
          })
        }
      }
      return el(ctx, 'figure', { className: cx('dil-el', 'dil-chart') }, [
        el(ctx, 'div', { className: frameClass }, [
          svgEl(ctx, 'svg', {
            viewBox: '0 0 ' + W + ' ' + H,
            preserveAspectRatio: 'xMidYMid meet',
            className: 'dil-chart-svg',
          }, shapes),
          el(ctx, 'div', { className: cx('dil-el', 'dil-chart-axis') }, []),
        ]),
        props.legend === true && families.length > 0
          ? el(ctx, 'figcaption', { className: cx('dil-el', 'dil-chart-legend') },
            families.map((family, index) => el(ctx, 'span', { key: 'lg' + index }, [
              el(ctx, 'span', { className: cx('dil-el', 'dil-chart-swatch'), style: { background: family.color } }, []),
              family.name,
            ])))
          : null,
      ])
    }

    /* ---- Cartesian (bar / line / area / scatter / combo) ---- */
    const annotations = Array.isArray(props.annotations) ? props.annotations.filter(Boolean) : []
    const hasPointX = families.some((f) => f.points.some((pt) => pt.hasX && typeof pt.x === 'number'))
    const isNumericX = props.xType === 'numeric' || (props.categories === undefined && hasPointX)
    const count = Math.max(1, ...families.map((family) => family.points.length))
    const rawCategories = Array.isArray(props.categories) ? props.categories : []
    const categories = Array.from({ length: count }, (_, i) => {
      if (rawCategories[i] !== undefined) return String(rawCategories[i])
      const firstPt = families[0].points[i]
      if (firstPt && firstPt.label !== undefined) return firstPt.label
      return String(i + 1)
    })

    const stackedBars = props.stacked === true && families.every((f) => f.type === 'bar')
    const annYs = annotations.map((a) => (typeof a.y === 'number' && Number.isFinite(a.y) ? a.y : null)).filter((v) => v !== null)
    const rawMinVal = Math.min(0, ...allValues, ...annYs)
    const rawMaxVal = stackedBars
      ? Math.max(0, ...Array.from({ length: count }, (_, i) => families.reduce((s, f) => s + Math.max(0, f.values[i] || 0), 0)))
      : Math.max(0, ...allValues, ...annYs)
    const positiveVals = allValues.filter((v) => Number.isFinite(v) && v > 0)
    const useYLog = props.yLog === true && positiveVals.length > 0 && !stackedBars
    let yMin = props.min !== undefined && Number.isFinite(Number(props.min))
      ? Number(props.min)
      : (rawMinVal < 0 ? -niceCeiling(-rawMinVal) : 0)
    const autoMax = rawMaxVal > 0 ? niceCeiling(rawMaxVal) : (yMin < 0 ? 0 : 1)
    let yMax = props.max !== undefined && Number.isFinite(Number(props.max))
      ? Math.max(yMin + 1e-6, Number(props.max))
      : Math.max(yMin + 1e-6, autoMax)
    let yTicks = null
    if (useYLog) {
      const scaled = logScale(
        props.min !== undefined && Number(props.min) > 0 ? Number(props.min) : Math.min(...positiveVals),
        props.max !== undefined && Number(props.max) > 0 ? Number(props.max) : Math.max(...positiveVals),
      )
      yMin = scaled.yMin
      yMax = scaled.yMax
      yTicks = scaled.ticks
    }

    const unitStr = props.unit !== undefined ? str(props.unit) : ''
    const inlineTickUnit = !isNumericX && props.yLabel === undefined && unitStr !== '' && unitStr.length <= 6
    const hasTopUnit = props.yLabel !== undefined || (unitStr !== '' && !inlineTickUnit)
    const hasXLabel = props.xLabel !== undefined
    const W = 640
    const H = Math.max(160, Math.min(height + (hasXLabel ? 20 : 0), 440))
    const maxTickText = formatTick(Math.abs(yMax - yMin) >= 100 ? Math.round(yMax) : yMax, props.valueFormat) + (inlineTickUnit ? ' ' + unitStr : '')
    const tickVisualWidth = [...maxTickText].reduce((acc, ch) => acc + (/[^\x00-\x7f]/.test(ch) ? 11.5 : 6.6), 0)
    const left = Math.max(54, Math.min(104, Math.ceil(tickVisualWidth) + 14))
    const right = 22
    const top = hasTopUnit ? 26 : 16
    const bottom = hasXLabel ? 46 : 30
    const plotW = W - left - right
    const plotH = H - top - bottom
    const logMin = useYLog ? Math.log10(yMin) : 0
    const logSpan = useYLog ? Math.max(1e-6, Math.log10(yMax) - logMin) : 1
    const mapY = (val) => {
      if (useYLog) {
        const clamped = Math.max(yMin, Number.isFinite(val) ? val : yMin)
        return top + plotH * (1 - (Math.log10(clamped) - logMin) / logSpan)
      }
      return top + plotH * (1 - (val - yMin) / (yMax - yMin))
    }

    let xMin = 0
    let xMax = Math.max(1, count - 1)
    if (isNumericX) {
      const xs = [
        ...families.flatMap((f) => f.points.map((pt) => Number(pt.x)).filter(Number.isFinite)),
        ...annotations.flatMap((a) => [a.x, a.x1, a.x2].map(Number).filter(Number.isFinite)),
      ]
      xMin = props.xMin !== undefined && Number.isFinite(Number(props.xMin)) ? Number(props.xMin) : Math.min(0, ...xs)
      xMax = props.xMax !== undefined && Number.isFinite(Number(props.xMax)) ? Number(props.xMax) : Math.max(xMin + 1, ...xs)
    }

    const slot = plotW / count
    const mapXNumeric = (v) => left + ((v - xMin) / Math.max(1e-6, xMax - xMin)) * plotW
    const mapXCat = (index) => left + slot * (index + 0.5)
    const resolveAnnX = (raw) => {
      const num = Number(raw)
      if (isNumericX) return Number.isFinite(num) ? mapXNumeric(num) : NaN
      if (Number.isFinite(num)) return mapXCat(num)
      const catIdx = categories.indexOf(String(raw))
      return catIdx !== -1 ? mapXCat(catIdx) : NaN
    }
    const mapXPoint = (pt, index) => {
      if (!isNumericX) return mapXCat(index)
      const nx = Number(pt.x)
      return mapXNumeric(Number.isFinite(nx) ? nx : index)
    }

    const shapes = []

    /* 1. Shaded region annotations (behind grid & series). */
    annotations.forEach((ann, index) => {
      if (ann.type !== 'region') return
      const rx1 = resolveAnnX(ann.x1)
      const rx2 = resolveAnnX(ann.x2)
      if (!Number.isFinite(rx1) || !Number.isFinite(rx2)) return
      const xStart = Math.max(left, Math.min(rx1, rx2))
      const xEnd = Math.min(W - right, Math.max(rx1, rx2))
      if (xEnd <= xStart) return
      shapes.push(svgEl(ctx, 'rect', {
        key: 'reg' + index,
        x: xStart, y: top, width: xEnd - xStart, height: plotH,
        fill: chartColor(ann.tone || 'success', index),
        className: 'dil-chart-region',
      }, []))
    })

    /* 2. Unit / Y-axis title. */
    if (hasTopUnit) {
      shapes.push(svgEl(ctx, 'text', {
        key: 'unit', x: left, y: 14, textAnchor: 'start', className: 'dil-chart-unit',
      }, str(props.yLabel !== undefined ? props.yLabel : props.unit)))
    }

    /* 3. Horizontal dashed gridlines & Y ticks. */
    const tickValues = yTicks !== null
      ? yTicks
      : Array.from({ length: 5 }, (_, t) => yMin + ((yMax - yMin) * t) / 4)
    tickValues.forEach((val, t) => {
      const yy = mapY(val)
      if (t > 0 || !isNumericX) {
        shapes.push(svgEl(ctx, 'line', {
          key: 'gy' + t, x1: left, x2: W - right, y1: yy, y2: yy, className: 'dil-chart-gridline',
        }, []))
      }
      const tickVal = Math.abs(yMax - yMin) >= 100 && val >= 1 ? Math.round(val) : val
      const tickLabel = formatTick(tickVal, props.valueFormat) + (inlineTickUnit ? ' ' + unitStr : '')
      shapes.push(svgEl(ctx, 'text', {
        key: 'yt' + t, x: left - 8, y: yy + 4, textAnchor: 'end', className: 'dil-chart-tick',
      }, tickLabel))
    })

    /* 4. Axes (L-shaped left + bottom for continuous numeric plots; categorical
     * charts keep ChatGPT's airy gridlines without heavy border lines). */
    if (isNumericX) {
      shapes.push(svgEl(ctx, 'path', {
        key: 'axes',
        d: 'M ' + left + ' ' + top + ' V ' + (H - bottom) + ' H ' + (W - right),
        fill: 'none',
        className: 'dil-chart-axis-line',
      }, []))
    }

    /* 5. Reference line annotations (dashed vertical/horizontal guides). */
    annotations.forEach((ann, index) => {
      if (ann.type !== 'line') return
      const color = ann.tone !== undefined ? chartColor(ann.tone, index) : 'var(--dil-faint)'
      const dash = ann.dashed === false ? undefined : '4 4'
      if (ann.x !== undefined) {
        const xx = resolveAnnX(ann.x)
        if (Number.isFinite(xx) && xx >= left && xx <= W - right) {
          shapes.push(svgEl(ctx, 'line', {
            key: 'refx' + index, x1: xx, x2: xx, y1: top, y2: H - bottom,
            stroke: color, strokeWidth: 1.25, strokeDasharray: dash, className: 'dil-chart-refline',
          }, []))
          if (ann.label !== undefined) {
            shapes.push(svgEl(ctx, 'text', {
              key: 'refxl' + index, x: xx + 4, y: top + 12, textAnchor: 'start', className: 'dil-chart-tick',
            }, str(ann.label)))
          }
        }
      } else if (ann.y !== undefined && Number.isFinite(Number(ann.y))) {
        const yy = mapY(Number(ann.y))
        if (Number.isFinite(yy) && yy >= top && yy <= H - bottom) {
          shapes.push(svgEl(ctx, 'line', {
            key: 'refy' + index, x1: left, x2: W - right, y1: yy, y2: yy,
            stroke: color, strokeWidth: 1.25, strokeDasharray: dash, className: 'dil-chart-refline',
          }, []))
          if (ann.label !== undefined) {
            shapes.push(svgEl(ctx, 'text', {
              key: 'refyl' + index, x: W - right - 4, y: Math.max(top + 12, yy - 5), textAnchor: 'end', className: 'dil-chart-tick',
            }, str(ann.label)))
          }
        }
      }
    })

    /* 6. Data series (bar first, then area/line, then scatter so dots sit on top). */
    const barFamilies = families.filter((f) => f.type === 'bar')
    if (barFamilies.length > 0) {
      if (stackedBars) {
        const barW = Math.min(52, Math.max(8, slot * 0.56))
        for (let vi = 0; vi < count; vi += 1) {
          let base = yMin
          barFamilies.forEach((family, fi) => {
            const val = Math.max(0, family.values[vi] || 0)
            const yTop = mapY(base + val)
            const yBot = mapY(base)
            const bh = Math.max(0, yBot - yTop)
            shapes.push(svgEl(ctx, 'rect', {
              key: 'bar' + fi + '-' + vi,
              x: mapXCat(vi) - barW / 2,
              y: yTop,
              width: barW,
              height: bh,
              rx: fi === barFamilies.length - 1 ? 4 : 0,
              fill: family.color,
              className: 'dil-chart-bar',
            }, []))
            base += val
          })
          if (props.labels === true) {
            shapes.push(svgEl(ctx, 'text', {
              key: 'blbl' + vi, x: mapXCat(vi), y: mapY(base) - 6,
              textAnchor: 'middle', className: 'dil-chart-value-label',
            }, formatTick(base, props.valueFormat)))
          }
        }
      } else {
        const groupW = Math.min(barFamilies.length === 1 ? 56 : 72, Math.max(10, slot * 0.6))
        const barW = Math.max(4, (groupW - (barFamilies.length - 1) * 3) / barFamilies.length)
        barFamilies.forEach((family, fi) => {
          family.points.forEach((pt, vi) => {
            const yTop = mapY(pt.y)
            const yZero = mapY(Math.max(yMin, 0))
            const bh = Math.max(2, Math.abs(yZero - yTop))
            const bx = mapXPoint(pt, vi) - groupW / 2 + fi * (barW + 3)
            shapes.push(svgEl(ctx, 'rect', {
              key: 'bar' + fi + '-' + vi,
              x: bx,
              y: Math.min(yTop, yZero),
              width: barW,
              height: bh,
              rx: 6,
              fill: pt.tone !== undefined ? chartColor(pt.tone, vi) : family.color,
              className: 'dil-chart-bar',
            }, []))
            if (props.labels === true) {
              shapes.push(svgEl(ctx, 'text', {
                key: 'blbl' + fi + '-' + vi,
                x: bx + barW / 2,
                y: Math.min(yTop, yZero) - 6,
                textAnchor: 'middle',
                className: 'dil-chart-value-label',
              }, formatTick(pt.y, props.valueFormat)))
            }
          })
        })
      }
    }

    families.forEach((family, fi) => {
      if (family.type !== 'line' && family.type !== 'area') return
      const coords = family.points.map((pt, vi) => ({
        x: mapXPoint(pt, vi),
        y: mapY(pt.y),
        val: pt.y,
      }))
      if (coords.length === 0) return
      const useSmooth = props.smooth === true || family.entry.smooth === true
      const useArea = family.type === 'area' || props.area === true || family.entry.area === true
      const baseY = mapY(yMin)
      if (useArea && coords.length >= 2) {
        const areaD = useSmooth
          ? smoothPath(coords) + ' L ' + coords[coords.length - 1].x + ' ' + baseY + ' L ' + coords[0].x + ' ' + baseY + ' Z'
          : 'M ' + coords[0].x + ' ' + baseY + ' ' + coords.map((c) => 'L ' + c.x.toFixed(1) + ' ' + c.y.toFixed(1)).join(' ') + ' L ' + coords[coords.length - 1].x + ' ' + baseY + ' Z'
        shapes.push(svgEl(ctx, 'path', {
          key: 'area' + fi, d: areaD, fill: family.color, className: 'dil-chart-area',
        }, []))
      }
      if (useSmooth && coords.length >= 2) {
        shapes.push(svgEl(ctx, 'path', {
          key: 'line' + fi, d: smoothPath(coords), fill: 'none', stroke: family.color,
          strokeWidth: 2.5, strokeLinecap: 'round', strokeLinejoin: 'round',
          strokeDasharray: family.entry.dashed === true ? '5 4' : undefined,
          className: 'dil-chart-line',
        }, []))
      } else {
        shapes.push(svgEl(ctx, 'polyline', {
          key: 'line' + fi,
          points: coords.map((c) => c.x.toFixed(1) + ',' + c.y.toFixed(1)).join(' '),
          fill: 'none', stroke: family.color, strokeWidth: 2.5,
          strokeLinecap: 'round', strokeLinejoin: 'round',
          strokeDasharray: family.entry.dashed === true ? '5 4' : undefined,
          className: 'dil-chart-line',
        }, []))
      }
      const showDots = props.symbols === true || props.labels === true || coords.length === 1
      const dotR = Number(family.entry.symbolSize) || 4
      if (showDots) {
        coords.forEach((c, vi) => {
          shapes.push(svgEl(ctx, 'circle', {
            key: 'sym' + fi + '-' + vi, cx: c.x, cy: c.y, r: dotR,
            fill: family.color, strokeWidth: 2, className: 'dil-chart-dot dil-chart-dot-ring',
          }, []))
          if (props.labels === true) {
            shapes.push(svgEl(ctx, 'text', {
              key: 'llbl' + fi + '-' + vi, x: c.x, y: c.y - 9,
              textAnchor: 'middle', className: 'dil-chart-value-label',
            }, formatTick(c.val, props.valueFormat)))
          }
        })
      }
    })

    families.forEach((family, fi) => {
      if (family.type !== 'scatter') return
      const dotR = Number(family.entry.symbolSize) || 5
      family.points.forEach((pt, vi) => {
        const px = mapXPoint(pt, vi)
        const py = mapY(pt.y)
        shapes.push(svgEl(ctx, 'circle', {
          key: 'pt' + fi + '-' + vi, cx: px, cy: py, r: dotR,
          fill: pt.tone !== undefined ? chartColor(pt.tone, vi) : family.color,
          className: 'dil-chart-dot',
        }, []))
        if (props.labels === true) {
          shapes.push(svgEl(ctx, 'text', {
            key: 'slbl' + fi + '-' + vi, x: px, y: py - dotR - 5,
            textAnchor: 'middle', className: 'dil-chart-value-label',
          }, formatTick(pt.y, props.valueFormat)))
        }
      })
    })

    /* 7. Point annotations (highlighted working point + optional dashed drop-line). */
    annotations.forEach((ann, index) => {
      if (ann.type !== 'point') return
      const px = resolveAnnX(ann.x)
      const pyVal = Number(ann.y)
      if (!Number.isFinite(px) || !Number.isFinite(pyVal)) return
      const py = mapY(pyVal)
      if (!Number.isFinite(py)) return
      const color = chartColor(ann.tone || 'warn', index)
      if (ann.dropLine === true) {
        shapes.push(svgEl(ctx, 'line', {
          key: 'drop' + index, x1: px, x2: px, y1: py, y2: H - bottom,
          stroke: color, strokeWidth: 1.5, strokeDasharray: '4 4', className: 'dil-chart-refline',
        }, []))
      }
      shapes.push(svgEl(ctx, 'circle', {
        key: 'annpt' + index, cx: px, cy: py, r: 6,
        fill: color, strokeWidth: 2.5, className: 'dil-chart-marker',
      }, []))
      if (ann.label !== undefined) {
        shapes.push(svgEl(ctx, 'text', {
          key: 'annlbl' + index, x: px, y: py - 11,
          textAnchor: 'middle', className: 'dil-chart-value-label',
        }, str(ann.label)))
      }
    })

    /* 8. X-axis labels & optional X-axis title. */
    if (isNumericX) {
      for (let t = 0; t <= 4; t += 1) {
        const val = xMin + ((xMax - xMin) * t) / 4
        const xx = mapXNumeric(val)
        shapes.push(svgEl(ctx, 'text', {
          key: 'xt' + t, x: xx, y: H - bottom + 17, textAnchor: 'middle', className: 'dil-chart-tick',
        }, compactNum(val)))
      }
    } else {
      const stride = count > 12 ? Math.ceil(count / 8) : 1
      categories.forEach((label, index) => {
        if (index % stride !== 0 && index !== count - 1) return
        shapes.push(svgEl(ctx, 'text', {
          key: 'xc' + index, x: mapXCat(index), y: H - bottom + 17, textAnchor: 'middle', className: 'dil-chart-cat',
        }, label))
      })
    }
    if (hasXLabel) {
      shapes.push(svgEl(ctx, 'text', {
        key: 'xlabel', x: left + plotW / 2, y: H - 6, textAnchor: 'middle', className: 'dil-chart-axis-title',
      }, str(props.xLabel)))
    }

    /* Interactive hover metadata for client-side crosshair + tooltip. */
    const hoverColumns = []
    if (isNumericX) {
      const seriesMeta = families.map((family) => ({
        name: family.name,
        color: family.color,
        pts: family.points.map((pt) => ({
          rawX: Number(pt.x),
          rawY: pt.y,
          x: Number(mapXNumeric(Number(pt.x)).toFixed(1)),
          y: Number(mapY(pt.y).toFixed(1)),
          text: formatTick(pt.y, props.valueFormat),
        })),
      }))
      hoverColumns.push(...seriesMeta)
    } else {
      for (let vi = 0; vi < count; vi += 1) {
        const xPos = Number(mapXCat(vi).toFixed(1))
        const items = []
        families.forEach((family) => {
          const pt = family.points[vi]
          if (pt === undefined) return
          items.push({
            name: family.name,
            type: family.type,
            value: pt.y,
            text: formatTick(pt.y, props.valueFormat),
            color: pt.tone !== undefined ? chartColor(pt.tone, vi) : family.color,
            x: xPos,
            y: Number(mapY(pt.y).toFixed(1)),
          })
        })
        if (items.length > 0) {
          hoverColumns.push({
            x: xPos,
            label: categories[vi] !== undefined ? categories[vi] : String(vi + 1),
            items,
          })
        }
      }
    }
    const chartMeta = JSON.stringify({
      kind: isNumericX ? 'numeric' : 'cartesian',
      w: W,
      h: H,
      left,
      top,
      right,
      bottom,
      plotW,
      plotH,
      xMin,
      xMax,
      yMin,
      yMax,
      yLog: useYLog,
      unit: props.unit !== undefined ? str(props.unit) : '',
      xLabel: props.xLabel !== undefined ? str(props.xLabel) : '',
      valueFormat: props.valueFormat || '',
      columns: isNumericX ? [] : hoverColumns,
      series: isNumericX ? hoverColumns : [],
    })

    return el(ctx, 'figure', { className: cx('dil-el', 'dil-chart') }, [
      el(ctx, 'div', { className: frameClass, 'data-dil-chart': chartMeta }, [
        svgEl(ctx, 'svg', {
          viewBox: '0 0 ' + W + ' ' + H,
          preserveAspectRatio: 'xMidYMid meet',
          className: 'dil-chart-svg',
        }, shapes),
        el(ctx, 'div', { className: cx('dil-el', 'dil-chart-axis') }, []),
      ]),
      props.legend === true && families.length > 0
        ? el(ctx, 'figcaption', { className: cx('dil-el', 'dil-chart-legend') },
          families.map((family, index) => el(ctx, 'span', { key: 'lg' + index }, [
            el(ctx, 'span', { className: cx('dil-el', 'dil-chart-swatch'), style: { background: family.color } }, []),
            family.name,
          ])))
        : null,
    ])
  },

  sparkline: (node, props, ctx) => {
    const data = Array.isArray(props.data) ? props.data : []
    const values = data.map((point) => {
      if (typeof point === 'number') return Number.isFinite(point) ? point : 0
      if (Array.isArray(point)) {
        const y = Number(point[1])
        return Number.isFinite(y) ? y : 0
      }
      if (point === null || point === undefined) return 0
      const y = Number(point.y)
      return Number.isFinite(y) ? y : 0
    })
    const height = Math.max(16, Math.min(Number(props.height) || 28, 80))
    const tone = sparkTone(props.tone)
    const padY = 4
    const innerH = Math.max(4, height - padY * 2)
    const minVal = values.length > 0 ? Math.min(...values) : 0
    const maxVal = values.length > 0 ? Math.max(...values) : 1
    const baseMin = minVal >= 0 && maxVal > 0 ? 0 : minVal
    const span = maxVal > baseMin ? maxVal - baseMin : 1
    const coords = values.map((value, index) => ({
      x: values.length === 1 ? 60 : (index / (values.length - 1)) * 120,
      y: padY + innerH - ((value - baseMin) / span) * innerH,
    }))
    const points = coords.map((c) => c.x.toFixed(1) + ',' + c.y.toFixed(1)).join(' ')
    const area = props.area === true && coords.length >= 2
      ? svgEl(ctx, 'polygon', {
        key: 'area',
        points: '0,' + height + ' ' + points + ' 120,' + height,
        className: 'dil-area-fill dil-area-' + tone,
      }, [])
      : null
    const lastPt = coords.length > 0 ? coords[coords.length - 1] : null
    const showLast = lastPt !== null && (props.last === true || coords.length === 1)
    const svg = svgEl(ctx, 'svg', {
      viewBox: '0 0 120 ' + height,
      height,
      preserveAspectRatio: 'none',
      className: 'dil-sparkline',
    }, [
      area,
      coords.length >= 2 ? svgEl(ctx, 'polyline', {
        key: 'line',
        points,
        fill: 'none',
        strokeWidth: 1.5,
        vectorEffect: 'non-scaling-stroke',
        className: 'dil-stroke-' + tone,
      }, []) : null,
    ])
    if (!showLast) return svg
    return el(ctx, 'span', {
      className: cx('dil-el', 'dil-sparkline-wrap'),
      style: { height },
    }, [
      svg,
      el(ctx, 'span', {
        key: 'last',
        className: cx('dil-el', 'dil-sparkline-dot', fillClass(tone)),
        style: {
          left: (lastPt.x / 120 * 100).toFixed(2) + '%',
          top: lastPt.y.toFixed(1) + 'px',
        },
      }, []),
    ])
  },
})
