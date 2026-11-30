/**
 * DIL — the repair chain: what to ask, and what came back.
 *
 * The model only writes. If what it wrote did not render as intended, the chain
 * takes **that one answer** and makes one more request asking it to settle the
 * wording, at most k times (spec/repair.md).
 *
 * This module is the pure half: it decides whether a block earns a request,
 * builds the request text, and keeps the per-session bookkeeping (attempts,
 * dedupe, expiry). It never calls a model and never touches a Session; the Host
 * half injects `ctx.llm` and hands the result back here.
 *
 * Keeping the policy in one pure module is what lets the tests pin k, the
 * dedupe key and the request shape without standing up an LLM.
 *
 * @module dil-plugin/repair/chain
 */
import { sha256 } from './sha256.js'
import { collectFences } from './fences.js'
import { classifyReport } from './levels.js'

/** Spec: a second failure means the model misread the catalog, not a typo. */
export const MAX_ATTEMPTS = 2

/** Spec: a request older than this is dropped rather than sent late. */
export const EXPIRY_MS = 10 * 60 * 1000

/** One backtick, spelled so this module's own fences cannot be confused by it. */
const TICK = String.fromCharCode(96)

/** The DIL fence marker, as the request text writes it. */
const MARK = TICK + TICK + TICK

/**
 * The dedupe key for one attempt: `sha256(block content + error code set)`.
 *
 * The same content failing the same way is the same problem, so it is sent
 * once. A single edited character produces a different key and is allowed
 * through, which is the intended difference between "the model gave up" and
 * "the model tried" — the attempt cap, not the key, bounds the loop.
 * @param {string} code - the fence body as the model wrote it.
 * @param {Iterable<string>} codes - the codes that justified the request.
 * @returns {string} 64 hex characters.
 */
export function dedupeKey(code, codes) {
  const list = [...(codes === undefined || codes === null ? [] : codes)].sort()
  return sha256(JSON.stringify([String(code === undefined || code === null ? '' : code), list]))
}

/** One readable sentence for a diagnostic code, for the request body. */
export function describeCode(code, fence) {
  switch (code) {
    case 'load_program_failed':
      return 'SyntaxError: 程序加载失败（语句语法错或重名声明）'
    case 'unknown_component': {
      const names = fence === undefined || fence === null || Array.isArray(fence.unknownComponents) === false
        ? [] : fence.unknownComponents
      return names.length === 0 ? 'unknown component' : 'unknown component <' + names.join('>、<') + '>'
    }
    case 'unknown_prop':
      return '属性被丢弃（unknown_prop）'
    case 'invalid_literal':
      return '属性值类型不符（invalid_literal）'
    default:
      return code
  }
}

/**
 * The request text for one reply.
 *
 * It carries the whole answer, not just the broken fence: the model needs to
 * know what the block was trying to say, and the intent is usually in the prose
 * right above the fence, outside it. It deliberately does not carry earlier
 * turns — with the whole conversation the model starts guessing at older
 * intent and rewrites things nobody asked about.
 * @param {{ reply: string, fences: Array<object>, problems: Array<{ index: number, codes: Array<string> }> }} request
 *   `fences` is indexed by block index and may carry `unknownComponents`.
 * @returns {string} the user-role message body.
 */
export function buildRepairPrompt(request) {
  const fences = request === undefined || Array.isArray(request.fences) === false ? [] : request.fences
  const problems = request === undefined || Array.isArray(request.problems) === false ? [] : request.problems
  const lines = []
  lines.push('你刚才的回答里有 DIL 块没能按原意渲染。请只修 DIL 的写法，不要改变它想表达的内容。')
  lines.push('')
  lines.push('## 你的这条回答')
  lines.push(String(request.reply === undefined || request.reply === null ? '' : request.reply).trimEnd())
  lines.push('')
  lines.push('## 渲染器报的问题')
  for (const problem of problems) {
    const fence = fences[problem.index]
    const where = '第 ' + (problem.index + 1) + ' 个 ' + MARK + 'dil 块'
    for (const code of problem.codes) lines.push('- ' + where + '：' + describeCode(code, fence))
  }
  lines.push('')
  lines.push('## 要求')
  lines.push('只输出修正后的那一个块的内容，放在一个 ' + MARK + 'dil 围栏里。')
  lines.push('不要重写散文，不要改动其它块，不要解释。')
  return lines.join('\n')
}

