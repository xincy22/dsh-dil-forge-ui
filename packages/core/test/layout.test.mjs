import test from 'node:test'
import assert from 'node:assert/strict'

import { layoutBoard, layoutTimeline, layoutSequence, routeEdge } from '../src/layout.js'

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

test('direction down branching DAG keeps all nodes non-negative, centered, and compact vertically', () => {
  const nodes = [
    box('pascal', 220, 100),
    box('volta', 220, 110),
    box('turing', 220, 120),
    box('ampere', 220, 100),
  ]
  const edges = [
    { from: 'pascal', to: 'volta' },
    { from: 'pascal', to: 'turing' },
    { from: 'volta', to: 'ampere' },
    { from: 'turing', to: 'ampere' },
  ]
  const { width, positions } = layoutBoard(nodes, edges, { direction: 'down', gap: 24, rankGap: 80 })
  const pascal = positions.get('pascal')
  const volta = positions.get('volta')
  const turing = positions.get('turing')
  const ampere = positions.get('ampere')

  for (const [id, pos] of positions) {
    assert.ok(pos.x >= 0, id + ' must not clip past left edge (x=' + pos.x + ')')
    assert.ok(pos.y >= 0, id + ' must not clip past top edge (y=' + pos.y + ')')
  }
  assert.equal(volta.x, 0, 'left branch starts at x=0')
  assert.equal(turing.x, 244, 'right branch follows left width + gap')
  assert.equal(width, 464, 'board width spans widest branch row')
  assert.equal(pascal.x + pascal.width / 2, width / 2, 'single parent centers above 2-node branch')
  assert.equal(ampere.x + ampere.width / 2, width / 2, 'merge node centers below 2-node branch')
  assert.equal(ampere.y - Math.max(volta.y + volta.height, turing.y + turing.height), 80, 'rank spacing uses max branch height, not summed height')
})

test('vertical routeEdge uses vertical control handles with no horizontal S-kink', () => {
  const top = { x: 122, y: 0, width: 220, height: 100 }
  const bottom = { x: 122, y: 180, width: 220, height: 100 }
  const routed = routeEdge(top, bottom, { curve: 'bezier', direction: 'down' })
  assert.equal(routed.from.x, 232)
  assert.equal(routed.from.y, 100)
  assert.equal(routed.to.x, 232)
  assert.equal(routed.to.y, 180)
  assert.match(routed.path, /^M 232 100 C 232 [\d.]+, 232 [\d.]+, 232 180$/, 'straight vertical bezier stays on x=232')

  const farLeft = { x: 0, y: 180, width: 100, height: 80 }
  const wideParent = { x: 400, y: 0, width: 100, height: 80 }
  const fan = routeEdge(wideParent, farLeft, { curve: 'bezier', direction: 'down' })
  assert.equal(fan.from.y, 80, 'wide vertical fan-out still leaves bottom port')
  assert.equal(fan.to.y, 180, 'wide vertical fan-out still enters top port')

  const ortho = routeEdge(wideParent, farLeft, { curve: 'orthogonal', direction: 'down' })
  assert.equal(ortho.path, 'M 450 80 L 450 130 L 50 130 L 50 180', 'vertical orthogonal steps via midY')
  assert.ok(ortho.mid && typeof ortho.mid.x === 'number' && typeof ortho.mid.y === 'number', 'routeEdge returns label mid anchor')
})

