/**
 * DIL — the chart family.
 *
 * chart and sparkline. These are the only two components that emit SVG, and SVG
 * takes geometry as attributes (viewBox, points) while CSS words go in style —
 * the split ../dom.js's svgEl performs. Only coordinates stay inline; they are
 * the series.
 *
 * @module dil-plugin/render/draw/chart
 */
import { cx } from '../../theme.js'
import { el, svgEl, str } from '../dom.js'
import { register } from '../registry.js'
import { sparkTone } from '../misc-helpers.js'

register({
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
})
