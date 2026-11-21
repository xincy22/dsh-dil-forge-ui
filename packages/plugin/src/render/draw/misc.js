/**
 * DIL — the misc family.
 *
 * timeline, steps, codeblock, json. Four components that carry their content in
 * `items` or in text rather than in children, so each reads its own prop shape.
 *
 * @module dil-plugin/render/draw/misc
 */
import { cx, gap, fillClass } from '../../theme.js'
import { el, step, str } from '../dom.js'
import { register } from '../registry.js'
import { textOf, safeJson } from '../handlers.js'

register({
  timeline: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-timeline', 'dil-gap-3', props.compact === true ? 'dil-timeline-compact' : undefined),
    style: { gap: props.compact === true ? 6 : 10 },
  }, (props.items === undefined ? [] : props.items).map((item, index) => el(ctx, 'div', {
    key: 'tl' + index,
    className: cx('dil-el', 'dil-timeline-item'),
  }, [
    el(ctx, 'span', {
      className: cx('dil-el', 'dil-timeline-dot', item !== null && item !== undefined && item.tone !== undefined ? fillClass(item.tone) : undefined),
    }, []),
    el(ctx, 'div', { className: cx('dil-el', 'dil-timeline-body') }, [
      el(ctx, 'span', { className: cx('dil-el', 'dil-timeline-head') }, [
        el(ctx, 'strong', {
          className: cx('dil-el', 'dil-timeline-title'),
        }, str(item === null || item === undefined ? '' : item.title)),
        item === null || item === undefined || item.time === undefined
          ? null : el(ctx, 'span', {
            className: cx('dil-el', 'dil-timeline-time'),
          }, str(item.time)),
      ]),
      item === null || item === undefined || item.body === undefined
        ? null : el(ctx, 'span', {
          className: cx('dil-el', 'dil-timeline-note'),
        }, str(item.body)),
    ]),
  ]))),

  steps: (node, props, ctx) => el(ctx, 'ol', {
    className: cx('dil-el', 'dil-steps'),
  }, (props.steps === undefined ? [] : props.steps).map((entry, index) => {
    const current = Number(props.current) || 0
    const item = entry === null || entry === undefined ? {} : entry
    const state = item.done === true ? 'dil-step-done' : index === current ? 'dil-step-current' : undefined
    return el(ctx, 'li', {
      key: 'st' + index,
      className: cx('dil-el', 'dil-step'),
    }, [
      el(ctx, 'span', {
        className: cx('dil-el', 'dil-step-number', state),
      }, item.done === true ? '\u2713' : String(index + 1)),
      el(ctx, 'span', { className: cx('dil-el', 'dil-step-text') }, [
        el(ctx, 'strong', { className: cx('dil-el', 'dil-step-title') }, str(item.title)),
        item.body === undefined ? null : el(ctx, 'span', {
          className: cx('dil-el', 'dil-step-note'),
        }, str(item.body)),
      ]),
    ])
  })),

  codeblock: (node, props, ctx) => el(ctx, 'figure', {
    className: cx('dil-el', 'dil-codeblock', props.wrap === true ? 'dil-codeblock-wrap' : undefined),
  }, [
    props.filename === undefined ? null : el(ctx, 'figcaption', {
      className: cx('dil-el', 'dil-codeblock-filename'),
    }, str(props.filename)),
    el(ctx, 'pre', undefined, el(ctx, 'code', undefined, textOf(node))),
  ]),

  json: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-json'),
  }, [
    props.label === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-json-label'),
    }, str(props.label)),
    el(ctx, 'pre', undefined, safeJson(props.value)),
  ]),
})