/**
 * Pull the one fence out of a repair response.
 *
 * The model was told to answer with nothing but a fence; models add a clause
 * anyway, so the body is taken wherever the first DIL fence is. A response with
 * no fence is a failed attempt, not an empty patch.
 * @param {string} text - the model's answer.
 * @returns {string|null} the fence body, or null when the answer carries none.
 */
export function fenceFromResponse(text) {
  const fences = collectFences(text)
  if (fences.length === 0) return null
  return fences[0].code
}

/**
 * The code a fence should render, given the records attached to it.
 *
 * "The fence layer renders the newest version" and "rollback is dropping a
 * record" are the same rule read from two directions: the source is the last
 * record's content, or the original when there is none.
 * @param {string} original - the fence body as the model wrote it.
 * @param {Array<{ code: string }>} [records] - repairs attached to this fence, oldest first.
 * @returns {string} the code to render.
 */
export function latestSource(original, records) {
  const list = Array.isArray(records) ? records : []
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const record = list[index]
    if (record === undefined || record === null) continue
    if (record.rolledBack === true) continue
    if (typeof record.code !== 'string') continue
    return record.code
  }
  return String(original === undefined || original === null ? '' : original)
}

/**
 * Attach one repair as a new rendering record on a fence.
 *
 * The reply's bytes do not change: the record is a separate value keyed by the
 * block index, so history is never rewritten and a rollback is a dropped
 * record. The returned array is a new list; the input is not mutated.
 * @param {Array<object>} [records] - the records already attached.
 * @param {{ index: number, code: string, key?: string, at?: number, attempt?: number }} record
 * @returns {Array<object>} records with the new one last.
 */
export function recordPatch(records, record) {
  const list = Array.isArray(records) ? records.slice() : []
  list.push({
    index: record.index,
    code: record.code,
    key: record.key === undefined ? null : record.key,
    attempt: Number.isInteger(record.attempt) ? record.attempt : 1,
    at: Number.isFinite(record.at) ? record.at : Date.now(),
    rolledBack: false,
  })
  return list
}

/**
 * The records attached to one fence, oldest first.
 * @param {Array<object>} [records] - every record in the session.
 * @param {number} index - the block index.
 * @returns {Array<object>}
 */
export function recordsFor(records, index) {
  const list = Array.isArray(records) ? records : []
  return list.filter((record) => record !== undefined && record !== null && record.index === index)
}

/**
 * The bookkeeping for one Session's repair chain.
 *
 * Attempts and dedupe live here rather than on a record so a record stays a
 * plain value the client can render: the client never decides whether to
 * repair, it only shows the latest version.
 * @param {{ now?: () => number, maxAttempts?: number, expiryMs?: number }} [options]
 */
export function createRepairLog(options = {}) {
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  const maxAttempts = Number.isInteger(options.maxAttempts) ? options.maxAttempts : MAX_ATTEMPTS
  const expiryMs = Number.isInteger(options.expiryMs) ? options.expiryMs : EXPIRY_MS
  const attempts = []
  const sent = new Set()

  return {
    /** Maximum repair attempts allowed per fence block. */
    maxAttempts,

    /** Whether this exact (content, codes) combination has already been sent. */
    seen(key) { return sent.has(key) },

    /** How many attempts this block has already used. */
    used(index) { return attempts.filter((attempt) => attempt.index === index).length },

    /**
     * Reserve one attempt, or refuse it.
     *
     * Refusals are the two spec limits: the same (content, codes) was already
     * sent, or this block has used all k.
     * @param {{ key: string, index: number, codes: Array<string>, level?: string, at?: number }} request
     * @returns {object|undefined} the attempt record, finished in place by `finish`.
     */
    begin(request) {
      if (sent.has(request.key)) return undefined
      const used = attempts.filter((attempt) => attempt.index === request.index).length
      if (used >= maxAttempts) return undefined
      const attempt = {
        key: request.key,
        index: request.index,
        attempt: used + 1,
        level: request.level === undefined ? null : request.level,
        codes: [...request.codes],
        startedAt: Number.isFinite(request.at) ? request.at : now(),
        finishedAt: null,
        durationMs: null,
        ok: null,
      }
      sent.add(request.key)
      attempts.push(attempt)
      return attempt
    },

    /**
     * Record the outcome of one attempt.
     *
     * This is the observation the spec calls the only evidence for tuning k and
     * the thresholds: which block, which codes, which attempt, how long, and
     * whether it worked.
     * @param {object} attempt - the value `begin` returned.
     * @param {{ ok: boolean, at?: number }} outcome
     */
    finish(attempt, outcome) {
      if (attempt === undefined || attempt === null) return undefined
      const at = outcome !== undefined && Number.isFinite(outcome.at) ? outcome.at : now()
      attempt.finishedAt = at
      attempt.durationMs = at - attempt.startedAt
      attempt.ok = outcome !== undefined && outcome.ok === true
      return attempt
    },

    /** Whether an attempt is too old to send; the queue drops it instead. */
    expired(attempt, at) {
      if (attempt === undefined || attempt === null) return true
      const when = Number.isFinite(at) ? at : now()
      return when - attempt.startedAt > expiryMs
    },

    /** Every attempt so far, oldest first, as plain values. */
    list() { return attempts.map((attempt) => ({ ...attempt })) },

    /** Forget everything — a new session, or a test starting over. */
    reset() { attempts.length = 0; sent.clear() },
  }
}