test('layered swimlanes place nodes inside horizontal and vertical lane bands cleanly', () => {
  const lanes = [
    { id: 'host', title: 'CPU / Host' },
    { id: 'gpu', title: 'GPU / Compute', tone: 'brand' },
  ]
  const nodes = [
    { ...box('prep', 160, 70), lane: 'host' },
    { ...box('prefill', 160, 70), lane: 'gpu' },
    { ...box('post', 160, 70), lane: 'host' },
  ]
  const edges = [{ from: 'prep', to: 'prefill' }, { from: 'prefill', to: 'post' }]

  const horiz = layoutBoard(nodes, edges, { direction: 'right', lanes })
  assert.equal(horiz.lanes.length, 2)
  assert.ok(horiz.lanes[0].y + horiz.lanes[0].height < horiz.lanes[1].y, 'horizontal lanes stack top to bottom')
  const hPrep = horiz.positions.get('prep')
  const hPrefill = horiz.positions.get('prefill')
  const hPost = horiz.positions.get('post')
  assert.ok(hPrep.x >= horiz.lanes[0].headerSize, 'nodes sit past left lane header')
  assert.ok(hPrep.x < hPrefill.x && hPrefill.x < hPost.x, 'steps progress left to right across lanes')
  assert.ok(hPrefill.y >= horiz.lanes[1].y && hPrefill.y + hPrefill.height <= horiz.lanes[1].y + horiz.lanes[1].height)

  const vert = layoutBoard(nodes, edges, { direction: 'down', lanes })
  assert.ok(vert.lanes[0].x + vert.lanes[0].width < vert.lanes[1].x, 'vertical BPMN lanes sit left to right')
  const vPrep = vert.positions.get('prep')
  const vPrefill = vert.positions.get('prefill')
  assert.ok(vPrep.y >= vert.lanes[0].headerSize, 'nodes sit below top lane header')
  assert.ok(vPrep.y < vPrefill.y, 'steps flow top to bottom across vertical columns')
  assert.ok(vPrefill.x >= vert.lanes[1].x && vPrefill.x + vPrefill.width <= vert.lanes[1].x + vert.lanes[1].width)
})

test('timeline layout maps [start, end] bars proportionally and stacks overlapping bars into sub-rows', () => {
  const lanes = [{ id: 'compute', title: 'Compute' }, { id: 'comm', title: 'NCCL' }]
  const nodes = [
    { id: 'a', lane: 'compute', start: 0, end: 2 },
    { id: 'b', lane: 'compute', start: 1, end: 3 },
    { id: 'c', lane: 'comm', start: 2, end: 4 },
  ]
  const laid = layoutTimeline(nodes, [], {
    lanes,
    ticks: ['t0', 't1', 't2', 't3', 't4'],
    regions: [{ start: 1, end: 3, label: 'Overlap', tone: 'warn' }],
  })
  assert.equal(laid.mode, 'timeline')
  assert.equal(laid.ticks.length, 5)
  assert.equal(laid.regions.length, 1)
  const a = laid.positions.get('a')
  const b = laid.positions.get('b')
  const c = laid.positions.get('c')
  assert.ok(a.x < b.x && b.x < c.x, 'bars follow chronological start coordinates')
  assert.ok(b.y >= a.y + a.height, 'overlapping intervals in the same track auto-stack without colliding')
})

test('sequence layout builds lifelines, chronological arrows, self-call loops, and activations', () => {
  const lanes = [
    { id: 'client', title: 'Client' },
    { id: 'gw', title: 'Gateway', tone: 'brand' },
    { id: 'gpu', title: 'GPU Worker', tone: 'success' },
  ]
  const edges = [
    { from: 'client', to: 'gw', label: '1. POST' },
    { from: 'gw', to: 'gw', label: '2. Auth check' },
    { from: 'gw', to: 'gpu', label: '3. Forward' },
    { from: 'gpu', to: 'gw', dash: 'dashed', label: '4. Stream' },
  ]
  const laid = layoutSequence([], edges, { lanes })
  assert.equal(laid.mode, 'sequence')
  assert.equal(laid.actors.length, 3)
  assert.equal(laid.lifelines.length, 3)
  assert.equal(laid.messages.length, 4)
  assert.equal(laid.messages[1].selfCall, true)
  assert.ok(laid.messages[0].y < laid.messages[1].y && laid.messages[1].y < laid.messages[2].y && laid.messages[2].y < laid.messages[3].y)
  assert.ok(laid.activations.length >= 2, 'receiving participants get activation bars')
})
