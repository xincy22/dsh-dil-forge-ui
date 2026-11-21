/**
 * DIL — the repair chain's own record of what it did.
 *
 * spec/repair.md 第 69 行 asks for one record per attempt: which block, which
 * diagnostic codes, the attempt number, how long it took and whether it worked.
 * Nothing reads it but a human, and it is not a fact the session should carry,
 * so it is deliberately not a Session event: `appendPluginRecord` is reserved to
 * \`packages/experimental/\` upstream, and asking for that door for an optional
 * diagnostic would widen the plugin's write surface for no product reason.
 *
 * The default sink is a bounded in-process ring. It is deliberately small and
 * bounded because a long session repairs many blocks, and an unbounded array
 * here would be a slow leak in the process that owns every open Session.
 *
 * The chain's behaviour never depends on this module: injecting a different
 * observer, or none, changes where the records go and nothing else.
 *
 * @module dil-plugin/repair/observer
 */

/** How many attempts the process keeps by default. */
export const RING_LIMIT = 200

/**
 * A bounded, ordered record of repair attempts.
 *
 * Oldest entries are dropped first, so the ring always holds the most recent
 * \`limit\` attempts: what a person debugging "why did that card not repair"
 * actually wants.
 * @param {{ limit?: number }} [options]
 */
export function createRepairObserver(options = {}) {
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : RING_LIMIT
  const entries = []

  return {
    /** The cap this ring enforces. */
    limit,

    /**
     * Append one attempt record.
     * @param {object} entry - whatever the caller wants to keep; copied, not held.
     * @returns {object} the stored copy.
     */
    record(entry) {
      const copy = entry === null || typeof entry !== 'object' ? { value: entry } : { ...entry }
      entries.push(copy)
      if (entries.length > limit) entries.splice(0, entries.length - limit)
      return copy
    },

    /** Every kept attempt, oldest first. */
    list() { return entries.map((entry) => ({ ...entry })) },

    /** The most recent \`count\` attempts, oldest first. */
    recent(count) {
      const size = Number.isInteger(count) && count > 0 ? count : entries.length
      return entries.slice(Math.max(0, entries.length - size)).map((entry) => ({ ...entry }))
    },

    /** How many attempts are kept right now. */
    get size() { return entries.length },

    /** Drop everything kept. */
    clear() { entries.length = 0 },
  }
}
