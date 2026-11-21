import test from 'node:test'
import assert from 'node:assert/strict'

import { COMPOSITE_SOURCES, buildComposites } from '../src/composite.js'
import { compileComposite } from '../src/emit/index.js'
import { componentPropNames } from '../src/catalog/index.js'
import * as entry from '../src/index.js'

const NAMES = ['statRow', 'pricingCard', 'productCard', 'choiceCard']

/**
 * The composite body only touches two free identifiers: the jsx factory and the
 * hook api. A stub for each is enough to drive a built component to completion
 * without a host.
 */
const api = {
  __dil: {
    Fragment: Symbol('Fragment'),
    jsx: (type, props, ...children) => ({ type, props, children }),
  },
  DIL: {
    h: (type, props, ...children) => ({ type, props, children }),
  },
}

const compileOf = (name) => compileComposite(COMPOSITE_SOURCES[name], componentPropNames(name))

test('four composites compile to a function expression', () => {
  for (const name of NAMES) {
    assert.equal(typeof COMPOSITE_SOURCES[name], 'string', name + ' has source')
    const result = compileOf(name)
    assert.deepEqual(result.diagnostics, [], name + ' compiles without diagnostics')
    // Syntax only: the expression is never called here.
    assert.doesNotThrow(() => new Function('__dil', 'DIL', 'return (' + result.code + ');'), name + ' is a function expression')
    assert.match(result.code, /^function \(props\) \{/, name + ' compiles to a props function')
  }
})

test('buildComposites instantiates all four components', () => {
  const catalog = buildComposites(api)
  assert.deepEqual(Object.keys(catalog).sort(), [...NAMES].sort())
  for (const name of NAMES) assert.equal(typeof catalog[name], 'function', name + ' is a function')
})

test('missing props do not throw', () => {
  assert.doesNotThrow(() => compileComposite(COMPOSITE_SOURCES.statRow))
  const catalog = buildComposites(api)
  for (const name of NAMES) {
    assert.doesNotThrow(() => catalog[name](), name + ' renders without props')
    assert.doesNotThrow(() => catalog[name]({}), name + ' renders with empty props')
  }
})

test('statRow maps items into stat children', () => {
  const { code } = compileOf('statRow')
  assert.match(code, /DIL\.h\("stat"/)
  assert.match(code, /tiles\.map\(\(tile, index\) => DIL\.h\("stat"/)
  const tree = buildComposites(api).statRow({ items: [{ label: 'Seats', value: 8 }], columns: 2 })
  const grid = tree.children[0]
  assert.equal(grid.type, 'grid')
  const stats = grid.children[0]
  assert.equal(stats.length, 1)
  assert.equal(stats[0].type, 'stat')
  assert.equal(stats[0].props.label, 'Seats')
  assert.equal(stats[0].props.value, 8)
})

test('the index entry re-exports core and never the runtime', async () => {
  // The paths moved when the modules were split; the property under test is
  // that the index re-exports the same objects rather than copies.
  assert.equal(entry.compileDil, (await import('../src/emit/index.js')).compileDil)
  assert.equal(entry.buildComposites, buildComposites)
  assert.equal(entry.COMPONENTS, (await import('../src/catalog/index.js')).COMPONENTS)
  assert.equal(entry.createDilRuntime, undefined)

  const runtime = await import('../src/runtime.js').catch(() => null)
  const overlap = runtime === null
    ? ['createDilRuntime', 'loadProgram', 'dispatch', 'tick'].filter((name) => name in entry)
    : Object.keys(runtime).filter((name) => name in entry && name !== 'default')
  assert.deepEqual(overlap, [], 'index and runtime exports stay disjoint')
})

test('composite sources stay pure', () => {
  for (const name of NAMES) {
    assert.ok(!COMPOSITE_SOURCES[name].includes('DIL.useState'), name + ' declares no state')
    assert.ok(!COMPOSITE_SOURCES[name].includes('DIL.useReducer'), name + ' declares no reducer')
  }
})
