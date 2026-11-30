/**
 * DIL — the controls family.
 *
 * slider, switch, checkbox, radio, segmented, select, input, textarea, stepper,
 * rating, option, field, button, actions, form. Every one of them reports a
 * value through a handler the runtime bound; the adapters that translate a DOM
 * event into that value live in ../handlers.js.
 *
 * @module dil-core/render/draw/controls
 */
import { cx, pad, gap, justifyClass, toneClass } from '../../theme/index.js'
import { el, step, str, kids, insetStyle, gapStyle, styleOf } from '../dom.js'
import { register } from '../registry.js'
import { optionList, optionRows, segmentedRow } from '../options.js'
import { changeOf, toggleOf, stepOf, formatNumber, readFormValues } from '../handlers.js'
import { buttonVariant } from '../misc-helpers.js'

const NOOP = () => {}

register({
  slider: (node, props, ctx) => {
    // Where the value sits between min and max, as a percentage. The CSS rail
    // paints a filled portion up to this point so the number is readable at a
    // glance instead of being inferred from a thumb on a uniform track.
    const min = Number(props.min) || 0
    const max = Number(props.max) === 0 ? 0 : (Number(props.max) || 100)
    const value = Number(props.value) || 0
    const progress = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0
    const onChange = changeOf(props.onChange, (event) => Number(event.target.value))
    return el(ctx, 'label', {
      className: cx('dil-el', 'dil-slider'),
    }, [
      el(ctx, 'span', { className: cx('dil-el', 'dil-slider-head') }, [
        el(ctx, 'span', undefined, str(props.label)),
        el(ctx, 'strong', {
          className: cx('dil-el', 'dil-slider-value'),
        }, formatNumber(props.value, props.format) + str(props.unit)),
      ]),
      el(ctx, 'input', {
        type: 'range', min: props.min, max: props.max, step: props.step,
        value: props.value === undefined || props.value === null ? 0 : props.value,
        readOnly: onChange === undefined ? true : undefined,
        onChange,
        className: cx('dil-el', 'dil-range'),
        style: { '--dil-range-progress': progress + '%' },
      }, []),
      Array.isArray(props.marks)
        ? el(ctx, 'span', {
          className: cx('dil-el', 'dil-slider-marks'),
        }, props.marks.map((mark, index) => el(ctx, 'span', { key: 'mk' + index }, str(mark))))
        : props.marks === true
          ? el(ctx, 'span', {
            className: cx('dil-el', 'dil-slider-marks'),
          }, [
            el(ctx, 'span', { key: 'mk0' }, str(props.min)),
            el(ctx, 'span', { key: 'mk1' }, str(props.max)),
          ])
          : null,
    ])
  },

  /* The knob's offset is the switch's state, so it stays inline; everything
   * else (the pill, the knob's size, the hover and focus rings) is CSS. */
  switch: (node, props, ctx) => el(ctx, 'label', {
    className: cx('dil-el', 'dil-switch', props.disabled === true ? 'dil-switch-disabled' : undefined),
  }, [
    el(ctx, 'button', {
      type: 'button', role: 'switch', 'aria-checked': props.checked === true,
      disabled: props.disabled === true,
      onClick: props.disabled === true ? undefined : toggleOf(props.onChange, props.checked === true),
      className: cx('dil-el', 'dil-switch-track'),
    }, el(ctx, 'span', {
      className: cx('dil-el', 'dil-switch-knob'),
      style: { left: (props.checked === true ? 19 : 3) + 'px' },
    }, [])),
    props.label === undefined ? null : el(ctx, 'span', undefined, str(props.label)),
  ]),

  checkbox: (node, props, ctx) => {
    const onChange = toggleOf(props.onChange, props.checked === true)
    return el(ctx, 'label', {
      className: cx('dil-el', 'dil-check'),
    }, [
      el(ctx, 'input', {
        type: 'checkbox', checked: props.checked === true, disabled: props.disabled === true,
        readOnly: onChange === undefined ? true : undefined,
        onChange,
        className: cx('dil-el', 'dil-check-input'),
      }, []),
      el(ctx, 'span', { className: cx('dil-el', 'dil-check-text') }, [
        str(props.label),
        props.description === undefined ? null : el(ctx, 'span', {
          className: cx('dil-el', 'dil-check-description'),
        }, str(props.description)),
      ]),
    ])
  },

  radio: (node, props, ctx) => {
    const group = el(ctx, 'div', {
      className: cx('dil-el', 'dil-choice-group', props.direction === 'row' ? 'dil-choice-row' : undefined),
    }, optionRows(props, ctx))
    if (props.label === undefined) return group
    return el(ctx, 'div', { className: cx('dil-el', 'dil-field') }, [
      el(ctx, 'span', { className: cx('dil-el', 'dil-field-label') }, str(props.label)),
      group,
    ])
  },

  'radio-group': (node, props, ctx) => {
    const group = el(ctx, 'div', {
      className: cx('dil-el', 'dil-choice-group', props.direction === 'row' ? 'dil-choice-row' : undefined),
    }, optionRows(props, ctx))
    if (props.label === undefined) return group
    return el(ctx, 'div', { className: cx('dil-el', 'dil-field') }, [
      el(ctx, 'span', { className: cx('dil-el', 'dil-field-label') }, str(props.label)),
      group,
    ])
  },

  segmented: (node, props, ctx) => segmentedRow(props, ctx),
  'segmented-control': (node, props, ctx) => segmentedRow(props, ctx),

  /* Fields: a caption above a canvas control with a hairline ring. */
  select: (node, props, ctx) => {
    const onChange = changeOf(props.onChange, (event) => event.target.value)
    return el(ctx, 'label', {
      className: cx('dil-el', 'dil-field'),
    }, [
      props.label === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-field-label'),
      }, str(props.label)),
      el(ctx, 'select', {
        value: props.value === undefined || props.value === null ? '' : props.value,
        onChange: onChange === undefined ? NOOP : onChange,
        className: cx('dil-el', 'dil-select'),
      }, [
        props.placeholder === undefined ? null : el(ctx, 'option', { key: 'placeholder', value: '' }, str(props.placeholder)),
        optionList(props.options).map((option, index) => el(ctx, 'option', { key: 'o' + index, value: option.value }, option.label)),
      ]),
    ])
  },

  input: (node, props, ctx) => {
    const inputType = props.type === 'number' ? 'number' : 'text'
    const onChange = changeOf(props.onChange, (event) => {
      if (inputType !== 'number') return event.target.value
      return event.target.value === '' ? '' : Number(event.target.value)
    })
    const controlled = props.value !== undefined || onChange !== undefined
    return el(ctx, 'label', {
      className: cx('dil-el', 'dil-field'),
    }, [
      props.label === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-field-label'),
      }, str(props.label)),
      el(ctx, 'input', {
        type: inputType,
        min: inputType === 'number' ? props.min : undefined,
        max: inputType === 'number' ? props.max : undefined,
        step: inputType === 'number' ? props.step : undefined,
        value: controlled ? (props.value === undefined || props.value === null ? '' : props.value) : undefined,
        readOnly: controlled && onChange === undefined ? true : undefined,
        placeholder: props.placeholder, disabled: props.disabled === true,
        onChange,
        className: cx('dil-el', 'dil-input'),
      }, []),
    ])
  },

  textarea: (node, props, ctx) => {
    const onChange = changeOf(props.onChange, (event) => event.target.value)
    const controlled = props.value !== undefined || onChange !== undefined
    return el(ctx, 'label', {
      className: cx('dil-el', 'dil-field'),
    }, [
      props.label === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-field-label'),
      }, str(props.label)),
      el(ctx, 'textarea', {
        value: controlled ? (props.value === undefined || props.value === null ? '' : props.value) : undefined,
        readOnly: controlled && onChange === undefined ? true : undefined,
        placeholder: props.placeholder, rows: props.rows === undefined ? 3 : props.rows,
        onChange,
        className: cx('dil-el', 'dil-textarea'),
      }, []),
    ])
  },

  stepper: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-stepper'),
  }, [
    props.label === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-stepper-label'),
    }, str(props.label)),
    el(ctx, 'button', {
      type: 'button', onClick: stepOf(props, -1),
      className: cx('dil-el', 'dil-stepper-button'),
    }, '-'),
    el(ctx, 'span', {
      className: cx('dil-el', 'dil-stepper-value'),
    }, str(props.value, '0')),
    el(ctx, 'button', {
      type: 'button', onClick: stepOf(props, 1),
      className: cx('dil-el', 'dil-stepper-button'),
    }, '+'),
  ]),

  rating: (node, props, ctx) => {
    const max = Math.max(1, Math.min(Number(props.max) || 5, 10))
    const value = Number(props.value) || 0
    const stars = []
    for (let index = 1; index <= max; index += 1) {
      stars.push(el(ctx, 'button', {
        key: 'star' + index, type: 'button', 'aria-label': index + ' / ' + max,
        onClick: typeof props.onChange === 'function' ? () => props.onChange(index) : undefined,
        className: cx('dil-el', index <= value ? 'dil-rating-on' : undefined),
      }, index <= value ? '\u2605' : '\u2606'))
    }
    const bar = el(ctx, 'div', { className: cx('dil-el', 'dil-rating') }, stars)
    if (props.label === undefined) return bar
    return el(ctx, 'div', { className: cx('dil-el', 'dil-field') }, [
      el(ctx, 'span', { className: cx('dil-el', 'dil-field-label') }, str(props.label)),
      bar,
    ])
  },

  option: (node, props, ctx) => el(ctx, 'button', {
    type: 'button',
    disabled: props.disabled === true,
    className: cx(
      'dil-el', 'dil-option',
      props.selected === true ? 'dil-option-selected' : undefined,
      props.disabled === true ? 'dil-option-disabled' : undefined,
      props.tone === undefined ? undefined : toneClass(props.tone),
    ),
    onClick: props.disabled === true || typeof props.onClick !== 'function'
      ? undefined : () => props.onClick(props.value),
  }, [
    el(ctx, 'span', {
      className: cx('dil-el', 'dil-option-head'),
    }, [
      str(props.label),
      props.meta === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-option-meta'),
      }, str(props.meta)),
    ]),
    props.description === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-option-description'),
    }, str(props.description)),
  ]),

  /* field draws nothing: its value belongs to the card answer, not the page. */
  field: () => null,

  button: (node, props, ctx) => el(ctx, 'button', {
    type: props.submit === true ? 'submit' : 'button',
    disabled: props.disabled === true,
    className: cx(
      'dil-el', 'dil-button', 'dil-button-' + buttonVariant(props.variant),
      props.block === true || props.fullWidth === true ? 'dil-button-block' : undefined,
    ),
    onClick: props.disabled === true || typeof props.onClick !== 'function'
      ? undefined : () => props.onClick(props.action),
  }, str(props.label)),

  actions: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-actions', gap(props.gap), props.align === undefined ? 'dil-justify-end' : justifyClass(props.align)),
    style: gapStyle(props.gap),
  }, kids(node, ctx)),

  form: (node, props, ctx) => el(ctx, 'form', {
    className: cx('dil-el', 'dil-form', props.gap === undefined ? 'dil-gap-3' : gap(props.gap), pad(props.padding)),
    style: styleOf(insetStyle(props.padding, 'padding'), gapStyle(props.gap)),
    onSubmit: (event) => {
      if (event !== undefined && typeof event.preventDefault === 'function') event.preventDefault()
      if (typeof props.onSubmit === 'function') props.onSubmit(readFormValues(ctx.nodes, node.id))
    },
  }, [
    kids(node, ctx),
    el(ctx, 'button', {
      type: 'submit',
      className: cx('dil-el', 'dil-button', 'dil-button-primary', 'dil-submit'),
    }, str(props.submitLabel, 'Submit')),
  ]),
})
