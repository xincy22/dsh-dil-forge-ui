/**
 * DIL — code generation.
 *
 * One AST node becomes one `__dil.jsx(…)` call. The output is plain JavaScript
 * source text: no DIL syntax survives, so any JavaScript runtime can evaluate it
 * without a parser for the language the model wrote.
 *
 * A property the catalog rejects is dropped here, with a diagnostic, and never
 * reaches the program.
 *
 * @module dil-core/emit/codegen
 */

import { COMPONENTS, validateProps } from '../catalog/index.js'

/** Emit the `__dil.jsx(...)` call for one node. */
export function emitNode(node, constants, state) {
  if (node.kind === 'text') return constants.ref(node.text)
  if (node.kind === 'expr') {
    state.expressionCount += 1
    return `__dilSafe(() => (${node.code}), null)`
  }
  if (node.kind === 'math') {
    state.mathCount += 1
    const tex = node.display ? constants.ref(node.tex) : JSON.stringify(node.tex)
    const props = node.display ? `value: ${tex}` : `value: ${tex}, inline: true`
    return `__dil.jsx("math", { ${props} })`
  }

  state.nodeCount += 1
  const component = node.tag
  const known = COMPONENTS[component] !== undefined
  // A lowercase tag the catalog does not know is a model mistake: no host can
  // draw it. A PascalCase tag is a host component (native DIL's AsyncImage /
  // Entity / Cite are exactly that), so it renders and stays unremarked.
  if (!known && !/^[A-Z]/.test(component)) state.diagnostics.push({ code: 'unknown_component', component })
  const literalProps = {}
  for (const prop of node.props) {
    if (prop.kind === 'lit') literalProps[prop.name] = prop.value
  }

  const { props: accepted, diagnostics } = validateProps(component, literalProps)
  for (const diagnostic of diagnostics) state.diagnostics.push(diagnostic)

  const propsSource = []
  for (const [name, value] of Object.entries(accepted)) {
    if (value === undefined) continue
    propsSource.push(`${name}: ${JSON.stringify(value)}`)
  }
  let hasExpression = false
  for (const prop of node.props) {
    if (prop.kind === 'lit') continue
    if (prop.kind === 'spread') {
      hasExpression = true
      propsSource.push(`...__dilSafe(() => (${prop.code}), {})`)
      continue
    }
    if (known && COMPONENTS[component].props[prop.name] === undefined) {
      state.diagnostics.push({ code: 'unknown_prop', component, prop: prop.name })
      continue
    }
    hasExpression = true
    propsSource.push(`${prop.name}: (${prop.code})`)
  }

  const children = node.children.map((child) => emitNode(child, constants, state))
  const call = `__dil.jsx(${JSON.stringify(component)}, ${propsSource.length > 0 ? `{ ${propsSource.join(', ')} }` : 'null'}${children.length > 0 ? `, ${children.join(', ')}` : ''})`
  return hasExpression ? `__dilSafe(() => ${call}, null)` : call
}
