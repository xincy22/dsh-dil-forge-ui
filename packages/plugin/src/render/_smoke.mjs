
import assert from 'node:assert/strict'
import { renderBatch } from './index.js'

const H = (type, props, ...children) => ({ type, props: props ?? {}, children })
const table = { values: [], add(s) { let i = this.values.indexOf(String(s)); if (i === -1) { this.values.push(String(s)); i = this.values.length - 1 } return i } }
const S = (s) => table.add(s)
const str = (s) => [3, S(s)]
const num = (n) => [1, n]
const ops = [
  [0, 1, S('board')], [3, 1, 0, 0],
  [0, 2, S('node')], [3, 2, 1, 0], [1, 2, S('id'), str('a')],
  [0, 3, S('node')], [3, 3, 1, 1], [1, 3, S('id'), str('b')],
  [0, 4, S('edge')], [3, 4, 1, 2], [1, 4, S('from'), str('a')], [1, 4, S('to'), str('ghost')],
  [1, 2, S('height'), num(60)],
  [0, 5, S('title')], [3, 5, 2, 0], [2, 5, S('Hello')],
  [0, 6, S('text')], [3, 6, 2, 1], [2, 6, S('a fairly long body copy that will certainly wrap several times inside a narrow node box')],
]
import { lookup } from './registry.js'
console.log('lookup is fn:', typeof lookup())
const r = renderBatch({ ops, strings: table.values }, { h: H })
const flat = []
const walk = (n) => { if (Array.isArray(n)) return n.forEach(walk); if (!n || typeof n !== 'object') return; flat.push(n); walk(n.children) }
walk(r.element)
const classes = flat.flatMap((e) => String(e.props.className ?? '').split(/\s+/)).filter(Boolean)
console.log('diagnostics:', JSON.stringify(r.diagnostics))
console.log('has overflow marker:', classes.includes('dil-node-overflow'))
console.log('has board:', classes.includes('dil-board'))
console.log('node count:', flat.filter(e=>String(e.props.className??'').includes('dil-node')).length)
