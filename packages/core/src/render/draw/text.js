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
import { cx, gap, marginY, edgeClass, toneClass, fillClass } from '../../theme/index.js'
import { el, step, str, textClassNames, kids, gapStyle, safeUrl } from '../dom.js'
import { register } from '../registry.js'
import { renderIconSvg } from '../icons.js'

const HEADING_TAG = Object.assign(Object.create(null), { 1: 'h1', 2: 'h2', 3: 'h3' })
const isExternalUrl = (url) => typeof url === 'string' && /^https?:/i.test(url)

register({
  title: (node, props, ctx) => {
    const tag = props.level !== undefined && Object.prototype.hasOwnProperty.call(HEADING_TAG, props.level)
      ? HEADING_TAG[props.level] : 'h3'
    const fallbackSize = props.level === undefined ? '2xl' : undefined
    return el(ctx, tag, {
      className: cx(
        textClassNames(props, fallbackSize, 'dil-title'),
        props.level === undefined ? undefined : 'dil-title-level-' + props.level,
        marginY(props.marginY),
      ),
    }, kids(node, ctx))
  },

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
    className: cx(textClassNames({ size: 'sm', tone: props.tone }, 'sm', 'dil-caption'), marginY(props.marginY)),
  }, kids(node, ctx)),

  label: (node, props, ctx) => el(ctx, 'span', {
    className: textClassNames({ size: 'sm', weight: 'medium', tone: props.tone }, 'sm', 'dil-label'),
  }, kids(node, ctx)),

  link: (node, props, ctx) => {
    const href = safeUrl(props.href)
    return el(ctx, 'a', {
      href,
      rel: isExternalUrl(href) ? 'noopener noreferrer' : undefined,
      onClick: typeof props.onClick === 'function' ? props.onClick : undefined,
      className: cx('dil-el', 'dil-link'),
    }, kids(node, ctx))
  },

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

  callout: (node, props, ctx) => {
    const iconSvg = props.icon !== undefined ? renderIconSvg(ctx, props.icon, 'sm') : null
    const iconEl = props.icon === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-callout-icon'),
    }, iconSvg !== null ? iconSvg : str(props.icon))
    return el(ctx, 'div', {
      className: cx('dil-el', 'dil-callout', 'dil-gap-1', edgeClass(step(props.tone, 'info'), 'info')),
    }, [
      props.title !== undefined
        ? el(ctx, 'div', { className: cx('dil-el', 'dil-callout-title') }, [iconEl, str(props.title)])
        : iconEl,
      kids(node, ctx),
    ])
  },

  list: (node, props, ctx) => el(ctx, props.ordered === true ? 'ol' : 'ul', {
    className: cx(
      'dil-el', 'dil-list', gap(props.gap),
      props.ordered === true ? 'dil-list-ordered' : undefined,
      props.variant === 'plain' ? 'dil-list-plain'
        : props.variant === 'divided' ? 'dil-list-divided'
        : props.variant === 'checklist' ? 'dil-list-checklist'
        : undefined,
    ),
    style: gapStyle(props.gap),
  }, kids(node, ctx)),

  item: (node, props, ctx) => {
    const isChecked = props.checked === true
    const iconSvg = isChecked
      ? renderIconSvg(ctx, 'check', 'sm')
      : props.icon !== undefined ? renderIconSvg(ctx, props.icon, 'sm') : null
    const hasCustomLead = props.marker !== undefined || isChecked || props.icon !== undefined
    if (!hasCustomLead && props.description === undefined) {
      return el(ctx, 'li', { className: cx('dil-el', 'dil-item') }, kids(node, ctx))
    }
    return el(ctx, 'li', {
      className: cx('dil-el', 'dil-item', hasCustomLead ? 'dil-item-bare' : undefined),
    }, [
      isChecked
        ? el(ctx, 'span', { className: cx('dil-el', 'dil-item-check', fillClass(props.tone || 'success')) }, iconSvg)
        : props.icon !== undefined
          ? el(ctx, 'span', { className: cx('dil-el', 'dil-item-icon', props.tone !== undefined ? toneClass(props.tone) : undefined) },
            iconSvg !== null ? iconSvg : str(props.icon))
          : props.marker !== undefined
            ? el(ctx, 'span', { className: cx('dil-el', 'dil-item-marker') }, str(props.marker))
            : null,
      el(ctx, 'span', { className: cx('dil-el', 'dil-item-content') }, [
        kids(node, ctx),
        props.description === undefined ? null : el(ctx, 'span', {
          className: cx('dil-el', 'dil-item-desc'),
        }, str(props.description)),
      ]),
    ])
  },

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
