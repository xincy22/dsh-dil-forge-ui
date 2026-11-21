/**
 * DIL — handler adapters.
 *
 * A handler arrives already bound to the runtime dispatcher: `onChange` expects
 * a value, a DOM event carries one somewhere inside it, and a stepper wants the
 * next number instead. The adapters below are the whole of that translation,
 * plus the pure value helpers the drawing code shares. Nothing here draws.
 *
 * @module dil-plugin/render/handlers
 */
import { str } from './dom.js'


/* ---- handler adapters: onChange arrives bound to the runtime dispatcher ---- */

export function changeOf(handler, read) {
  if (typeof handler !== 'function') return undefined
  return (event) => handler(read(event))
}

export function toggleOf(handler, current) {
  if (typeof handler !== 'function') return undefined
  return (event) => {
    const next = (event === undefined || event.target === undefined) ? !current : event.target.checked === true
    handler(next)
  }
}

export function stepOf(props, direction) {
  if (typeof props.onChange !== 'function') return undefined
  return () => {
    const size = Number(props.step) || 1
    const min = props.min === undefined ? -Infinity : Number(props.min)
    const max = props.max === undefined ? Infinity : Number(props.max)
    props.onChange(Math.max(min, Math.min(max, (Number(props.value) || 0) + direction * size)))
  }
}

export function formatNumber(value, format) {
  const number = Number(value)
  if (!Number.isFinite(number)) return str(value)
  if (format === 'currency') return number.toFixed(2)
  if (format === 'percent') return number.toFixed(0) + '%'
  return String(Math.round(number * 100) / 100)
}

export function readFormValues(nodes, formId) {
  const values = {}
  const visit = (node) => {
    const props = node.props === undefined ? {} : node.props
    if (props.name !== undefined && props.value !== undefined) values[props.name] = props.value
    for (const child of node.children === undefined ? [] : node.children) visit(child)
  }
  const form = nodes.get(formId)
  if (form !== undefined) visit(form)
  return values
}

export function textOf(node) {
  return node.children.map((child) => (child.type === '#text' ? str(child.text) : textOf(child))).join('')
}

export function safeJson(value) {
  try { return JSON.stringify(value === undefined ? null : value, null, 2) } catch { return str(value) }
}