/**
 * One plan: the blocks of a reply that earn a request, and the text to send.
 *
 * Shared by the Host half and the tests so "did this trigger" is one function.
 * The plan refuses a block whose exact (content, codes) was already sent, and
 * one that has used all k attempts; `skipped` names the reason so the decision
 * is observable rather than silent.
 *
 * Two code sets leave this function and they are not interchangeable:
 * `repair` decides whether the block earns a request and holds only the hard
 * and soft codes, while `codes` is everything the block reported and is what
 * the request shows the model. A weak code therefore never starts a request and
 * still rides along on one that a hard or soft code already justified — the
 * spec's "the model only sees it when the same card is being repaired anyway".
 * The dedupe key is built from `codes`, so "the same combination" means the
 * same content reporting the same problems, weak ones included.
 * @param {{ reply: string, report: object, loadErrors?: Map<number, object>, log?: object }} input
 * @returns {{ problems: Array<object>, prompt: string|null, skipped: Array<object> }}
 */
export function planRepair(input) {
  const reply = input === undefined || input.reply === undefined || input.reply === null ? '' : input.reply
  const report = input === undefined ? undefined : input.report
  const classified = classifyReport(report, { loadErrors: input === undefined ? undefined : input.loadErrors })
  const fences = collectFences(reply)
  const blocks = report === undefined || report === null || Array.isArray(report.blocks) === false ? [] : report.blocks
  const problems = []
  const skipped = []
  for (const block of classified.repairs) {
    const fence = fences[block.index]
    const code = fence === undefined ? '' : fence.code
    const found = blocks.find((entry) => entry.index === block.index)
    const unknownComponents = found === undefined || Array.isArray(found.unknownComponents) === false
      ? [] : found.unknownComponents
    const entry = {
      index: block.index,
      level: block.level,
      codes: block.codes,
      repair: block.repair,
      key: dedupeKey(code, block.codes),
      unknownComponents,
    }
    const log = input === undefined ? undefined : input.log
    if (log !== undefined && log !== null) {
      const limit = Number.isInteger(log.maxAttempts) ? log.maxAttempts : MAX_ATTEMPTS
      if (log.seen(entry.key)) { skipped.push({ ...entry, reason: 'duplicate' }); continue }
      if (typeof log.used === 'function' && log.used(entry.index) >= limit) {
        skipped.push({ ...entry, reason: 'exhausted' })
        continue
      }
    }
    problems.push(entry)
  }
  const prompt = problems.length === 0 ? null : buildRepairPrompt({
    reply,
    fences: fences.map((fence, index) => {
      const found = blocks.find((entry) => entry.index === index)
      return {
        ...fence,
        unknownComponents: found === undefined || Array.isArray(found.unknownComponents) === false
          ? [] : found.unknownComponents,
      }
    }),
    problems: problems.map((problem) => ({ index: problem.index, codes: problem.codes })),
  })
  return { problems, prompt, skipped }
}
