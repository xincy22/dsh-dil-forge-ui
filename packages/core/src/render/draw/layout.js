/**
 * DIL — the layout family.
 *
 * box, row, grid, card, divider, spacer, scroll, columns, tabs, tab, reveal.
 * These draw containers only: the CSS grid, the spacing ladder and the surface
 * role decide the look, and the children are drawn by the registry like
 * anywhere else. No colour is named here — a tone is a class.
 *
 * @module dil-core/render/draw/layout
 */
import {
  SPACE,
  cx, pad, gap, marginY, marginClass, radiusClass,
  edgeClass, alignClass, justifyClass, widthClass, gridClass,
} from '../../theme/index.js'
import { el, mergeCss, step, str, surfaceClassNames, surfaceStyle, styleOf, insetStyle, kids } from '../dom.js'
import { register, lookup } from '../registry.js'

register({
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
    style: surfaceStyle(props),
  }, kids(node, ctx)),

  grid: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-grid', gridClass(props.columns), pad(props.padding), gap(props.gap)),
    style: surfaceStyle(props),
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
      props.align === undefined ? undefined : alignClass(props.align),
      props.variant === 'flat' ? 'dil-card-flat' : undefined,
      marginClass(props.margin),
    ),
    style: styleOf(surfaceStyle(props), insetStyle(props.margin, 'margin')),
  }, [
    props.title === undefined ? null : el(ctx, 'div', {
      className: cx('dil-el', 'dil-card-title'),
    }, str(props.title)),
    kids(node, ctx),
  ]),

  divider: (node, props, ctx) => {
    const rule = props.variant === 'rule'
    return el(ctx, 'div', {
      className: cx(
        'dil-el', 'dil-divider', rule ? 'dil-divider-rule' : undefined,
        props.spacing === undefined ? 'dil-my-2' : marginY(props.spacing),
      ),
      style: insetStyle(props.spacing, 'margin'),
    }, [
      el(ctx, 'div', { className: cx('dil-el', 'dil-divider-line') }, []),
      rule || props.label === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-divider-label'),
      }, str(props.label)),
      rule ? null : el(ctx, 'div', { className: cx('dil-el', 'dil-divider-line') }, []),
    ])
  },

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
    }, lookup()(child, ctx))))
  },

  tabs: (node, props, ctx) => {
    const matches = node.children.filter((child) => child.props.id === props.value)
    const active = matches[0] === undefined ? node.children[0] : matches[0]
    const segmented = props.variant === 'segmented'
    return el(ctx, 'div', {
      className: cx('dil-el', 'dil-tabs', segmented ? 'dil-tabs-segmented' : undefined),
    }, [
      el(ctx, 'div', {
        className: cx('dil-el', 'dil-tabs-bar'),
        role: 'tablist',
      }, node.children.map((child) => el(ctx, 'button', {
        key: 'tab' + child.id,
        type: 'button',
        role: 'tab',
        'aria-selected': child === active,
        onClick: typeof props.onChange === 'function' ? () => props.onChange(child.props.id) : undefined,
        className: cx('dil-el', 'dil-tab-item', child === active ? 'dil-tab-active' : undefined),
      }, str(child.props.label)))),
      el(ctx, 'div', { className: cx('dil-el', 'dil-tabs-body'), role: 'tabpanel' },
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
})
