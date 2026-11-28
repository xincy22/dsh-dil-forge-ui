/**
 * DIL — the text family.
 *
 * title, text, bold, italic, code, caption, label, link, kbd, quote, callout,
 * list, item, math. Typography is two classes wide (size and weight) plus a
 * tone; the text itself is the node's children, so inline markup and formulas
 * arrive already lowered.
 *
 * @module dil-core/render/draw/text
 */
import { cx, gap, marginY, edgeClass, toneClass } from '../../theme/index.js'
import { el, step, str, textClassNames, kids, insetStyle } from '../dom.js'
import { register } from '../registry.js'

const HEADING_TAG = { 1: 'h1', 2: 'h2', 3: 'h3' }

register({
  title: (node, props, ctx) => el(ctx, HEADING_TAG[props.level] || 'h3', {
    className: cx(
      textClassNames(props, '2xl', 'dil-title'),
      props.level === undefined ? undefined : 'dil-title-level-' + props.level,
      marginY(props.marginY),
    ),
  }, kids(node, ctx)),

  text: (node, props, ctx) => el(ctx, 'p', {
    className: cx(textClassNames(props, 'md', 'dil-text'), marginY(props.marginY)),
  }, kids(node, ctx)),

  bold: (node, props, ctx) => el(ctx, 'strong', {
    className: cx('dil-el', 'dil-bold', props.tone === undefined ? undefined : toneClass(props.tone)),
  }, kids(node, ctx)),

  italic: (node, props, ctx) => el(ctx, 'em', {
    className: cx('dil-el', 'dil-italic'),
  }, kids(node, ctx)),

  code: (node, props, ctx) => el(ctx, 'code', {
    className: cx('dil-el', 'dil-code', props.tone === undefined ? undefined : toneClass(props.tone)),
  }, kids(node, ctx)),

  caption: (node, props, ctx) => el(ctx, 'span', {
    className: cx(textClassNames({ size: 'sm' }, 'sm', 'dil-caption'), marginY(props.marginY)),
  }, kids(node, ctx)),

  label: (node, props, ctx) => el(ctx, 'span', {
    className: textClassNames({ size: 'sm', weight: 'medium' }, 'sm', 'dil-label'),
  }, kids(node, ctx)),

  link: (node, props, ctx) => el(ctx, 'a', {
    href: props.href,
    className: cx('dil-el', 'dil-link'),
  }, kids(node, ctx)),

  kbd: (node, props, ctx) => el(ctx, 'kbd', {
    className: cx('dil-el', 'dil-kbd'),
  }, kids(node, ctx)),

  quote: (node, props, ctx) => el(ctx, 'blockquote', {
    className: cx('dil-el', 'dil-quote'),
  }, [
    kids(node, ctx),
    props.cite === undefined ? null : el(ctx, 'cite', {
      className: cx('dil-el', 'dil-quote-cite'),
    }, str(props.cite)),
  ]),

  callout: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-callout', 'dil-gap-1', edgeClass(step(props.tone, 'info'), 'info')),
  }, [
    props.title === undefined ? null : el(ctx, 'div', {
      className: cx('dil-el', 'dil-callout-title'),
    }, [
      props.icon === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-callout-icon'),
      }, str(props.icon)),
      str(props.title),
    ]),
    kids(node, ctx),
  ]),

  list: (node, props, ctx) => el(ctx, props.ordered === true ? 'ol' : 'ul', {
    className: cx('dil-el', 'dil-list', gap(props.gap), props.ordered === true ? 'dil-list-ordered' : undefined),
    style: insetStyle(props.gap, 'gap'),
  }, kids(node, ctx)),

  item: (node, props, ctx) => el(ctx, 'li', {
    className: cx('dil-el', 'dil-item', props.marker === undefined ? undefined : 'dil-item-bare'),
  }, [
    props.marker === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-item-marker'),
    }, str(props.marker)),
    kids(node, ctx),
  ]),

  /* A formula is left as source for the host to typeset; the block switch is
   * geometry, so it stays inline and a preview can read it. */
  math: (node, props, ctx) => {
    const block = props.display === true || props.inline === false
    return el(ctx, 'span', {
      className: cx('dil-el', block ? 'dil-math' : 'dil-inline-math'),
      style: { display: block ? 'block' : 'inline-block' },
    }, str(props.value))
  },
})
