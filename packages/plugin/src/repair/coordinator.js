/**
 * DIL — the repair chain's driver: one session's attempts, its records, and the
 * queue of work that had to wait.
 *
 * The coordinator is where the spec's runtime rules live, in one place and away
 * from the model plumbing:
 *
 *   * a block is repaired at most k times, counted per block;
 *   * an identical (content, codes) pair is sent once;
 *   * a request that could not be sent yet — the reader is typing, the turn is
 *     still settling — waits, and is dropped once it is ten minutes old instead
 *     of arriving against a conversation that has moved on;
 *   * a response with no DIL fence is a failed attempt, never an empty patch, so
 *     a card is never replaced by nothing.
 *
 * It calls a `request` function the Host supplies. Tests substitute their own,
 * which is the only reason the policy here can be pinned without an LLM.
 *
 * @module dil-plugin/repair/coordinator
 */
import {
  EXPIRY_MS, MAX_ATTEMPTS, buildRepairPrompt, createRepairLog, fenceFromResponse, latestSource, planRepair, recordPatch, recordsFor,
} from './chain.js'
import { collectFences } from './fences.js'

/**
 * How many fences one session keeps a repair record for.
 *
 * A session renders hundreds of cards; keeping a record for every one of them
 * would make this map grow with the conversation while nothing reads it. Past
 * the cap the oldest fence is forgotten, which costs a stale card its repair
 * and nothing else — the fence keeps rendering the model's original text, which
 * is exactly the un-repaired state.
 */
export const SESSION_FENCE_LIMIT = 64

/** How many records one fence keeps. Spec k is 2; the extra room is for a rollback that is later re-repaired. */
export const FENCE_RECORD_LIMIT = 4

/** How many sessions one coordinator keeps before the least recently used is dropped. */
export const SESSION_LIMIT = 32

/**
 * Build one coordinator.
 *
 * @param {{
 *   request?: (input: object) => Promise<string>|string,
 *   observer?: { record: (entry: object) => unknown }|null,
 *   now?: () => number,
 *   maxAttempts?: number,
 *   expiryMs?: number,
 * }} [options]
 *   `request` receives `{ sessionId, prompt, reply, problem }` and resolves to the
 *   model's answer. `observer` only ever receives records; the chain does not
 *   read it back and behaves identically when it is absent.
 */
