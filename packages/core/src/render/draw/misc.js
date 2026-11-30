/**
 * DIL — the misc family.
 *
 * timeline, steps, codeblock, json. Four components that carry their content in
 * `items` or in text rather than in children, so each reads its own prop shape.
 *
 * @module dil-core/render/draw/misc
 */
import { cx, gap, fillClass, badgeToneClass } from '../../theme/index.js'
import { el, step, str, safeUrl } from '../dom.js'
import { register, lookup } from '../registry.js'
import { textOf, safeJson } from '../handlers.js'

const CODE_KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'do',
  'class', 'def', 'import', 'from', 'as', 'export', 'default', 'new', 'this',
  'try', 'catch', 'finally', 'throw', 'async', 'await', 'typeof', 'instanceof',
  'in', 'of', 'switch', 'case', 'break', 'continue', 'yield', 'lambda', 'pass',
  'true', 'false', 'null', 'undefined', 'True', 'False', 'None',
  'using', 'namespace', 'template', 'typename', 'struct', 'enum', 'union',
  'static', 'inline', 'extern', 'auto', 'constexpr', 'volatile', 'sizeof',
  'operator', 'public', 'private', 'protected', 'virtual', 'override', 'final',
  'nullptr', 'fn', 'pub', 'mut', 'impl', 'trait', 'match', 'loop', 'go',
  'defer', 'chan', 'select', 'func', 'package', 'interface', 'type',
  '__global__', '__device__', '__host__', '__shared__', '__forceinline__',
])

const CODE_TYPES = new Set([
  'string', 'number', 'boolean', 'void', 'any', 'unknown', 'never', 'object',
  'int', 'float', 'double', 'half', 'nv_bfloat16', 'bfloat16', 'char', 'short',
  'long', 'unsigned', 'signed', 'size_t', 'int8_t', 'int16_t', 'int32_t',
  'int64_t', 'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t', 'dim3', 'float4',
  'half2', 'str', 'bool', 'bytes', 'list', 'dict', 'tuple',
])

const HASH_COMMENT_LANGS = new Set(['py', 'python', 'sh', 'bash', 'zsh', 'shell', 'yaml', 'yml', 'toml', 'rb', 'ruby', 'r', 'perl', 'makefile'])

/* Separate tokenizers for hash-comment languages (Python/Bash/YAML: `#` starts
 * a full line comment) vs C-family/JS/CSS (`//` & `/*` comments; line-start
 * `#include`/`#define`/`#pragma` directives only, never turning `#123456` hex
 * colors into comments). */
