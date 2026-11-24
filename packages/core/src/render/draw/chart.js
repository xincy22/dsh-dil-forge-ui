/**
 * DIL — the chart family.
 *
 * chart and sparkline. These are the only two components that emit SVG, and SVG
 * takes geometry as attributes (viewBox, points) while CSS words go in style —
 * the split ../dom.js's svgEl performs. Only coordinates stay inline; they are
 * the series.
 *
 * @module dil-core/render/draw/chart
 */
import { cx } from '../../theme/index.js'
import { el, svgEl, str } from '../dom.js'
import { register } from '../registry.js'
import { sparkTone } from '../misc-helpers.js'

register({
  /* One chart, any number of series. Values are data, so geometry stays
   * inline; paints come from the chart token ladder. No library, no network. */
  chart: (node, props, ctx) => {
    const series = (props.series === undefined ? [] : props.series)
      .filter((entry) => entry !== null && entry !== undefined)
    const height = Math.max(60, Math.min(Number(props.height) || 160, 420))
    const families = series.map((entry, index) => ({
      entry,
      name: str(entry.name, 'series ' + (index + 1)),
      tone: entry.tone,
      color: 'var(--dil-chart-' + ((index % 6) + 1) + ')',
      values: (entry.data === undefined ? [] : entry.data).map((value) => {
        if (typeof value === 'number') return value
        if (Array.isArray(value)) return Number(value[1]) || 0
        if (value === null || value === undefined) return 0
        return Number(value.y) || 0
      }),
    }))
    const all = families.flatMap((family) => family.values)
    const high = Math.max(1, ...all.map((value) => Math.abs(value)))
    const type = props.type === undefined ? 'bar' : props.type
    const empty = families.length === 0 || all.length === 0
    const W = 320
    const centerX = W / 2
    const cy = height / 2

    const circle = (family, value, index, count, key) => {
      const x = count === 1 ? centerX : (index / (count - 1)) * (W - 12) + 6
      const y = height - (value / high) * (height - 10)
      return svgEl(ctx, 'circle', {
        key, cx: x, cy: y, r: 3, fill: family.color,
        className: 'dil-chart-dot',
      }, [])
    }
    const linePoints = (family) => family.values.map((value, index) =>
      (index / Math.max(1, family.values.length - 1)) * W + ',' + (height - (value / high) * (height - 8))).join(' ')

    const shapes = []
    if (type === 'pie' || type === 'donut') {
      const total = all.reduce((sum, value) => sum + Math.abs(value), 0) || 1
      const radius = Math.min(centerX - 12, cy - 8)
      let offset = 0
      if (type === 'donut') {
        const circumference = 2 * Math.PI * radius
        families.forEach((family, fi) => family.values.forEach((value, vi) => {
          const length = (Math.abs(value) / total) * circumference
          shapes.push(svgEl(ctx, 'circle', {
            key: 'arc' + fi + '-' + vi, cx: centerX, cy, r: radius, fill: 'none',
            stroke: 'var(--dil-chart-' + (((fi * 3 + vi) % 6) + 1) + ')', strokeWidth: Math.max(10, radius * 0.34),
            strokeDasharray: Math.max(0, length - 1) + ' ' + (circumference - Math.max(0, length - 1)),
            strokeDashoffset: -offset, transform: 'rotate(-90 ' + centerX + ' ' + cy + ')',
            className: 'dil-chart-arc',
          }, []))
          offset += length
        }))
      } else {
        families.forEach((family, fi) => family.values.forEach((value, vi) => {
          const start = (offset / total) * Math.PI * 2 - Math.PI / 2
          offset += Math.abs(value)
          const end = (offset / total) * Math.PI * 2 - Math.PI / 2
          const large = end - start > Math.PI ? 1 : 0
          const d = 'M ' + centerX + ' ' + cy + ' L ' + (centerX + radius * Math.cos(start)) + ' ' + (cy + radius * Math.sin(start))
            + ' A ' + radius + ' ' + radius + ' 0 ' + large + ' 1 ' + (centerX + radius * Math.cos(end)) + ' ' + (cy + radius * Math.sin(end)) + ' Z'
          shapes.push(svgEl(ctx, 'path', { key: 'slice' + fi + '-' + vi, d, fill: 'var(--dil-chart-' + (((fi * 3 + vi) % 6) + 1) + ')', className: 'dil-chart-slice' }, []))
        }))
      }
    } else if (type === 'scatter') {
      families.forEach((family, fi) => family.values.forEach((value, vi) => shapes.push(circle(family, value, vi, family.values.length, 'pt' + fi + '-' + vi))))
    } else if (type === 'line' || type === 'area') {
      families.forEach((family, fi) => {
        const points = linePoints(family)
        if (props.area === true || family.entry.area === true) {
          shapes.push(svgEl(ctx, 'polygon', {
            key: 'area' + fi, points: '0,' + height + ' ' + points + ' ' + W + ',' + height,
            fill: family.color, className: 'dil-chart-area',
          }, []))
        }
        shapes.push(svgEl(ctx, 'polyline', {
          key: 'line' + fi, points, fill: 'none', stroke: family.color,
          strokeWidth: 2, 'vectorEffect': 'non-scaling-stroke', className: 'dil-chart-line',
        }, []))
        if (props.symbols === true) family.values.forEach((value, vi) => shapes.push(circle(family, value, vi, family.values.length, 'sym' + fi + '-' + vi)))
      })
    } else {
      const count = Math.max(1, ...families.map((family) => family.values.length))
      const slot = W / count
      const barWidth = Math.max(2, (slot - 8) / Math.max(1, families.length))
      families.forEach((family, fi) => family.values.forEach((value, vi) => {
        const barHeight = (value / high) * (height - 8)
        shapes.push(svgEl(ctx, 'rect', {
          key: 'bar' + fi + '-' + vi,
          x: vi * slot + 4 + fi * barWidth,
          y: height - barHeight,
          width: barWidth,
          height: barHeight,
          rx: 2,
          fill: family.color,
          className: 'dil-chart-bar',
        }, []))
      }))
    }

    return el(ctx, 'figure', { className: cx('dil-el', 'dil-chart') }, [
      empty
        ? el(ctx, 'div', { className: cx('dil-el', 'dil-chart-empty') }, 'chart: no series to draw')
        : el(ctx, 'div', { className: cx('dil-el', 'dil-chart-frame') }, [
          svgEl(ctx, 'svg', {
            viewBox: '0 0 ' + W + ' ' + height,
            preserveAspectRatio: type === 'pie' || type === 'donut' ? 'xMidYMid meet' : 'none',
            style: { height: height + 'px' },
            className: 'dil-chart-svg',
          }, shapes),
          el(ctx, 'div', { className: cx('dil-el', 'dil-chart-axis') }, []),
        ]),
      props.legend === true && families.length > 0
        ? el(ctx, 'figcaption', { className: cx('dil-el', 'dil-chart-legend') },
          families.map((family, index) => el(ctx, 'span', { key: 'lg' + index }, family.name)))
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
})