export function createRepairCoordinator(options = {}) {
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  const request = typeof options.request === 'function' ? options.request : null
  const observer = options.observer === undefined || options.observer === null ? null : options.observer
  const maxAttempts = Number.isInteger(options.maxAttempts) ? options.maxAttempts : MAX_ATTEMPTS
  const expiryMs = Number.isInteger(options.expiryMs) ? options.expiryMs : EXPIRY_MS
  const fenceLimit = Number.isInteger(options.fenceLimit) ? options.fenceLimit : SESSION_FENCE_LIMIT
  const recordLimit = Number.isInteger(options.recordLimit) ? options.recordLimit : FENCE_RECORD_LIMIT
  const sessionLimit = Number.isInteger(options.sessionLimit) ? options.sessionLimit : SESSION_LIMIT

  /** Per session: the attempt log, the attached records, and the waiting queue. */
  const sessions = new Map()

  /**
   * One session's state, created on first use.
   *
   * The session map is bounded the same way the records are: a coordinator can
   * outlive a conversation, and an unbounded map here would be a slow leak in
   * the process that owns every open Session. Re-reading an evicted session
   * simply starts it over, which loses repair records and never the card.
   */
  function stateOf(sessionId) {
    const key = String(sessionId === undefined || sessionId === null ? '' : sessionId)
    let state = sessions.get(key)
    if (state === undefined) {
      state = { log: createRepairLog({ now, maxAttempts }), records: [], queue: [] }
      sessions.set(key, state)
      if (sessions.size > sessionLimit) sessions.delete(sessions.keys().next().value)
      return state
    }
    /* Re-insertion keeps the Map ordered by use, so the eviction above drops
     * the session nobody has touched, not the one being read now. */
    sessions.delete(key)
    sessions.set(key, state)
    return state
  }

  /**
   * Attach one record, keeping both caps.
   *
   * A fence past \`FENCE_RECORD_LIMIT\` loses its oldest record; a session past
   * \`SESSION_FENCE_LIMIT\` loses the records of its oldest fence. Neither can
   * lose the model's own text, which lives on the reply and is never copied
   * here.
   */
  function attach(state, record) {
    const patched = recordPatch(state.records, record)
    const forFence = recordsFor(patched, record.index)
    if (forFence.length <= recordLimit) return patched
    const dropped = new Set(forFence.slice(0, forFence.length - recordLimit))
    return patched.filter((entry) => !dropped.has(entry))
  }

  /** Drop the records of the oldest fence once a session holds too many. */
  function trimFences(records) {
    const order = []
    for (const record of records) if (!order.includes(record.index)) order.push(record.index)
    if (order.length <= fenceLimit) return records
    const gone = new Set(order.slice(0, order.length - fenceLimit))
    return records.filter((record) => !gone.has(record.index))
  }

  /** Hand one attempt record to the observer, if there is one. Never throws. */
  function observe(entry) {
    if (observer === null || typeof observer.record !== 'function') return
    try { observer.record(entry) } catch { /* an observer must not break a repair */ }
  }

  function peek(sessionId) {
    return sessions.get(String(sessionId === undefined || sessionId === null ? '' : sessionId))
  }

  return {
    /** The session ids this coordinator has seen. */
    sessions() { return [...sessions.keys()] },

    /** The records attached to every fence of one session. */
    records(sessionId) {
      const state = peek(sessionId)
      return state === undefined ? [] : state.records.map((record) => ({ ...record }))
    },

    /** The records attached to one fence, oldest first. */
    recordsFor(sessionId, index) {
      const state = peek(sessionId)
      return state === undefined ? [] : recordsFor(state.records, index)
    },

    /**
     * The source a fence should render: its newest record, or the original.
     * This is the single rule the Host and the fence layer share.
     */
    source(sessionId, index, original) {
      const state = peek(sessionId)
      return latestSource(original, state === undefined ? [] : recordsFor(state.records, index))
    },

    /** Every attempt this session has made, oldest first. */
    attempts(sessionId) {
      const state = peek(sessionId)
      return state === undefined ? [] : state.log.list()
    },

    /**
     * What a reply would trigger, without sending anything.
     * @returns {{ problems: Array<object>, prompt: string|null, skipped: Array<object> }}
     */
    plan(sessionId, input) {
      const state = peek(sessionId)
      return planRepair({ ...input, log: state === undefined ? undefined : state.log })
    },

    /**
     * Repair one reply.
     *
     * Returns as soon as there is nothing to do; a reply with no hard or soft
     * problem costs no request at all.
     * @param {string} sessionId - the Session whose records receive the result.
     * @param {{ reply: string, report: object, loadErrors?: Map<number, object> }} input
     * @param {object} [session] - the live Session, forwarded to `request` so the
     *   Host can ask the same model that wrote the reply.
     * @returns {Promise<{ prompt: string|null, results: Array<object>, skipped: Array<object> }>}
     */
    async repair(sessionId, input, session) {
      const state = stateOf(sessionId)
      const plan = planRepair({ ...input, log: state.log })
      const results = []
      if (plan.prompt === null) return { prompt: null, results, skipped: plan.skipped }
      const replyFences = plan.problems.length > 1 ? collectFences(input.reply).map((fence, index) => {
        const blocks = input.report && Array.isArray(input.report.blocks) ? input.report.blocks : []
        const found = blocks.find((entry) => entry.index === index)
        return {
          ...fence,
          unknownComponents: found !== undefined && Array.isArray(found.unknownComponents) ? found.unknownComponents : [],
        }
      }) : null
      for (const problem of plan.problems) {
        if (request === null) {
          results.push({ index: problem.index, ok: false, attempt: 0, reason: 'no-request-handler' })
          continue
        }
        const attempt = state.log.begin({
          key: problem.key, index: problem.index, codes: problem.codes, level: problem.level,
        })
        if (attempt === undefined) {
          results.push({ index: problem.index, ok: false, attempt: 0, reason: 'refused' })
          continue
        }
        const problemPrompt = replyFences === null
          ? plan.prompt
          : buildRepairPrompt({
              reply: input.reply,
              fences: replyFences,
              problems: [{ index: problem.index, codes: problem.codes }],
            })
        let text = null
        let failure = null
        try {
          text = await request({
            sessionId, session, prompt: problemPrompt, reply: input.reply, problem,
          })
        } catch (error) {
          failure = error
        }
        /* A response without a fence is a failed attempt, not an empty patch:
         * replacing a card with nothing is worse than leaving the broken one. */
        const code = failure === null ? fenceFromResponse(text) : null
        const ok = typeof code === 'string' && code.length > 0
        if (ok) {
          state.records = trimFences(attach(state, {
            index: problem.index, code, key: problem.key, attempt: attempt.attempt, at: now(),
          }))
        }
        state.log.finish(attempt, { ok })
        observe({
          sessionId: String(sessionId),
          index: problem.index,
          codes: problem.codes,
          attempt: attempt.attempt,
          level: problem.level,
          durationMs: attempt.durationMs,
          ok,
        })
        results.push({
          index: problem.index,
          ok,
          attempt: attempt.attempt,
          code: ok ? code : null,
          reason: ok ? null : failure === null ? 'no-fence' : 'request-failed',
        })
      }
      return { prompt: plan.prompt, results, skipped: plan.skipped }
    },

    /**
     * Set work aside because the session is busy.
     *
     * The spec has this wait for an idle session; the coordinator only holds the
     * work and drops it once it is stale. Deciding *when* idle has happened is
     * the Host's, which is the one piece of this that needs the Session.
     */
    defer(sessionId, input, session) {
      const state = stateOf(sessionId)
      const entry = { at: now(), input, session }
      state.queue.push(entry)
      return entry
    },

    /** How many deferred items are waiting, and how many have gone stale. */
    pending(sessionId) {
      const state = peek(sessionId)
      if (state === undefined) return { live: 0, stale: 0 }
      const live = state.queue.filter((entry) => now() - entry.at <= expiryMs)
      return { live: live.length, stale: state.queue.length - live.length }
    },

    /**
     * Run whatever can still be run and drop the rest.
     * @returns {Promise<{ ran: number, dropped: number, results: Array<object> }>}
     */
    async drain(sessionId, session) {
      const state = stateOf(sessionId)
      const kept = []
      let dropped = 0
      for (const entry of state.queue) {
        if (now() - entry.at > expiryMs) { dropped += 1; continue }
        kept.push(entry)
      }
      state.queue = []
      const results = []
      for (const entry of kept) {
        results.push(await this.repair(sessionId, entry.input, entry.session === undefined ? session : entry.session))
      }
      return { ran: kept.length, dropped, results }
    },

    /** Forget one session's attempts, records and queue. A rollback of everything. */
    reset(sessionId) {
      sessions.delete(String(sessionId === undefined || sessionId === null ? '' : sessionId))
    },
  }
}
