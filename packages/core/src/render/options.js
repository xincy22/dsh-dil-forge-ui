/**
 * DIL — option lists.
 *
 * `options` is the one prop shape three components share (radio, segmented,
 * select). It arrives as strings, numbers, or `{ value, label, description, meta }`,
 * and every consumer wants the same normalised array, so the reading happens
 * here once.
 *
 * @module dil-core/render/options
 */
import { cx } from '../theme/index.js'
import { el, str } from './dom.js'

/* ---- option lists ---- */

/** Options arrive as strings, numbers, or { value, label, description, meta }. */
export function optionList(options) {
  const list = Array.isArray(options) ? options : []
  const out = []
  for (let index = 0; index < list.length; index += 1) {
    const option = list[index]
    if (option === null || option === undefined) continue
    if (typeof option === 'string' || typeof option === 'number') {
      out.push({ value: option, label: String(option) })
      continue
    }
    out.push({
      value: option.value === undefined ? index : option.value,
      label: str(option.label === undefined ? (option.value === undefined ? index : option.value) : option.label),
      description: option.description,
      meta: option.meta,
    })
  }
  return out
}

/** Row of radio inputs, shared by radio and radio-group. */
export function optionRows(props, ctx) {
  const interactive = typeof props.onChange === 'function'
  return optionList(props.options).map((option, index) => el(ctx, 'label', {
    key: 'opt' + index,
    className: cx('dil-el', 'dil-choice'),
  }, [
    el(ctx, 'input', {
      type: 'radio', name: props.name, checked: props.value === option.value,
      readOnly: interactive ? undefined : true,
      onChange: interactive ? () => props.onChange(option.value) : undefined,
      className: 'dil-choice-input',
    }, []),
    el(ctx, 'span', {
      className: cx('dil-el', 'dil-check-text'),
    }, [
      option.label,
      option.description === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-check-description'),
      }, str(option.description)),
    ]),
  ]))
}

export function segmentedRow(props, ctx) {
  return el(ctx, 'div', {
    className: cx('dil-el', 'dil-segmented', props.fullWidth === true || props.block === true ? 'dil-segmented-full' : undefined),
  }, optionList(props.options).map((option, index) => el(ctx, 'button', {
    key: 'seg' + index, type: 'button',
    'aria-pressed': props.value === option.value,
    onClick: typeof props.onChange === 'function' ? () => props.onChange(option.value) : undefined,
    className: cx('dil-el', props.value === option.value ? 'dil-segmented-active' : undefined),
  }, str(option.label))))
}
