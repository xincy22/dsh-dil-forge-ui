/**
 * DIL — the data family.
 *
 * table, kv, stat, progress, badge, pill. Numbers stay numbers: a formatted
 * value and a bar width are data, so they are inline, while the surface and the
 * tone are classes.
 *
 * @module dil-core/render/draw/data
 */
import { cx, toneClass, fillClass, badgeToneClass, textAlignClass, kvClass } from '../../theme/index.js'
import { el, str, kids, insetStyle, insetPx, safeUrl } from '../dom.js'
import { register } from '../registry.js'
import { statTrend } from '../misc-helpers.js'
import { renderIconSvg } from '../icons.js'

const isExternalUrl = (url) => typeof url === 'string' && /^https?:/i.test(url)

function formatPercent(rawPercent) {
  if (!Number.isFinite(rawPercent)) return '0%'
  const rounded = Math.round(rawPercent * 10) / 10
  if (rawPercent > 100 || Math.abs(rounded - Math.round(rounded)) > 1e-6) return rounded.toFixed(1) + '%'
  return Math.round(rounded) + '%'
}

register({
  table: (node, props, ctx) => {
    const columns = Array.isArray(props.columns) ? props.columns : []
    const label = (column, index) => {
      if (typeof column === 'string') return column
      if (column === null || column === undefined) return String(index)
      if (column.label !== undefined) return str(column.label)
      if (column.key !== undefined) return str(column.key)
      return String(index)
    }
    const cell = (row, column, index) => {
      if (row === null || row === undefined) return ''
      if (Array.isArray(row)) return row[index] === undefined || row[index] === null ? '' : row[index]
      const key = typeof column === 'string' ? column
        : column === null || column === undefined ? index : column.key === undefined ? index : column.key
      return row[key] === undefined || row[key] === null ? '' : row[key]
    }
    const alignOf = (column) => {
      if (column === null || typeof column !== 'object' || column.align === undefined) return undefined
      if (column.align === 'num') return 'dil-num'
      return textAlignClass(column.align)
    }
    const scalarPad = insetPx(props.cellPadding)
    const cellStyle = scalarPad !== undefined ? { padding: scalarPad } : insetStyle(props.cellPadding, 'padding')
    const header = columns.map((column, index) => el(ctx, 'th', {
      key: 'h' + index,
      className: cx('dil-el', alignOf(column)),
      style: cellStyle,
    }, label(column, index)))
    const rows = (Array.isArray(props.rows) ? props.rows : []).map((row, rowIndex) => el(ctx, 'tr', {
      key: 'r' + rowIndex,
    }, columns.map((column, columnIndex) => el(ctx, 'td', {
      key: 'c' + columnIndex,
      className: cx('dil-el', alignOf(column)),
      style: cellStyle,
    }, String(cell(row, column, columnIndex))))))
    return el(ctx, 'div', {
      className: cx('dil-el', 'dil-table-wrap', 'dil-gap-1'),
    }, [
      el(ctx, 'table', {
        className: cx(
          'dil-el', 'dil-table',
          props.compact === true ? 'dil-table-compact' : undefined,
          props.striped === true ? 'dil-table-striped' : undefined,
          props.size === '13px' ? 'dil-table-size-13px' : undefined,
          props.nowrap === true ? 'dil-table-nowrap' : undefined,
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

  kv: (node, props, ctx) => {
    const horizontal = props.layout === 'row'
    const divided = props.divided === true
    const itemsList = Array.isArray(props.items) ? props.items : []
    const kvVisualLen = (text) => [...String(text)].reduce((acc, ch) => acc + (/[^\x00-\x7f]/.test(ch) ? 1.85 : 1), 0)
    const isLongProse = (entry) => {
      const v = entry.value !== undefined ? str(entry.value) : ''
      if (v === '') return false
      const len = kvVisualLen(v)
      return len > 44 || (entry.icon !== undefined && len > 24)
    }
    const anyPromotedLayer = horizontal && itemsList.some((it) => it !== null && it !== undefined && (it.description !== undefined || isLongProse(it)))
    return el(ctx, 'dl', {
      className: cx(
        'dil-el', 'dil-kv',
        horizontal ? 'dil-kv-horizontal' : kvClass(props.columns),
        divided ? 'dil-kv-divided' : undefined,
      ),
    }, itemsList.map((item, index) => {
      const entry = item === null || item === undefined ? {} : item
      const iconGlyph = entry.icon !== undefined ? renderIconSvg(ctx, entry.icon, 'lg', 'dil-icon-svg dil-kv-icon-svg') : null
      const leading = entry.icon !== undefined
        ? el(ctx, 'span', { className: cx('dil-el', 'dil-kv-icon', entry.tone !== undefined ? toneClass(entry.tone) : undefined) },
          iconGlyph !== null ? iconGlyph : str(entry.icon))
        : entry.swatch !== undefined
          ? el(ctx, 'span', { className: cx('dil-el', 'dil-kv-swatch', fillClass(entry.swatch)) }, [])
          : null
      const href = safeUrl(entry.href)
      const labelText = str(entry.label !== undefined ? entry.label : entry.key)
      const labelEl = href !== undefined
        ? el(ctx, 'a', { href, rel: isExternalUrl(href) ? 'noopener noreferrer' : undefined, className: cx('dil-el', 'dil-link') }, labelText)
        : labelText
      const hasDesc = entry.description !== undefined
      const valueStr = entry.value !== undefined ? str(entry.value) : ''
      const promoteToLayer = horizontal && !hasDesc && valueStr !== ''
        && (isLongProse(entry) || (entry.icon !== undefined && anyPromotedLayer))
      if ((hasDesc || promoteToLayer) && horizontal) {
        const descText = hasDesc ? str(entry.description) : valueStr
        const trailingVal = hasDesc && valueStr !== '' ? valueStr : null
        return el(ctx, 'div', {
          key: 'kv' + index,
          className: cx('dil-el', 'dil-kv-item', 'dil-kv-layer'),
        }, [
          leading,
          el(ctx, 'div', { className: cx('dil-el', 'dil-kv-copy') }, [
            el(ctx, 'dt', { className: cx('dil-el', 'dil-kv-title') }, labelEl),
            el(ctx, 'dd', {
              className: cx('dil-el', 'dil-kv-desc', entry.tone !== undefined ? toneClass(entry.tone) : undefined),
            }, descText),
          ]),
          trailingVal !== null
            ? el(ctx, 'span', {
              className: cx('dil-el', 'dil-kv-value', entry.tone !== undefined ? toneClass(entry.tone) : undefined),
            }, trailingVal)
            : null,
        ])
      }
      return el(ctx, 'div', {
        key: 'kv' + index,
        className: cx('dil-el', 'dil-kv-item'),
      }, [
        el(ctx, 'dt', { className: cx('dil-el', 'dil-kv-key') }, [
          leading,
          el(ctx, 'span', undefined, labelEl),
        ]),
        el(ctx, 'dd', {
          className: cx('dil-el', 'dil-kv-value', entry.tone !== undefined ? toneClass(entry.tone) : undefined),
        }, valueStr),
      ])
    }))
  },

  stat: (node, props, ctx) => {
    const unitSize = props.size === 'lg' ? 'dil-stat-unit-lg' : props.size === 'md' ? 'dil-stat-unit-md' : undefined
    return el(ctx, 'div', {
      className: cx(
        'dil-el', 'dil-stat',
        props.variant === 'card' ? 'dil-stat-card' : props.variant === 'plain' ? 'dil-stat-plain' : undefined,
      ),
    }, [
      el(ctx, 'span', { className: cx('dil-el', 'dil-stat-label') }, str(props.label)),
      el(ctx, 'span', { className: cx('dil-el', 'dil-stat-value') }, [
        el(ctx, 'strong', {
          className: cx(
            'dil-el', 'dil-stat-number',
            props.tone === undefined ? undefined : toneClass(props.tone),
            props.size === 'md' ? 'dil-stat-size-md' : props.size === 'lg' ? 'dil-stat-size-lg' : undefined,
          ),
        }, str(props.value)),
        props.unit === undefined ? null : el(ctx, 'span', {
          className: cx('dil-el', 'dil-stat-unit', unitSize, props.tone === undefined ? undefined : toneClass(props.tone)),
        }, str(props.unit)),
        props.delta === undefined ? null : el(ctx, 'span', {
          className: cx('dil-el', 'dil-stat-delta', 'dil-stat-delta-' + statTrend(props.trend)),
        }, str(props.delta)),
      ]),
      props.help === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-stat-help'),
      }, str(props.help)),
    ])
  },

  /* Progress or proportional segmented bar. Bar width clamps at 100%, while
   * the printed percentage preserves overflow values (e.g. 141.2%). */
  progress: (node, props, ctx) => {
    const segments = Array.isArray(props.segments) ? props.segments.filter(Boolean) : null
    const segSum = segments !== null ? segments.reduce((s, seg) => s + Math.max(0, Number(seg.value) || 0), 0) : 0
    const rawMax = Number(props.max)
    const positiveMax = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : 0
    const max = segments !== null
      ? (Math.max(positiveMax, segSum) || 100)
      : (positiveMax || 100)
    const rawValue = segments !== null && props.value === undefined
      ? segSum
      : Math.max(0, Number(props.value) || 0)
    const rawPercent = (rawValue / max) * 100
    const barWidth = Math.max(0, Math.min(rawPercent, 100))
    const isMetaText = props.valueLabel !== undefined || props.meta !== undefined
    const rightText = props.valueLabel !== undefined
      ? str(props.valueLabel)
      : props.meta !== undefined
        ? str(props.meta)
        : props.showValue === true
          ? formatPercent(rawPercent)
          : null
    const sizeClass = props.size === 'lg' ? 'dil-progress-lg' : props.size === 'sm' ? 'dil-progress-sm' : undefined
    let segEntries = null
    let needsSegLegend = false
    if (segments !== null) {
      segEntries = segments.map((seg) => {
        const segVal = Math.max(0, Number(seg.value) || 0)
        const pct = Math.max(0, Math.min(100, (segVal / max) * 100))
        const label = seg.label !== undefined ? str(seg.label) : ''
        const visualWidth = [...label].reduce((acc, ch) => acc + (/[^\x00-\x7f]/.test(ch) ? 11 : 6.4), 0)
        const estPx = (pct / 100) * 440
        const fitsInline = label === '' || estPx >= visualWidth + 16
        if (label !== '' && !fitsInline) needsSegLegend = true
        return { seg, segVal, pct, label, tone: seg.tone || 'brand', fitsInline }
      })
    }
    return el(ctx, 'div', {
      className: cx('dil-el', 'dil-progress', sizeClass),
    }, [
      props.label === undefined && rightText === null ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-progress-head'),
      }, [
        el(ctx, 'span', { className: cx('dil-el', 'dil-progress-label') }, str(props.label)),
        rightText !== null
          ? (isMetaText && props.tone !== 'error'
            ? el(ctx, 'span', { className: cx('dil-el', 'dil-progress-meta') }, rightText)
            : el(ctx, 'strong', {
              className: cx('dil-el', 'dil-progress-value', props.tone === 'error' ? toneClass('error') : undefined),
            }, rightText))
          : '',
      ]),
      segEntries !== null
        ? el(ctx, 'div', { className: cx('dil-el', 'dil-progress-segments') }, segEntries.map((entry, index) => el(ctx, 'span', {
          key: 'seg' + index,
          title: entry.label !== '' ? entry.label + ' (' + entry.segVal + ')' : String(entry.segVal),
          className: cx('dil-el', 'dil-progress-segment', fillClass(entry.tone)),
          style: { width: entry.pct.toFixed(3) + '%' },
        }, entry.fitsInline ? entry.label : '')))
        : el(ctx, 'div', { className: cx('dil-el', 'dil-progress-track') }, el(ctx, 'div', {
          className: cx('dil-el', 'dil-progress-bar', fillClass(props.tone)),
          style: { width: barWidth.toFixed(2) + '%' },
        }, [])),
      needsSegLegend
        ? el(ctx, 'div', { className: cx('dil-el', 'dil-progress-legend') }, segEntries
          .filter((entry) => entry.label !== '')
          .map((entry, index) => el(ctx, 'span', {
            key: 'segl' + index,
            className: cx('dil-el', 'dil-progress-legend-item'),
          }, [
            el(ctx, 'span', { className: cx('dil-el', 'dil-progress-legend-swatch', fillClass(entry.tone)) }, []),
            el(ctx, 'span', undefined, entry.label),
            el(ctx, 'span', { className: cx('dil-el', 'dil-progress-legend-val') }, String(entry.segVal)),
          ])))
        : null,
      props.description === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-progress-desc'),
      }, str(props.description)),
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

  pill: (node, props, ctx) => {
    if (props.variant === 'swatch') {
      return el(ctx, 'span', {
        className: cx('dil-el', 'dil-pill-swatch'),
      }, [
        el(ctx, 'span', {
          className: cx('dil-el', 'dil-pill-swatch-box', fillClass(props.tone || 'brand')),
        }, []),
        kids(node, ctx),
      ])
    }
    return el(ctx, 'span', {
      className: cx(
        'dil-el', 'dil-pill',
        props.tone === undefined ? undefined : badgeToneClass(props.tone),
        props.size === 'sm' ? 'dil-pill-sm' : undefined,
      ),
    }, kids(node, ctx))
  },
})
