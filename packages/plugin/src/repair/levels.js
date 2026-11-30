/**
 * DIL — which failed fence is worth a repair request.
 *
 * Three levels, in order of how much the reader lost (spec/repair.md):
 *
 *   * **hard** — `loadProgram` returned `ok: false`. The program threw, so the
 *     card shows nothing at all. Always worth a request.
 *   * **soft** — the compiled program carries \`unknown_component\`. The tag has no
 *     host renderer, so the reader sees a placeholder box. Always worth a request.
 *   * **weak** — \`unknown_prop\` / \`invalid_literal\`. The property was dropped and
 *     the card still looks right. Never triggers a request on its own: misspelt
 *     property names are the commonest mistake in a 60-component catalog, and
 *     repairing each one would cost a round trip per card. It goes to the
 *     diagnostic badge instead, and the model only sees it when the same block
 *     already earned a repair for a hard or soft reason.
 *
 * The classification is a pure function of what the renderer reported, so the
 * Host, the fence layer and the tests all read one table.
 *
 * @module dil-plugin/repair/levels
 */

/** The three levels plus "nothing to do", named so a log line is greppable. */
export const LEVELS = Object.freeze({
  HARD: 'hard',
  SOFT: 'soft',
  WEAK: 'weak',
  NONE: 'none',
})

/** Codes that mean the program could not be loaded at all. Synthesised here
 * because the compiler never emits it: only the runner knows the program threw. */
export const HARD_CODES = Object.freeze(['load_program_failed'])

/** Codes that mean a component the catalog does not have. */
export const SOFT_CODES = Object.freeze(['unknown_component'])

/** Codes that mean a property was dropped while the card still renders. */
export const WEAK_CODES = Object.freeze(['unknown_prop', 'invalid_literal'])

const HARD_SET = new Set(HARD_CODES)
const SOFT_SET = new Set(SOFT_CODES)
const WEAK_SET = new Set(WEAK_CODES)

/**
 * The codes that should reach the repair request for one block.
 *
 * Weak codes ride along when the block is already being repaired: the model is
 * editing that fence anyway, and telling it "this property was dropped too"
 * costs nothing. They never make the set non-empty on their own.
 * @param {Iterable<string>} codes - every code the block produced.
 * @returns {Array<string>} sorted, de-duplicated codes that justify a request.
 */
export function repairCodes(codes) {
  const out = new Set()
  for (const code of codes === undefined || codes === null ? [] : codes) {
    if (HARD_SET.has(code) || SOFT_SET.has(code)) out.add(code)
  }
  return [...out].sort()
}

/**
 * The level one block sits at.
 * @param {Iterable<string>} codes - every code the block produced.
 * @returns {'hard'|'soft'|'weak'|'none'}
 */
export function levelOf(codes) {
  let soft = false
  let weak = false
  for (const code of codes === undefined || codes === null ? [] : codes) {
    if (HARD_SET.has(code)) return LEVELS.HARD
    if (SOFT_SET.has(code)) soft = true
    else if (WEAK_SET.has(code)) weak = true
  }
  if (soft) return LEVELS.SOFT
  return weak ? LEVELS.WEAK : LEVELS.NONE
}

/**
 * Every code a block produced, from an inspection block and an optional load
 * failure. The two sources are joined here so a caller cannot forget one.
 * @param {object} block - one entry of `inspectReply(...).blocks`.
 * @param {{ name?: string, message?: string }} [loadError] - the runner's failure.
 * @returns {Array<string>} sorted, de-duplicated codes.
 */
export function codesOfBlock(block, loadError) {
  const codes = new Set()
  const diagnostics = block === undefined || block === null || block.diagnostics === undefined ? [] : block.diagnostics
  for (const diagnostic of diagnostics) {
    if (diagnostic !== undefined && diagnostic !== null && typeof diagnostic.code === 'string') codes.add(diagnostic.code)
  }
  if (loadError !== undefined && loadError !== null) codes.add(HARD_CODES[0])
  return [...codes].sort()
}

/**
 * Classify one block.
 * @param {object} block - one entry of `inspectReply(...).blocks`.
 * @param {{ loadError?: { name?: string, message?: string } }} [options]
 *   `loadError` is the runner's `ok: false` payload for this fence, when the
 *   caller has one; without it a hard failure is invisible here.
 * @returns {{ index: number, level: string, codes: Array<string>, repair: Array<string> }}
 *   `repair` is empty for a weak or clean block, which is how "does not
 *   trigger on its own" is spelled.
 */
export function classifyBlock(block, options = {}) {
  const codes = codesOfBlock(block, options.loadError)
  return {
    index: block === undefined || block === null || block.index === undefined ? 0 : block.index,
    level: levelOf(codes),
    codes,
    repair: repairCodes(codes),
  }
}

/**
 * Classify a whole reply.
 * @param {object} report - the value of `inspectReply(...)`.
 * @param {{ loadErrors?: Map<number, { name?: string, message?: string }> }} [options]
 *   keyed by block index.
 * @returns {{ blocks: Array<object>, repairs: Array<object>, weak: Array<object> }}
 *   `repairs` holds only the blocks that justify a request; `weak` holds the
 *   ones the badge shows and the model never hears about on their own.
 */
export function classifyReport(report, options = {}) {
  const blocks = report === undefined || report === null || Array.isArray(report.blocks) === false ? [] : report.blocks
  const loadErrors = options.loadErrors instanceof Map ? options.loadErrors : new Map()
  const classified = blocks.map((block) => classifyBlock(block, { loadError: loadErrors.get(block.index) }))
  return {
    blocks: classified,
    repairs: classified.filter((block) => block.repair.length > 0),
    weak: classified.filter((block) => block.level === LEVELS.WEAK),
  }
}
