/**
 * DIL — the emit entry.
 *
 * Turns one parsed document into a JavaScript program, a constants table, a
 * diagnostic list and a prose fallback. Every entry is a pure function of its
 * input: the same document always yields the same program.
 *
 * The four public entries are `compileDil`, `compileSummary`,
 * `fallbackMarkdown` and `compileComposite`; the supporting modules own the
 * statement rewriting, the constants table, the node walk and the diagnostics.
 *
 * @module dil-core/emit
 */

import { scanDocument } from '../parse/blocks.js'
import { parseDocument } from '../parse/document.js'
import { isComponent } from '../catalog/index.js'
import { Constants, constantsSource } from './constants.js'
import { emitNode } from './codegen.js'
import { lowerStatements } from './statements.js'
import { dedupeDiagnostics } from './diagnostics.js'
import { compileComposite } from './composite.js'

/* Re-exported so `emit` has one entry: the four public names are the contract,
 * and a consumer never reaches into `composite.js` for the fourth. The binding
 * is imported rather than re-exported from the source, because the runner build
 * flattens modules by their imports. */
export { compileComposite, constantsSource }

/**
 * A prose rendering of the document, for a client without a runtime.
 *
 * The Markdown-derived blocks are kept verbatim; component tags and statement
 * lines are the *interface*, not the prose, so they are dropped whole rather
 * than stripped down to their text residue. LaTeX is reduced to its source.
 */
export function fallbackMarkdown(source) {
  const { blocks } = scanDocument(String(source ?? ''))
  const out = []
  for (const block of blocks) {
    switch (block.type) {
      case 'heading': out.push(`${'#'.repeat(block.level)} ${block.text}`, ''); break
      case 'paragraph': out.push(block.text, ''); break
      case 'list': out.push(...block.items.map((item, index) => `${block.ordered ? `${index + 1}.` : '-'} ${item}`), ''); break
      case 'quote': out.push(`> ${block.text}`, ''); break
      case 'divider': out.push('---', ''); break
      case 'math': if (block.complete) { out.push(`\\[\n${block.tex}\n\\]`, '') }; break
      case 'fence': out.push(`\`\`\`${block.language}`, ...block.lines, '\`\`\`', ''); break
      default: break
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * Compile a DIL document.
 *
 * @param {string} source - the DIL, complete or still streaming.
 * @param {{detail?: 'full'|'compact'}} [options]
 * @returns {{ code, constants, diagnostics, fallbackMarkdown, stats }}
 */
export function compileDil(source, options = {}) {
  const diagnostics = []
  const text = String(source ?? '')
  const { children, statements } = parseDocument(text, diagnostics)
  const constants = new Constants()
  const state = { diagnostics, nodeCount: 0, expressionCount: 0, mathCount: 0 }

  const body = lowerStatements(statements, diagnostics)

  const rendered = children.map((child) => emitNode(child, constants, state))
  const bodyKey = `body:${body.length}`

  const lines = []
  lines.push('function __dilSafe(evaluate, failureValue) { try { return evaluate(); } catch { return failureValue; } }')
  lines.push('')
  lines.push('DIL.render(__dil.jsx(() => {')
  lines.push('  const __dilConstants = DIL.useConstants();')
  lines.push("  const __dilModelDataBindings = DIL.useAppData((appData) => appData.opGenui?.modelDataBindings ?? {});")
  lines.push('  void __dilModelDataBindings;')
  for (const statement of body) lines.push(`  ${statement}`)
  lines.push(`  return __dil.jsx(__dil.Fragment, null${rendered.length > 0 ? `,\n    ${rendered.join(',\n    ')}` : ''});`)
  lines.push(`}, { key: ${JSON.stringify(bodyKey)} }));`)

  const code = lines.join('\n')
  state.diagnostics.push(...diagnostics)

  return {
    code,
    constants: constants.values,
    diagnostics: dedupeDiagnostics(state.diagnostics),
    fallbackMarkdown: fallbackMarkdown(text),
    stats: {
      nodes: state.nodeCount,
      constants: Object.keys(constants.values).length,
      statements: body.length,
      expressions: state.expressionCount,
      math: state.mathCount,
      bytes: code.length,
    },
  }
}

/** Compile and report which catalog components the document used. */
export function compileSummary(source) {
  const result = compileDil(source)
  const used = new Set()
  const collect = (nodes) => {
    for (const node of nodes) {
      if (node.kind !== 'el') continue
      used.add(node.tag)
      collect(node.children)
    }
  }
  collect(parseDocument(String(source ?? '')).children)
  return {
    ...result,
    components: [...used].sort(),
    unknownComponents: [...used].filter((name) => !isComponent(name)),
  }
}
