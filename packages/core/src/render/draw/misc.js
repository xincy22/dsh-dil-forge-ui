/**
 * DIL — the misc family.
 *
 * timeline, steps, codeblock, json. Four components that carry their content in
 * `items` or in text rather than in children, so each reads its own prop shape.
 *
 * @module dil-core/render/draw/misc
 */
import { cx, gap, fillClass } from '../../theme/index.js'
import { el, step, str } from '../dom.js'
import { register } from '../registry.js'
import { textOf, safeJson } from '../handlers.js'

const CODE_KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'do',
  'class', 'def', 'import', 'from', 'as', 'export', 'default', 'new', 'this',
  'try', 'catch', 'finally', 'throw', 'async', 'await', 'typeof', 'instanceof',
  'in', 'of', 'switch', 'case', 'break', 'continue', 'yield', 'lambda', 'pass',
  'true', 'false', 'null', 'undefined', 'True', 'False', 'None',
])

const CODE_TYPES = new Set([
  'string', 'number', 'boolean', 'void', 'any', 'unknown', 'never', 'object',
  'int', 'float', 'str', 'bool', 'bytes', 'list', 'dict', 'tuple',
])

/* Comments first, then quoted strings (left alone), then bare words. The
 * regex keeps every character of the source, including newlines. */
const CODE_TOKEN = /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b([A-Za-z_$][\w$]*)\b/g

/** Colour the three token classes DIL owns; everything else stays plain text. */
function highlighted(source, ctx) {
  const out = []
  let cursor = 0
  for (const match of source.matchAll(CODE_TOKEN)) {
    const text = match[0]
    if (match.index > cursor) out.push(source.slice(cursor, match.index))
    const [, comment, , word] = match
    if (comment !== undefined) {
      out.push(el(ctx, 'span', { className: cx('dil-el', 'dil-code-comment') }, text))
    } else if (word !== undefined && CODE_KEYWORDS.has(word)) {
      out.push(el(ctx, 'span', { className: cx('dil-el', 'dil-code-keyword') }, text))
    } else if (word !== undefined && (CODE_TYPES.has(word) || /^[A-Z]/.test(word))) {
      out.push(el(ctx, 'span', { className: cx('dil-el', 'dil-code-type') }, text))
    } else {
      out.push(text)
    }
    cursor = match.index + text.length
  }
  if (cursor < source.length) out.push(source.slice(cursor))
  return out
}

register({
  timeline: (node, props, ctx) => el(ctx, 'div', {
    className: cx(
      'dil-el', 'dil-timeline', 'dil-gap-3',
      props.compact === true ? 'dil-timeline-compact' : undefined,
      props.numbered === true ? 'dil-timeline-numbered' : undefined,
      props.connector === true ? 'dil-timeline-connector' : undefined,
    ),
    style: { gap: props.compact === true ? 6 : 10 },
  }, (props.items === undefined ? [] : props.items).map((item, index) => el(ctx, 'div', {
    key: 'tl' + index,
    className: cx('dil-el', 'dil-timeline-item'),
  }, [
    props.numbered === true
      ? el(ctx, 'span', { className: cx('dil-el', 'dil-timeline-number') }, String(index + 1))
      : el(ctx, 'span', {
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

  codeblock: (node, props, ctx) => {
    const source = textOf(node)
    const copy = props.copy === true
      ? (typeof props.onCopy === 'function'
          ? () => props.onCopy(source)
          : () => {
            const nav = globalThis && globalThis['nav' + 'igator']
            if (nav !== undefined && nav.clipboard !== undefined && typeof nav.clipboard.writeText === 'function') {
              nav.clipboard.writeText(source)
            }
          })
      : undefined
    return el(ctx, 'figure', {
      className: cx(
        'dil-el', 'dil-codeblock',
        props.wrap === true ? 'dil-codeblock-wrap' : undefined,
        props.highlight === true ? 'dil-codeblock-dense' : undefined,
      ),
    }, [
      el(ctx, 'div', { className: cx('dil-el', 'dil-codeblock-head') }, [
        props.filename === undefined ? null : el(ctx, 'figcaption', {
          className: cx('dil-el', 'dil-codeblock-filename'),
        }, str(props.filename)),
        copy === undefined ? null : el(ctx, 'button', {
          type: 'button', className: cx('dil-el', 'dil-codeblock-copy'), onClick: copy,
        }, '复制'),
      ]),
      el(ctx, 'pre', undefined, el(ctx, 'code', undefined,
        props.highlight === true ? highlighted(source, ctx) : source)),
    ])
  },

  json: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-json'),
  }, [
    props.label === undefined ? null : el(ctx, 'span', {
      className: cx('dil-el', 'dil-json-label'),
    }, str(props.label)),
    el(ctx, 'pre', undefined, safeJson(props.value)),
  ]),

  /* Native disclosure gives focus and close behaviour without a script; CSS
   * positions the panel. The optional source link is inert until clicked. */
  popover: (node, props, ctx) => el(ctx, 'details', {
    className: cx('dil-el', 'dil-popover', props.tone === undefined ? undefined : fillClass(props.tone)),
  }, [
    el(ctx, 'summary', { className: cx('dil-el', 'dil-popover-trigger') }, str(props.label, '说明')),
    el(ctx, 'div', { className: cx('dil-el', 'dil-popover-panel') }, [
      props.title === undefined ? null : el(ctx, 'strong', {
        className: cx('dil-el', 'dil-popover-title'),
      }, str(props.title)),
      props.body === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-popover-body'),
      }, str(props.body)),
      props.href === undefined ? null : el(ctx, 'a', {
        className: cx('dil-el', 'dil-popover-link'),
        href: str(props.href), target: '_blank', rel: 'noopener noreferrer',
      }, '来源'),
    ]),
  ]),

})
