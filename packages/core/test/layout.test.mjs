import test from 'node:test'
import assert from 'node:assert/strict'

import { layoutBoard, routeEdge } from '../src/layout.js'

const box = (id, width = 200, height = 90) => ({ id, width, height })

test('a chain is ranked left to right in flow order', () => {
  const nodes = [box('a'), box('b'), box('c')]
  const edges = [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }]
  const { positions } = layoutBoard(nodes, edges)
  const a = positions.get('a')
  const b = positions.get('b')
  const c = positions.get('c')
  assert.ok(a.x < b.x && b.x < c.x, 'flow order is left to right')
  assert.equal(a.y, b.y, 'a straight chain shares one row')
})

test('a fan-out keeps declaration order on the cross axis', () => {
  const nodes = [box('root'), box('one'), box('two'), box('three')]
  const edges = [
    { from: 'root', to: 'one' }, { from: 'root', to: 'two' }, { from: 'root', to: 'three' },
  ]
  const { positions } = layoutBoard(nodes, edges)
  const ys = ['one', 'two', 'three'].map((id) => positions.get(id).y)
  assert.deepEqual(ys, [...ys].sort((l, r) => l - r), 'children follow the order written')
  assert.equal(new Set(['one', 'two', 'three'].map((id) => positions.get(id).x)).size, 1, 'one rank, one column')
})

test('direction down swaps the axes', () => {
  const nodes = [box('a'), box('b')]
  const edges = [{ from: 'a', to: 'b' }]
  const { positions } = layoutBoard(nodes, edges, { direction: 'down' })
  const a = positions.get('a')
  const b = positions.get('b')
  assert.ok(a.y < b.y, 'flows top to bottom')
})

test('a cycle is drawn, not hung', () => {
  const nodes = [box('a'), box('b')]
  const edges = [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }]
  const { positions, width } = layoutBoard(nodes, edges)
  assert.equal(positions.size, 2, 'both panels are placed')
  assert.ok(width > 0)
})

test('a pinned panel keeps its coordinates', () => {
  const nodes = [box('a'), { id: 'pinned', width: 100, height: 50, x: 400, y: 20 }]
  const { positions } = layoutBoard(nodes, [{ from: 'a', to: 'pinned' }])
  assert.deepEqual(positions.get('pinned'), { x: 400, y: 20, width: 100, height: 50 })
})

test('an edge leaves the side facing its target', () => {
  const from = { x: 0, y: 0, width: 100, height: 50 }
  const right = routeEdge(from, { x: 300, y: 0, width: 100, height: 50 })
  assert.equal(right.from.x, 100, 'leaves from the right edge')
  const down = routeEdge(from, { x: 0, y: 300, width: 100, height: 50 })
  assert.equal(down.from.y, 50, 'leaves from the bottom edge')
})

test('the three routings are distinct and never empty', () => {
  const from = { x: 0, y: 0, width: 100, height: 50 }
  const to = { x: 300, y: 200, width: 100, height: 50 }
  const paths = ['bezier', 'orthogonal', 'straight'].map((curve) => routeEdge(from, to, { curve }).path)
  assert.equal(new Set(paths).size, 3, 'each routing draws differently')
  for (const path of paths) assert.match(path, /^M -?\d+(\.\d+)? -?\d+(\.\d+)?/)
})
