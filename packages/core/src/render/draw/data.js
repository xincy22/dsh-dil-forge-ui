/**
 * DIL — the data family.
 *
 * table, kv, stat, progress, badge, pill. Numbers stay numbers: a formatted
 * value and a bar width are data, so they are inline, while the surface and the
 * tone are classes.
 *
 * @module dil-core/render/draw/data
 */
import { cx, gap, toneClass, fillClass, badgeToneClass, textAlignClass, kvClass } from '../../theme/index.js'
import { el, str, kids, insetStyle } from '../dom.js'
import { register } from '../registry.js'
import { statTrend } from '../misc-helpers.js'

register({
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
      if (column.align === 'num') return 'dil-num'
      return textAlignClass(column.align)
    }
    const cellStyle = insetStyle(props.cellPadding, 'padding')
    const header = columns.map((column, index) => el(ctx, 'th', {
      key: 'h' + index,
      className: cx('dil-el', alignOf(column)),
      style: cellStyle,
    }, label(column, index)))
    const rows = (props.rows === undefined ? [] : props.rows).map((row, rowIndex) => el(ctx, 'tr', {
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
        className: cx(
          'dil-el', 'dil-stat-number',
          props.tone === undefined ? undefined : toneClass(props.tone),
          props.size === 'md' ? 'dil-stat-size-md' : props.size === 'lg' ? 'dil-stat-size-lg' : undefined,
        ),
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
    className: cx(
      'dil-el', 'dil-pill', props.tone === undefined ? undefined : toneClass(props.tone),
      props.size === 'sm' ? 'dil-pill-sm' : undefined,
    ),
  }, kids(node, ctx)),

  /* The diameter is a token, so it is a class; a source image fills it. */
})
