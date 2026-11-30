/**
 * DIL — node measurement.
 *
 * The renderer is a pure function of the wire, so it has no DOM and cannot
 * measure real text. What it can do is be deterministic and explain itself:
 * every child type has a stated row height, the same node always produces the
 * same number, and a node whose declared height cannot hold its content says so
 * with a marker instead of being clipped in silence.
 *
 * The numbers below are the heights the node's own CSS establishes (see the
 * .dil-node block in theme.css): a --dil-size-sm line at line-height 1.5, a
 * --dil-size-md title, the 4px gap inside the body and the 16px padding around
 * it. They are estimates, not measurements — the contract is only that they are
 * stated here, in one place, rather than spread through the drawing code.
 *
 * @module dil-core/render/board/measure
 */

/** The vertical rhythm a node is built from; one place to retune it. */
export const ROW = Object.freeze({
  /** One body line: --dil-size-sm at line-height 1.5. */
  line: 22,
  /** The title row: --dil-size-md at line-height 1.35, rounded up. */
  title: 28,
  /** Between two body children (.dil-node-body gap). */
  gap: 4,
  /** Node padding, top and bottom (.dil-space-group-lg). */
  padding: 16,
  /** Average glyph advance of --dil-size-sm in the UI face, for wrapping. */
  char: 6.5,
  /** A node never draws smaller than this, so a single child still shows. */
  floor: 72,
  /**
   * The tallest a panel may become before the board stops growing and the panel
   * has to clip. The old estimate clamped list and table rows at six, which
   * clipped a twenty-row table without a word; the clamp still exists — one
   * panel cannot be allowed to stretch a whole board — but it is now stated
   * here and anything it cuts is marked on the panel instead of vanishing.
   */
  cap: 420,
})

/**
 * How many characters fit on one line inside a node of this width.
 * @param {number} width - the node's declared width in pixels.
 * @returns {number} column count, never below 8.
 */
export function columns(width) {
  const inner = Math.max(80, width - ROW.padding * 2)
  return Math.max(8, Math.floor(inner / ROW.char))
}

const WIDE_GLYPH = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\ufe10-\ufe6f\uff00-\uffef]/

/** Approximate glyph units in narrow-char equivalents (CJK/fullwidth ≈ 1.9). */
function visualLength(text) {
  const s = String(text === undefined || text === null ? '' : text)
  let total = 0
  for (let i = 0; i < s.length; i += 1) total += WIDE_GLYPH.test(s[i]) ? 1.9 : 1
  return total
}

/**
 * Lines a string occupies at this width. Counting glyph units rather than
 * measuring DOM text is deterministic and stays accurate for CJK and Latin.
 * @param {string} text
 * @param {number} width
 * @returns {number}
 */
export function wrappedLines(text, width) {
  const cols = columns(width)
  const parts = String(text === undefined || text === null ? '' : text).split('\n')
  let lines = 0
  for (const part of parts) lines += Math.max(1, Math.ceil(visualLength(part) / cols))
  return Math.max(1, lines)
}

function arrayOf(value) {
  return Array.isArray(value) ? value : []
}

function textChildren(node) {
  let out = ''
  for (const child of node.children === undefined ? [] : node.children) {
    if (child === null || child === undefined) continue
    out += child.type === '#text' ? String(child.text) : textChildren(child)
  }
  return out
}

/**
 * The height one child contributes to a node.
 *
 * The switch is the whole contract: a type that is not listed is one body line,
 * and a type that is listed has a height that follows from its own props.
 *
 * @param {object} child
 * @param {number} width - the enclosing node's width, for wrapping.
 * @returns {number} pixels.
 */
