/**
 * DIL — document lowering.
 *
 * Blocks become a node tree plus the JavaScript statements that must run before
 * it. This is the last step of parsing: what comes out is the AST `emit` reads,
 * with every statement still source text. Nothing here executes a statement or
 * expects anything of a component.
 *
 * @module dil-core/parse/document
 */

import { scanDocument } from './blocks.js'
import { parseInline } from './inline.js'
import { parseMarkup } from './tags.js'
import { element, textNode, mathNode } from './nodes.js'

/** Markdown heading level → the catalog's size token. */
const HEADING_SIZE = { 1: '2xl', 2: 'lg', 3: 'md', 4: 'sm', 5: 'sm', 6: 'xs' }

/* ------------------------------------------------------------------ *
 * Document → node tree + hoisted statements
 * ------------------------------------------------------------------ */

/**
 * Lower the block list into a render tree plus the JavaScript statements that
 * must run before it.
 */
export function parseDocument(source, diagnostics = []) {
  const { blocks } = scanDocument(source, diagnostics)
  const statements = []
  const children = []

  for (const block of blocks) {
    switch (block.type) {
      case 'statement': {
        if (!block.complete) {
          diagnostics.push({ code: 'dropped_incomplete', construct: 'statement', text: block.raw.slice(0, 40) })
          break
        }
        statements.push(block.raw.trim())
        break
      }
      case 'heading':
        children.push(element('title', [{ name: 'size', kind: 'lit', value: HEADING_SIZE[block.level] ?? 'md', code: JSON.stringify(HEADING_SIZE[block.level] ?? 'md') }], parseInline(block.text, diagnostics)))
        break
      case 'paragraph': {
        const inline = parseInline(block.text, diagnostics)
        if (inline.length > 0) children.push(element('text', [], inline))
        break
      }
      case 'list': {
        const items = block.items.map((item) => element('item', [], parseInline(item, diagnostics)))
        children.push(element('list', [{ name: 'ordered', kind: 'lit', value: block.ordered, code: String(block.ordered) }], items))
        break
      }
      case 'quote':
        children.push(element('quote', [], parseInline(block.text, diagnostics)))
        break
      case 'divider':
        children.push(element('divider', [], []))
        break
      case 'math':
        if (block.complete) children.push(mathNode(block.tex, true))
        else diagnostics.push({ code: 'dropped_incomplete', construct: 'math' })
        break
      case 'fence': {
        const code = block.lines.join('\n')
        children.push(
          element('codeblock',
            block.language === '' ? [] : [{ name: 'language', kind: 'lit', value: block.language, code: JSON.stringify(block.language) }],
            [textNode(code)]),
        )
        break
      }
      case 'markup': {
        const { children: parsed } = parseMarkup(block.source, diagnostics)
        for (const node of parsed) children.push(node)
        break
      }
      default:
        break
    }
  }

  return { children, statements }
}
