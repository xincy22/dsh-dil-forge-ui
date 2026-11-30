/**
 * DIL — when the repair chain is allowed to run.
 *
 * spec/repair.md 第 25-30 行 puts the trigger after the fence has rendered and
 * the turn has ended, and gives two reasons: a half-written reply renders
 * half-written cards by design, and a request fired mid-turn competes with the
 * turn the reader is already having.
 *
 * So this module watches the Session log for one event — \`turn/end\` — and does
 * nothing for any other. That single condition is what keeps the chain out of
 * the stream: an assistant message arrives during a turn, and the reply it
 * carries is still being written.
 *
 * Nothing here decides *whether* a block is broken; it hands the reply to the
 * coordinator, which owns that policy.
 *
 * @module dil-plugin/repair/trigger
 */

/** The one event that means "the turn is over and the fences are final". */
export const TRIGGER_EVENT = 'turn/end'

/**
 * Build the trigger.
 *
 * @param {{
 *   coordinator: object,
 *   inspectReply: (text: string) => object,
 *   latestReplyOfTurn: (session: object, turn?: number) => { text: string }|undefined,
 *   isBusy?: (session: object) => boolean,
 *   onError?: (error: unknown, session: object) => void,
 * }} options
 */
export function createRepairTrigger(options) {
  const coordinator = options.coordinator
  const inspectReply = options.inspectReply
  const latestReplyOfTurn = options.latestReplyOfTurn
  const isBusy = typeof options.isBusy === 'function' ? options.isBusy : () => false
  const onError = typeof options.onError === 'function' ? options.onError : () => {}

  return {
    /**
     * Handle one Session event.
     *
     * Returns the coordinator's result when a repair ran, `{ deferred: true }`
     * when the session was busy, and undefined for every event that is not a
     * turn end — including every event of a turn in progress.
     * @param {object} session - the live Session.
     * @param {{ type?: string, data?: object }} event - the appended event.
     */
    async onEvent(session, event) {
      if (event === undefined || event === null || event.type !== TRIGGER_EVENT) return undefined
      if (session === undefined || session === null) return undefined
      const turn = event.data === undefined ? undefined : event.data.turn
      const reply = latestReplyOfTurn(session, turn)
      if (reply === undefined || typeof reply.text !== 'string') return undefined
      /* An unfinished fence is the stream, not a mistake: a turn can end while a
       * reply is still being written, and repairing one half of a fence would
       * produce a "fix" for text the model is about to finish. */
      const report = inspectReply(reply.text)
      if (report.found !== true) return undefined
      if (Array.isArray(report.blocks) && report.blocks.some((block) => block.closed === false)) return undefined
      const input = { reply: reply.text, report }
      const sessionId = session.id === undefined ? 'session' : String(session.id)
      if (isBusy(session)) {
        coordinator.defer(sessionId, input, session)
        return { deferred: true }
      }
      try {
        return await coordinator.repair(sessionId, input, session)
      } catch (error) {
        onError(error, session)
        return undefined
      }
    },

    /**
     * Run whatever a busy session set aside, once it is idle.
     * @param {object} session - the live Session.
     */
    async flush(session) {
      if (session === undefined || session === null) return undefined
      if (isBusy(session)) return { deferred: true }
      const sessionId = session.id === undefined ? 'session' : String(session.id)
      try {
        return await coordinator.drain(sessionId, session)
      } catch (error) {
        onError(error, session)
        return undefined
      }
    },
  }
}

/**
 * The last assistant reply of one turn, from the durable log.
 *
 * A turn can contain several assistant messages (one per step); the reply that
 * owns the fences is the last one, and a repair request must quote that one
 * whole message rather than a step fragment.
 * @param {Array<object>} events - the Session's events, in order.
 * @param {number} [turn] - the turn to read; the newest reply when omitted.
 * @returns {{ text: string, turn?: number, index: number }|undefined}
 */
export function lastAssistantOfTurn(events, turn) {
  const list = Array.isArray(events) ? events : []
  let fallback
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const event = list[index]
    if (event === undefined || event === null || event.type !== 'assistant/message') continue
    const data = event.data === undefined || event.data === null ? {} : event.data
    if (turn !== undefined && data.turn !== undefined && data.turn !== turn) continue
    const message = data.message === undefined || data.message === null ? undefined : data.message
    const content = message === undefined ? undefined : message.content
    let text
    if (typeof content === 'string') {
      text = content
    } else if (Array.isArray(content)) {
      const parts = []
      for (const block of content) {
        if (block !== null && block !== undefined && block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
      }
      text = parts.join('\n')
    } else {
      continue
    }
    const entry = { text, turn: data.turn, index }
    if (text.trim() !== '') return entry
    if (fallback === undefined) fallback = entry
  }
  return fallback
}