export function childHeight(child, width) {
  const type = child.type
  const props = child.props === undefined ? {} : child.props
  switch (type) {
    case '#text': {
      const s = String(child.text || '').trim()
      return s === '' ? 0 : wrappedLines(s, width) * ROW.line
    }
    case 'title':
      return ROW.title
    case 'text':
    case 'caption':
    case 'quote':
    case 'callout':
      return wrappedLines(textChildren(child), width) * ROW.line
    case 'code':
    case 'label':
    case 'link':
    case 'kbd':
    case 'bold':
    case 'italic':
    case 'item':
      return ROW.line
    case 'math':
      return props.display === true || props.inline === false ? 2 * ROW.line : ROW.line
    case 'divider':
      return 1 + ROW.gap
    case 'spacer':
      return ROW.line
    case 'list':
      return Math.max(1, Math.max(arrayOf(props.items).length, arrayOf(child.children).length)) * ROW.line
    case 'table': {
      const rows = arrayOf(props.rows).length
      const head = arrayOf(props.columns).length > 0 ? 1 : 0
      return Math.max(1, rows + head) * ROW.line
    }
    case 'kv':
      return Math.max(1, arrayOf(props.items).length) * ROW.line
    case 'stat':
      return 2 * ROW.line
    case 'progress':
      return ROW.line
    case 'badge':
    case 'pill':
      return ROW.line
    case 'avatar':
      return props.size === 'lg' ? 40 : props.size === 'sm' ? 24 : 32
    case 'image':
      return Number(props.height) > 0 ? Number(props.height) : 160
    case 'gallery': {
      const count = Math.max(1, arrayOf(props.items).length)
      const cols = Math.max(1, Number(props.columns) || 2)
      return Math.ceil(count / cols) * 88
    }
    case 'icon':
      return ROW.line
    case 'chart':
      return Number(props.height) > 0 ? Number(props.height) : 160
    case 'sparkline':
      return Math.max(16, Math.min(Number(props.height) || 28, 80))
    case 'timeline':
      return Math.max(1, Math.max(arrayOf(props.items).length, arrayOf(child.children).length)) * 2 * ROW.line
    case 'steps':
      return Math.max(1, arrayOf(props.steps).length) * ROW.line + ROW.gap
    case 'codeblock': {
      const lines = String(props.code === undefined ? textChildren(child) : props.code).split('\n').length
      return lines * 18 + 24
    }
    case 'json':
      return 5 * 18 + 24
    case 'row':
    case 'columns': {
      const kids = arrayOf(child.children).filter((c) => c !== null && c !== undefined)
      if (kids.length === 0) return ROW.line
      const colW = Math.max(80, Math.floor(width / kids.length))
      return Math.max(...kids.map((c) => childHeight(c, colW)))
    }
    case 'grid': {
      const kids = arrayOf(child.children).filter((c) => c !== null && c !== undefined)
      if (kids.length === 0) return ROW.line
      const cols = Math.max(1, Number(props.columns) || 2)
      const colW = Math.max(80, Math.floor(width / cols))
      let total = 0
      for (let i = 0; i < kids.length; i += cols) {
        const rowMax = Math.max(...kids.slice(i, i + cols).map((c) => childHeight(c, colW)))
        total += rowMax + (i > 0 ? ROW.gap : 0)
      }
      return total
    }
    case 'form':
    case 'actions':
    case 'box':
    case 'column':
    case 'card':
    case 'scroll':
    case 'tabs':
    case 'tab':
    case 'reveal':
      // A container is as tall as what it holds, plus its own rows.
      return contentHeight(child, width)
    default:
      return ROW.line
  }
}

/**
 * The height a node's content needs at this width.
 *
 * @param {object} node
 * @param {number} width - the node's declared width.
 * @returns {number} pixels, never below one body line plus the padding.
 */
export function contentHeight(node, width) {
  const props = node.props === undefined ? {} : node.props
  let total = 0
  let rows = 0
  if (props.title !== undefined) {
    const iconAllowance = props.icon !== undefined ? 24 : 0
    const titleInner = Math.max(64, width - ROW.padding * 2 - iconAllowance)
    const titleCols = Math.max(6, Math.floor(titleInner / 7.5))
    const titleLines = Math.max(1, Math.ceil(visualLength(props.title) / titleCols))
    total += titleLines === 1 ? ROW.title : titleLines * 22 + 6
    rows += 1
  }
  for (const child of node.children === undefined ? [] : node.children) {
    if (child === null || child === undefined) continue
    total += childHeight(child, width)
    rows += 1
  }
  if (rows > 1) total += ROW.gap * (rows - 1)
  return Math.max(ROW.floor, total + ROW.padding * 2)
}

/**
 * The box a node occupies on the board, and whether its own height can hold it.
 *
 * A declared height wins — the model asked for it. Without one the estimate is
 * the height, bounded by ROW.cap so one panel cannot stretch a whole board.
 * Either way the estimate is compared with the height actually granted, and the
 * difference is what the panel's overflow marker reports.
 *
 * @param {object} node - a `node` child of a board.
 * @param {number} [width] - the node's width; the board's default when absent.
 * @returns {{ height: number, needed: number, overflow: boolean }}
 */
export function nodeHeight(node, width) {
  const props = node.props === undefined ? {} : node.props
  const box = Number(width) > 0 ? Number(width) : Number(props.width) > 0 ? Number(props.width) : 220
  const needed = contentHeight(node, box)
  const declared = Number(props.height) > 0 ? Number(props.height) : 0
  /* A declared height is the model's own instruction and wins. Otherwise the
   * estimate is the height, unless it runs past the cap: the panel is then
   * pinned at the cap and the difference is reported, never hidden. */
  const height = declared > 0 ? declared : Math.min(needed, ROW.cap)
  return { height, needed, overflow: needed > height }
}