const CODE_TOKEN_HASH = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b([A-Za-z_$][\w$]*)\b/g
const CODE_TOKEN_SLASH = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(^#[ \t]*(?:include|define|undef|ifdef|ifndef|if|elif|else|endif|pragma|error|warning|line)\b)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b([A-Za-z_$][\w$]*)\b/gm

/** Colour the three token classes DIL owns; everything else stays plain text. */
function highlighted(source, ctx, language) {
  const hashComment = HASH_COMMENT_LANGS.has(String(language === undefined ? '' : language).toLowerCase())
  const regex = hashComment ? CODE_TOKEN_HASH : CODE_TOKEN_SLASH
  const out = []
  let cursor = 0
  let tokIndex = 0
  for (const match of source.matchAll(regex)) {
    const text = match[0]
    if (match.index > cursor) out.push(source.slice(cursor, match.index))
    if (hashComment) {
      const [, comment, , word] = match
      if (comment !== undefined) {
        out.push(el(ctx, 'span', { key: 'tok' + (tokIndex += 1), className: cx('dil-el', 'dil-code-comment') }, text))
      } else if (word !== undefined && CODE_KEYWORDS.has(word)) {
        out.push(el(ctx, 'span', { key: 'tok' + (tokIndex += 1), className: cx('dil-el', 'dil-code-keyword') }, text))
      } else if (word !== undefined && (CODE_TYPES.has(word) || /^[A-Z]/.test(word))) {
        out.push(el(ctx, 'span', { key: 'tok' + (tokIndex += 1), className: cx('dil-el', 'dil-code-type') }, text))
      } else {
        out.push(text)
      }
    } else {
      const [, slashComment, directive, , word] = match
      if (slashComment !== undefined) {
        out.push(el(ctx, 'span', { key: 'tok' + (tokIndex += 1), className: cx('dil-el', 'dil-code-comment') }, text))
      } else if (directive !== undefined) {
        out.push(el(ctx, 'span', { key: 'tok' + (tokIndex += 1), className: cx('dil-el', 'dil-code-keyword') }, text))
      } else if (word !== undefined && CODE_KEYWORDS.has(word)) {
        out.push(el(ctx, 'span', { key: 'tok' + (tokIndex += 1), className: cx('dil-el', 'dil-code-keyword') }, text))
      } else if (word !== undefined && (CODE_TYPES.has(word) || /^[A-Z]/.test(word))) {
        out.push(el(ctx, 'span', { key: 'tok' + (tokIndex += 1), className: cx('dil-el', 'dil-code-type') }, text))
      } else {
        out.push(text)
      }
    }
    cursor = match.index + text.length
  }
  if (cursor < source.length) out.push(source.slice(cursor))
  return out
}

register({
  timeline: (node, props, ctx) => {
    const numbered = props.numbered !== false
    const connector = props.connector !== false
    const stackedHead = props.timePosition !== 'inline'
    const childStages = Array.isArray(node.children)
      ? node.children.filter((c) => c !== null && c !== undefined && typeof c === 'object' && !(c.type === '#text' && String(c.text || '').trim() === ''))
      : []
    const useChildren = (props.items === undefined || !Array.isArray(props.items) || props.items.length === 0) && childStages.length > 0

    const renderStage = (index, meta, bodyNode) => {
      const timeText = meta.time !== undefined ? str(meta.time) : (meta.date !== undefined ? str(meta.date) : '')
      const titleText = meta.title !== undefined ? str(meta.title) : ''
      const badgeEl = meta.badge === undefined ? null : el(ctx, 'span', {
        className: cx('dil-el', 'dil-pill', 'dil-pill-sm', badgeToneClass(meta.badgeTone || meta.tone || 'success')),
      }, str(meta.badge))
      const headRow = titleText === '' && badgeEl === null && (stackedHead || timeText === '')
        ? null
        : el(ctx, 'span', { className: cx('dil-el', 'dil-timeline-head') }, stackedHead ? [
          titleText === '' ? null : el(ctx, 'strong', { className: cx('dil-el', 'dil-timeline-title') }, titleText),
          badgeEl,
        ] : [
          titleText === '' ? null : el(ctx, 'strong', { className: cx('dil-el', 'dil-timeline-title') }, titleText),
          timeText === '' ? null : el(ctx, 'span', { className: cx('dil-el', 'dil-timeline-time') }, timeText),
          badgeEl,
        ])
      return el(ctx, 'div', {
        key: 'tl' + index,
        className: cx('dil-el', 'dil-timeline-item'),
      }, [
        numbered
          ? el(ctx, 'span', { className: cx('dil-el', 'dil-timeline-number') }, String(index + 1))
          : el(ctx, 'span', {
            className: cx('dil-el', 'dil-timeline-dot', meta.tone !== undefined ? fillClass(meta.tone) : undefined),
          }, []),
        el(ctx, 'div', { className: cx('dil-el', 'dil-timeline-body') }, [
          stackedHead && timeText !== ''
            ? el(ctx, 'span', { className: cx('dil-el', 'dil-timeline-time') }, timeText)
            : null,
          headRow,
          bodyNode,
        ]),
      ])
    }

    const INLINE_STAGE_TYPES = new Set(['#text', 'bold', 'italic', 'code', 'link', 'kbd', 'badge', 'pill', 'icon'])
    const isInlineChild = (n) => {
      if (n === null || n === undefined) return false
      if (typeof n !== 'object') return true
      if (INLINE_STAGE_TYPES.has(n.type)) return true
      if (n.type === 'math') return !(n.props && (n.props.display === true || n.props.inline === false))
      return false
    }
    const renderStageChildren = (rawChildren, stageIndex) => {
      const list = Array.isArray(rawChildren) ? rawChildren : []
      const blocks = []
      let inlineBuf = []
      const flushInline = () => {
        if (inlineBuf.length === 0) return
        const hasVisible = inlineBuf.some((n) => !(typeof n === 'object' && n.type === '#text' && String(n.text || '').trim() === ''))
        if (hasVisible) {
          blocks.push(el(ctx, 'div', {
            key: 'tl-inline-' + stageIndex + '-' + blocks.length,
            className: cx('dil-el', 'dil-timeline-note'),
          }, inlineBuf.map((n) => lookup()(n, ctx))))
        }
        inlineBuf = []
      }
      for (const c of list) {
        if (c === null || c === undefined) continue
        if (isInlineChild(c)) {
          inlineBuf.push(c)
        } else {
          flushInline()
          blocks.push(lookup()(c, ctx))
        }
      }
      flushInline()
      return blocks
    }

    const stages = useChildren
      ? childStages.map((child, index) => {
        if (child.type === 'item') {
          const p = child.props || {}
          const content = renderStageChildren(child.children, index)
          const bodyNode = content.length === 0
            ? (p.description === undefined ? null : el(ctx, 'span', { className: cx('dil-el', 'dil-timeline-note') }, str(p.description)))
            : el(ctx, 'div', { className: cx('dil-el', 'dil-timeline-content') }, content)
          return renderStage(index, p, bodyNode)
        }
        return renderStage(index, {}, el(ctx, 'div', { className: cx('dil-el', 'dil-timeline-content') }, lookup()(child, ctx)))
      })
      : (Array.isArray(props.items) ? props.items : []).map((item, index) => {
        const entry = item === null || item === undefined ? {} : item
        const bodyNode = entry.body === undefined ? null : el(ctx, 'span', {
          className: cx('dil-el', 'dil-timeline-note'),
        }, str(entry.body))
        return renderStage(index, entry, bodyNode)
      })

    return el(ctx, 'div', {
      className: cx(
        'dil-el', 'dil-timeline',
        props.compact === true ? 'dil-timeline-compact' : undefined,
        numbered ? 'dil-timeline-numbered' : undefined,
        connector ? 'dil-timeline-connector' : undefined,
      ),
    }, stages)
  },

  steps: (node, props, ctx) => el(ctx, 'ol', {
    className: cx('dil-el', 'dil-steps'),
  }, (Array.isArray(props.steps) ? props.steps : []).map((entry, index) => {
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
    const source = props.code !== undefined ? str(props.code) : textOf(node)
    const copy = props.copy === true
      ? (typeof props.onCopy === 'function'
          ? () => props.onCopy(source)
          : () => {
            const nav = globalThis && globalThis['nav' + 'igator']
            if (nav !== undefined && nav.clipboard !== undefined && typeof nav.clipboard.writeText === 'function') {
              Promise.resolve(nav.clipboard.writeText(source)).catch(() => {})
            }
          })
      : undefined
    const hasHead = props.filename !== undefined || copy !== undefined
    return el(ctx, 'figure', {
      className: cx(
        'dil-el', 'dil-codeblock',
        props.wrap === true ? 'dil-codeblock-wrap' : undefined,
        props.highlight === true ? 'dil-codeblock-dense' : undefined,
      ),
    }, [
      hasHead ? el(ctx, 'div', { className: cx('dil-el', 'dil-codeblock-head') }, [
        props.filename === undefined ? el(ctx, 'span', undefined, '') : el(ctx, 'figcaption', {
          className: cx('dil-el', 'dil-codeblock-filename'),
        }, str(props.filename)),
        copy === undefined ? null : el(ctx, 'button', {
          type: 'button', className: cx('dil-el', 'dil-codeblock-copy'), onClick: copy,
        }, '▢ 复制'),
      ]) : null,
      el(ctx, 'pre', undefined, el(ctx, 'code', undefined,
        props.highlight === true ? highlighted(source, ctx, props.language) : source)),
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
   * positions the panel. Never paint a full-width tone fill onto <details>. */
  popover: (node, props, ctx) => {
    const iconMode = props.variant === 'icon'
    const alignEnd = props.align === 'end'
    return el(ctx, 'details', {
      className: cx('dil-el', 'dil-popover', alignEnd ? 'dil-popover-end' : undefined),
    }, [
      el(ctx, 'summary', {
        className: cx(
          'dil-el', 'dil-popover-trigger',
          iconMode ? 'dil-popover-icon' : undefined,
          !iconMode && props.tone !== undefined ? badgeToneClass(props.tone) : undefined,
        ),
        'aria-label': iconMode ? str(props.title || props.label, '说明') : undefined,
      }, iconMode ? str(props.label, 'i') : str(props.label, '说明')),
      el(ctx, 'div', { className: cx('dil-el', 'dil-popover-panel') }, [
        props.title === undefined ? null : el(ctx, 'strong', {
          className: cx('dil-el', 'dil-popover-title'),
        }, str(props.title)),
        props.body === undefined ? null : el(ctx, 'span', {
          className: cx('dil-el', 'dil-popover-body'),
        }, str(props.body)),
        safeUrl(props.href) === undefined ? null : el(ctx, 'a', {
          className: cx('dil-el', 'dil-popover-link'),
          href: safeUrl(props.href), target: '_blank', rel: 'noopener noreferrer',
        }, '来源'),
      ]),
    ])
  },

})
