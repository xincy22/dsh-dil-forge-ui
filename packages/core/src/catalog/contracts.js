/**
 * DIL — component and property descriptors.
 *
 * The vocabulary the component table is written in, and the predicates that
 * read one descriptor. No table lives here: descriptors are pure data, so this
 * module depends on nothing but the token names.
 *
 * @module dil-core/catalog/contracts
 */

import { SPACE, FINE_SPACE, FINE_SIZE, RADIUS, SIZE, WEIGHT, TONE, JUSTIFY, ALIGN, BACKGROUND } from './tokens.js'

export const num = (description, extra) => ({ t: 'num', description, ...extra })
export const bool = (description) => ({ t: 'bool', description })
export const str = (description) => ({ t: 'str', description })
export const any = (description) => ({ t: 'any', description })
export const fn = (description) => ({ t: 'fn', description })
export const space = (description) => ({ t: 'token', scale: 'space', valueType: 'number', description })
export const inset = (description) => ({ t: 'inset', description })
export const typeSize = (description) => ({ t: 'enum', values: [...Object.keys(SIZE), ...Object.keys(FINE_SIZE)], description })
export const radius = (description) => ({ t: 'token', scale: 'radius', valueType: 'string', description })
export const size = (description) => ({ t: 'token', scale: 'size', valueType: 'string', description })
export const weight = (description) => ({ t: 'token', scale: 'weight', valueType: 'string', description })
export const tone = (description) => ({ t: 'enum', values: TONE, description })
export const oneOf = (values, description) => ({ t: 'enum', values, description })
export const listOf = (item, description) => ({ t: 'array', item, description })

/** Property fragments shared by more than one component. */
export const P = {
  padding: inset('Inner spacing: a step, a px token, or {top,right,bottom,left,x,y}.'),
  gap: inset('Space between children: a step, a px token, or {x,y}/{top,right,bottom,left}.'),
  border: bool('Draw a hairline border.'),
  radius: radius('Corner rounding token.'),
  background: oneOf(BACKGROUND, 'Surface token.'),
  tone: tone('Semantic colour role.'),
  align: oneOf(ALIGN, 'Cross-axis alignment.'),
  justify: oneOf(JUSTIFY, 'Main-axis distribution.'),
  wrap: bool('Wrap onto multiple lines.'),
  grow: bool('Take the remaining main-axis space.'),
  width: oneOf(['auto', 'full', 'half', 'third', 'twothirds'], 'Relative width.'),
  css: str('Raw CSS escape hatch. Prefer tokens.'),
  label: str('Visible label.'),
  name: str('Field name. Named controls are collected into the answer this card sends back.'),
  disabled: bool('Render inactive and ignore interaction.'),
  onChange: fn('Handler called with the next value.'),
}

/** The token table behind a `token` descriptor. */
export function scaleTable(scale) {
  switch (scale) {
    case 'space': return SPACE
    case 'radius': return RADIUS
    case 'size': return SIZE
    case 'weight': return WEIGHT
    default: return {}
  }
}

/** The token names a `token` descriptor accepts, as written in DIL. */
export function scaleNames(scale) {
  return Object.keys(scaleTable(scale))
}

const NUMERIC_STRING = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/

function parseFiniteNum(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed !== '' && NUMERIC_STRING.test(trimmed)) {
      const parsed = Number(trimmed)
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return null
}

function coerceStep(value) {
  if (typeof value === 'number' && Object.prototype.hasOwnProperty.call(SPACE, value)) return value
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (Object.prototype.hasOwnProperty.call(FINE_SPACE, trimmed)) return trimmed
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed)
      if (Object.prototype.hasOwnProperty.call(SPACE, parsed)) return parsed
    }
  }
  return undefined
}

/** Coerce and validate an inset token or side map. */
function coerceInset(value) {
  const single = coerceStep(value)
  if (single !== undefined) return { ok: true, value: single }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return { ok: false, value }
  const names = Object.keys(value)
  if (names.length === 0) return { ok: false, value }
  const out = {}
  for (const name of names) {
    if (!['top', 'right', 'bottom', 'left', 'x', 'y'].includes(name)) return { ok: false, value }
    const step = coerceStep(value[name])
    if (step === undefined) return { ok: false, value }
    out[name] = step
  }
  return { ok: true, value: out }
}

/** Validate and normalize a literal prop value (coercing standard SVG/HTML numeric strings like "170" -> 170). */
export function coerceLiteral(spec, value) {
  switch (spec.t) {
    case 'bool': return { ok: typeof value === 'boolean', value }
    case 'num': {
      const numVal = parseFiniteNum(value)
      return numVal === null ? { ok: false, value } : { ok: true, value: numVal }
    }
    case 'str': return { ok: typeof value === 'string', value }
    case 'any': return { ok: true, value }
    case 'fn': return { ok: true, value }
    case 'token': {
      const table = scaleTable(spec.scale)
      if (spec.valueType === 'number') {
        const numVal = parseFiniteNum(value)
        if (numVal !== null && Object.prototype.hasOwnProperty.call(table, numVal)) {
          return { ok: true, value: numVal }
        }
        return { ok: false, value }
      }
      return { ok: typeof value === spec.valueType && Object.prototype.hasOwnProperty.call(table, value), value }
    }
    case 'inset': return coerceInset(value)
    case 'enum': return { ok: spec.values.includes(value), value }
    case 'array': return { ok: Array.isArray(value), value }
    default: return { ok: true, value }
  }
}

/** Whether a literal value satisfies one property descriptor. */
export function literalFits(spec, value) {
  return coerceLiteral(spec, value).ok
}

/** A human-readable description of what one descriptor expects. */
export function describeExpected(spec) {
  switch (spec.t) {
    case 'bool': return 'a boolean'
    case 'num': return 'a number'
    case 'str': return 'a string'
    case 'any': return 'any value'
    case 'fn': return 'a handler'
    case 'token': return `one of: ${scaleNames(spec.scale).join(', ')}`
    case 'inset': return 'a space step, a px token, or {top,right,bottom,left,x,y}'
    case 'enum': return `one of: ${spec.values.join(', ')}`
    case 'array': return 'an array'
    default: return 'a value'
  }
}

/** A short description of a literal's actual type, for a diagnostic. */
export function describeLiteral(value) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}
