/**
 * DIL — the constants table.
 *
 * Every static text run moves out of the program and into a table keyed by a
 * small integer. As a response streams, growing text then changes the data
 * rather than the program, so a host re-renders instead of re-evaluating.
 *
 * @module dil-core/emit/constants
 */

/* ------------------------------------------------------------------ *
 * Code generation
 * ------------------------------------------------------------------ */

export class Constants {
  constructor(inline = false) {
    this.inline = inline
    this.values = {}
    this.next = 0
    this.index = new Map()
  }

  add(text) {
    const existing = this.index.get(text)
    if (existing !== undefined) return existing
    const key = String(this.next)
    this.next += 1
    this.values[key] = text
    this.index.set(text, key)
    return key
  }

  ref(text) {
    const key = this.add(text)
    return this.inline ? JSON.stringify(text) : `__dilConstants[${JSON.stringify(key)}]`
  }
}

/** Render the constants bag as a plain object literal. */
export function constantsSource(constants) {
  const entries = Object.entries(constants.values).map(([key, value]) => `${JSON.stringify(key)}: ${JSON.stringify(value)}`)
  return `{ ${entries.join(', ')} }`
}
