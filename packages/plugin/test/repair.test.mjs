/**
 * The repair chain, pinned without a model.
 *
 * spec/repair.md 拆成三件事：三级判定、一次带整条回答的请求、最多 k 次的
 * 填回。驱动这些行为的策略都在 `src/repair/` 里，是纯函数加一个可注入的
 * request，所以这里不需要 DSH、不需要 LLM，也不需要 Worker。
 *
 * 每个用例对应规格里的一条硬性要求；凡是"看起来差不多"的近似实现都会被它们
 * 挑出来，尤其是这两条：
 *
 *   * 去重键对错误码集合排序——两个码换个顺序必须是同一个键；
 *   * observer 只写不读——注入与不注入，修复链的结果完全一致。
 */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'

import { compileSummary } from 'dil-core'
import { apply as applyHost, collectFences, inspectReply, repairObserver, requestRepair } from '../src/host.js'
import {
  HARD_CODES, LEVELS, SOFT_CODES, WEAK_CODES,
  classifyBlock, classifyReport, repairCodes,
} from '../src/repair/levels.js'
import {
  MAX_ATTEMPTS, buildRepairPrompt, createRepairLog, dedupeKey, fenceFromResponse, latestSource, planRepair, recordPatch,
} from '../src/repair/chain.js'
import { createRepairCoordinator } from '../src/repair/coordinator.js'
/* The cap test uses the same factory under a name that cannot shadow the constant import. */
void createCoordinator
import { RING_LIMIT, createRepairObserver } from '../src/repair/observer.js'
import { createRepairTrigger, lastAssistantOfTurn } from '../src/repair/trigger.js'
import {
  FENCE_RECORD_LIMIT, SESSION_FENCE_LIMIT, SESSION_LIMIT, createRepairCoordinator as createCoordinator,
} from '../src/repair/coordinator.js'
import { sha256 } from '../src/repair/sha256.js'
import { installWorkerGlobals } from './worker-harness.mjs'

/** A fence marker, spelled without writing one in this file's own sources. */
const FENCE = String.fromCharCode(96, 96, 96)

/** One reply with `count` DIL fences; the bodies are given in order. */
function replyOf(...bodies) {
  const parts = []
  for (const body of bodies) parts.push(FENCE + 'dil', body, FENCE, '')
  return parts.join('\n')
}

/** One inspection block, shaped like `inspectReply(...).blocks[0]`. */
function blockOf(codes, extra = {}) {
  return {
    index: 0,
    closed: true,
    components: [],
    unknownComponents: [],
    diagnostics: codes.map((code) => (typeof code === 'string' ? { code } : code)),
    stats: {},
    fallback: '',
    ...extra,
  }
}

/** A report holding the given blocks. */
const reportOf = (...blocks) => ({ found: true, fences: blocks.length, blocks, diagnostics: [], fallback: '', notes: [] })

/* ---- 1. the three levels ---- */

test('a load failure is hard, an unknown component is soft, a dropped prop is weak, a clean block is none', () => {
  const hard = classifyBlock(blockOf([]), { loadError: { name: 'SyntaxError', message: "Identifier 'n' has already been declared" } })
  assert.equal(hard.level, LEVELS.HARD)
  assert.deepEqual(hard.repair, HARD_CODES)

  const soft = classifyBlock(blockOf([{ code: 'unknown_component', component: 'statRoww' }]))
  assert.equal(soft.level, LEVELS.SOFT)
  assert.deepEqual(soft.repair, SOFT_CODES)

  const weak = classifyBlock(blockOf([{ code: 'unknown_prop', component: 'text', prop: 'nope' }]))
  assert.equal(weak.level, LEVELS.WEAK)
  assert.deepEqual(weak.repair, [], 'a weak block must not justify a request on its own')

  const none = classifyBlock(blockOf([]))
  assert.equal(none.level, LEVELS.NONE)
  assert.deepEqual(none.repair, [])
})

test('weak codes never justify a request, and hard wins over soft over weak', () => {
  assert.deepEqual(repairCodes(WEAK_CODES), [])
  assert.deepEqual(repairCodes(['unknown_prop', 'invalid_literal', 'unknown_component']), ['unknown_component'])
  assert.equal(classifyBlock(blockOf(['unknown_prop', 'invalid_literal'])).level, LEVELS.WEAK)
  assert.equal(classifyBlock(blockOf(['invalid_literal', { code: 'unknown_component', component: 'x' }])).level, LEVELS.SOFT)
  const mixed = classifyBlock(blockOf([{ code: 'unknown_component', component: 'x' }]), { loadError: { message: 'boom' } })
  assert.equal(mixed.level, LEVELS.HARD)
})

test('a reply with only weak problems plans no request at all', () => {
  const reply = replyOf('<text size="huge">大了</text>')
  const plan = planRepair({ reply, report: reportOf(blockOf([{ code: 'invalid_literal', component: 'text', prop: 'size' }])) })
  assert.deepEqual(plan.problems, [])
  assert.equal(plan.prompt, null, 'a weak-only reply must not produce a request')
})

/* ---- 2. weak rides along ---- */

test('a weak code rides along only when a hard or soft code already earned the request', () => {
  const weak = [{ code: 'invalid_literal', component: 'text', prop: 'size' }]
  const reply = replyOf('<text size="huge">x</text><bad/>')

  const alone = planRepair({ reply, report: reportOf(blockOf(weak)) })
  assert.equal(alone.prompt, null, 'weak triggered a request on its own')

  const withSoft = planRepair({
    reply,
    report: reportOf(blockOf([...weak, { code: 'unknown_component', component: 'bad' }], { unknownComponents: ['bad'] })),
  })
  assert.equal(withSoft.problems.length, 1)
  assert.deepEqual(withSoft.problems[0].repair, ['unknown_component'], 'the trigger set must stay hard/soft only')
  assert.deepEqual(withSoft.problems[0].codes, ['invalid_literal', 'unknown_component'], 'the weak code must reach the request')
  assert.match(withSoft.prompt, /invalid_literal/, 'the request body does not show the weak problem')
})

/* ---- 3. k = 2, counted per block ---- */

test('a block is repaired at most twice, counting per block and not per reply', async () => {
  let sent = 0
  const coordinator = createRepairCoordinator({
    request: async () => { sent += 1; return FENCE + 'dil\n<statRow items={[]}/>\n' + FENCE },
  })
  const reply = replyOf('<statRoww/>')
  const input = { reply, report: reportOf(blockOf([{ code: 'unknown_component', component: 'statRoww' }])) }

  const first = await coordinator.repair('s', input)
  assert.equal(first.results[0].ok, true)
  assert.equal(sent, 1)

  /* Same content, same codes: the dedupe key refuses it, not the counter. */
  const again = await coordinator.repair('s', input)
  assert.equal(again.prompt, null)
  assert.equal(sent, 1, 'an identical failure was sent twice')

  /* A changed body is a new key, so the second attempt is allowed. */
  const changed = replyOf('<statRowww/>')
  const second = await coordinator.repair('s', { reply: changed, report: reportOf(blockOf([{ code: 'unknown_component', component: 'statRowww' }])) })
  assert.equal(second.results[0].ok, true)
  assert.equal(sent, 2)
  assert.equal(second.results[0].attempt, 2)

  /* A third distinct body is refused by k, not by the key. */
  const third = replyOf('<statRowwww/>')
  const refused = await coordinator.repair('s', { reply: third, report: reportOf(blockOf([{ code: 'unknown_component', component: 'statRowwww' }])) })
  assert.equal(refused.prompt, null, 'a third attempt was allowed')
  assert.deepEqual(refused.skipped.map((entry) => entry.reason), ['exhausted'])
  assert.equal(sent, 2, 'k=2 did not hold')
  assert.equal(MAX_ATTEMPTS, 2)
})

test('two broken blocks in one reply are counted and repaired independently', async () => {
  const seen = []
  const coordinator = createRepairCoordinator({
    request: async ({ problem }) => {
      seen.push(problem.index)
      return FENCE + 'dil\n<statRow/>\n' + FENCE
    },
  })
  const reply = replyOf('<statRoww/>', '<statRowwww/>')
  const report = reportOf(
    blockOf([{ code: 'unknown_component', component: 'statRoww' }], { index: 0 }),
    blockOf([{ code: 'unknown_component', component: 'statRowwww' }], { index: 1 }),
  )
  const result = await coordinator.repair('s', { reply, report })
  assert.deepEqual(seen, [0, 1], 'both blocks must be attempted')
  assert.deepEqual(result.results.map((entry) => entry.attempt), [1, 1])
  /* Each block has its own budget: the second round is still a first attempt. */
  const second = await coordinator.repair('s', {
    reply: replyOf('<statRow2/>', '<statRow3/>'),
    report: reportOf(
      blockOf([{ code: 'unknown_component', component: 'statRow2' }], { index: 0 }),
      blockOf([{ code: 'unknown_component', component: 'statRow3' }], { index: 1 }),
    ),
  })
  assert.deepEqual(second.results.map((entry) => entry.attempt), [2, 2])
})

/* ---- 4. dedupe ---- */

test('the dedupe key ignores the order of the error code set', () => {
  const code = '<statRoww items={[]}/>'
  assert.equal(dedupeKey(code, ['unknown_component', 'invalid_literal']), dedupeKey(code, ['invalid_literal', 'unknown_component']))
  assert.notEqual(dedupeKey(code, ['unknown_component']), dedupeKey(code, ['unknown_component', 'invalid_literal']))
  assert.notEqual(dedupeKey(code + ' ', ['unknown_component']), dedupeKey(code, ['unknown_component']))
  /* The key is the documented sha256 over content plus the sorted code set. */
  assert.equal(dedupeKey('x', ['b', 'a']), sha256(JSON.stringify(['x', ['a', 'b']])))
  assert.match(dedupeKey('x', []), /^[0-9a-f]{64}$/)
})

test('the same (content, codes) pair is sent once, whatever order the codes arrive in', async () => {
  let sent = 0
  const coordinator = createRepairCoordinator({
    request: async () => { sent += 1; return FENCE + 'dil\n<statRow/>\n' + FENCE },
  })
  const reply = replyOf('<statRoww/>')
  const first = reportOf(blockOf([{ code: 'unknown_component', component: 'statRoww' }, { code: 'invalid_literal' }]))
  const second = reportOf(blockOf([{ code: 'invalid_literal' }, { code: 'unknown_component', component: 'statRoww' }]))

  await coordinator.repair('s', { reply, report: first })
  const again = await coordinator.repair('s', { reply, report: second })
  assert.equal(sent, 1, 'a reordered code set was treated as a new problem')
  assert.equal(again.prompt, null)
  assert.deepEqual(again.skipped.map((entry) => entry.reason), ['duplicate'])
})

/* ---- 5. filling back ---- */

test('a repair becomes the newest record and latestSource returns it', () => {
  const original = '<statRoww items={[]}/>'
  const records = recordPatch([], { index: 0, code: '<statRow items={[]}/>', attempt: 1 })
  assert.equal(latestSource(original, records), '<statRow items={[]}/>')
  const twice = recordPatch(records, { index: 0, code: '<statRow items={[1]}/>', attempt: 2 })
  assert.equal(latestSource(original, twice), '<statRow items={[1]}/>', 'the newest record must win')
  assert.equal(records.length, 1, 'recordPatch mutated its input')
  assert.equal(latestSource(original, []), original)
})

test('the reply itself is never rewritten: records are attached, not merged', async () => {
  const coordinator = createRepairCoordinator({
    request: async () => FENCE + 'dil\n<statRow items={[]}/>\n' + FENCE,
  })
  const reply = replyOf('<statRoww items={[]}/>')
  const before = reply
  await coordinator.repair('s', { reply, report: reportOf(blockOf([{ code: 'unknown_component', component: 'statRoww' }])) })
  assert.equal(reply, before, 'the original reply changed')
  assert.equal(coordinator.source('s', 0, '<statRoww items={[]}/>'), '<statRow items={[]}/>')
  /* The reply still reads as the model wrote it; only the fence's source moved. */
  assert.equal(collectFences(reply)[0].code, '<statRoww items={[]}/>')
})

/* ---- 6. rollback ---- */

test('a rollback is a dropped record, so the fence falls back to the version before it', () => {
  const original = 'first'
  const withTwo = recordPatch(recordPatch([], { index: 0, code: 'second' }), { index: 0, code: 'third' })
  assert.equal(latestSource(original, withTwo), 'third')
  /* Dropping the newest record is the rollback: the previous version is still there. */
  const dropped = withTwo.slice(0, -1)
  assert.equal(latestSource(original, dropped), 'second')
  /* Marking it rolled back has the same effect without losing the record. */
  const marked = withTwo.map((record, at) => (at === withTwo.length - 1 ? { ...record, rolledBack: true } : record))
  assert.equal(latestSource(original, marked), 'second')
  /* Dropping every record is a full rollback to the model's own text. */
  assert.equal(latestSource(original, []), original)
})

/* ---- 7. an empty answer is a failure ---- */

test('a response with no DIL fence is a failed attempt, never an empty patch', async () => {
  const coordinator = createRepairCoordinator({
    request: async () => 'I could not find anything to fix.',
  })
  const original = '<statRoww items={[]}/>'
  const result = await coordinator.repair('s', {
    reply: replyOf(original), report: reportOf(blockOf([{ code: 'unknown_component', component: 'statRoww' }])),
  })
  assert.equal(result.results[0].ok, false)
  assert.equal(result.results[0].reason, 'no-fence')
  assert.equal(coordinator.records('s').length, 0, 'a failed attempt attached a record')
  assert.equal(coordinator.source('s', 0, original), original, 'a failed attempt changed what the card renders')
  assert.equal(fenceFromResponse('no fence here'), null)
  assert.equal(fenceFromResponse(FENCE + 'dil\n<statRow/>\n' + FENCE), '<statRow/>')
})

test('a request that throws leaves the card alone and is still recorded as an attempt', async () => {
  const coordinator = createRepairCoordinator({
    request: async () => { throw new Error('provider down') },
  })
  const result = await coordinator.repair('s', {
    reply: replyOf('<statRoww/>'), report: reportOf(blockOf([{ code: 'unknown_component', component: 'statRoww' }])),
  })
  assert.equal(result.results[0].ok, false)
  assert.equal(result.results[0].reason, 'request-failed')
  assert.equal(coordinator.records('s').length, 0)
  assert.equal(coordinator.attempts('s')[0].ok, false)
})

/* ---- 8. the observer is optional ---- */

test('the chain behaves the same with and without an observer', async () => {
  const run = async (observer) => {
    let sent = 0
    /* A counter clock, so the attempt durations are identical across runs: the
     * comparison must isolate the observer, not two wall-clock readings. */
    let clock = 1000
    const coordinator = createRepairCoordinator({
      observer,
      now: () => { clock += 5; return clock },
      request: async () => { sent += 1; return FENCE + 'dil\n<statRow/>\n' + FENCE },
    })
    const reply = replyOf('<statRoww/>')
    const result = await coordinator.repair('s', {
      reply, report: reportOf(blockOf([{ code: 'unknown_component', component: 'statRoww' }])),
    })
    const again = await coordinator.repair('s', {
      reply, report: reportOf(blockOf([{ code: 'unknown_component', component: 'statRoww' }])),
    })
    return {
      sent,
      first: result.results,
      second: { prompt: again.prompt, skipped: again.skipped.map((entry) => entry.reason) },
      source: coordinator.source('s', 0, '<statRoww/>'),
      attempts: coordinator.attempts('s'),
    }
  }
  const without = await run(undefined)
  const withRing = await run(createRepairObserver())
  assert.deepEqual(withRing, without, 'an injected observer changed the chain')
  /* A throwing observer is contained too: an audit trail must not break a repair. */
  const hostile = await run({ record() { throw new Error('observer exploded') } })
  assert.deepEqual(hostile, without, 'a failing observer broke the chain')
})

test('the observer keeps a bounded ring and can be read back', () => {
  const observer = createRepairObserver({ limit: 3 })
  for (let index = 0; index < 5; index += 1) observer.record({ index })
  assert.equal(observer.size, 3)
  assert.deepEqual(observer.list().map((entry) => entry.index), [2, 3, 4], 'the ring must keep the newest entries')
  assert.deepEqual(observer.recent(1).map((entry) => entry.index), [4])
  assert.equal(RING_LIMIT, 200, 'the default cap is part of the contract')
  assert.equal(createRepairObserver().limit, RING_LIMIT)
})

/* ---- the request text ---- */

test('the request carries the whole answer, not just the broken block', () => {
  const prose = '这张卡在介绍团队套餐，重点是每年的总价。'
  const reply = prose + '\n\n' + FENCE + 'dil\n<statRoww items={[]}/>\n' + FENCE
  const plan = planRepair({ reply, report: reportOf(blockOf([{ code: 'unknown_component', component: 'statRoww' }], { unknownComponents: ['statRoww'] })) })
  assert.match(plan.prompt, /这张卡在介绍团队套餐/, 'the prose that explains the block is missing')
  assert.match(plan.prompt, /第 1 个/, 'the request does not name the block')
  assert.match(plan.prompt, /unknown component <statRoww>/, 'the request does not name the component')
  assert.match(plan.prompt, /只输出修正后的那一个块/, 'the answer shape is not stated')
  /* The earlier conversation is deliberately absent: only this answer is quoted. */
  assert.doesNotMatch(plan.prompt, /user|用户说|之前/, 'the request leaked earlier context')
})

test('the prompt builder is the one the plan uses', () => {
  const reply = replyOf('<statRoww/>')
  const fences = [{ index: 0, code: '<statRoww/>', closed: true, meta: '', lang: 'dil', unknownComponents: ['statRoww'] }]
  const text = buildRepairPrompt({ reply, fences, problems: [{ index: 0, codes: ['unknown_component'] }] })
  assert.match(text, /## 你的这条回答/)
  assert.match(text, /## 渲染器报的问题/)
  assert.match(text, /## 要求/)
})

/* ---- the compiler is the source of the codes ---- */

test('the levels read the same codes dil-core emits', () => {
  /* A soft block: the compiler keeps the tag and reports it. */
  const soft = compileSummary('<statRoww label="A"/>')
  assert.deepEqual(soft.diagnostics.map((d) => d.code), ['unknown_component'])
  assert.deepEqual(classifyBlock({ index: 0, diagnostics: soft.diagnostics }).repair, ['unknown_component'])

  /* A weak block: two dropped properties, no trigger. */
  const weak = compileSummary('<text size="huge">a</text><progress labelled={true}/>')
  assert.deepEqual(weak.diagnostics.map((d) => d.code).sort(), ['invalid_literal', 'unknown_prop'])
  const classified = classifyBlock({ index: 0, diagnostics: weak.diagnostics })
  assert.equal(classified.level, LEVELS.WEAK)
  assert.deepEqual(classified.repair, [])

  /* A clean block: nothing at all. */
  const clean = compileSummary('<statRow items={[]}/>')
  assert.deepEqual(clean.diagnostics, [])
  assert.equal(classifyBlock({ index: 0, diagnostics: clean.diagnostics }).level, LEVELS.NONE)
})

test('classifyReport separates what to repair from what to badge', () => {
  const report = reportOf(
    blockOf([{ code: 'unknown_component', component: 'x' }], { index: 0 }),
    blockOf([{ code: 'unknown_prop' }], { index: 1 }),
    blockOf([], { index: 2 }),
  )
  const classified = classifyReport(report)
  assert.deepEqual(classified.repairs.map((block) => block.index), [0])
  assert.deepEqual(classified.weak.map((block) => block.index), [1])
  assert.deepEqual(classified.blocks.map((block) => block.level), [LEVELS.SOFT, LEVELS.WEAK, LEVELS.NONE])
})

test('a deferred request is dropped once it is ten minutes old', async () => {
  let clock = 0
  let sent = 0
  const coordinator = createRepairCoordinator({
    now: () => clock,
    request: async () => { sent += 1; return FENCE + 'dil\n<statRow/>\n' + FENCE },
  })
  const input = { reply: replyOf('<statRoww/>'), report: reportOf(blockOf([{ code: 'unknown_component', component: 'statRoww' }])) }
  coordinator.defer('s', input)
  assert.deepEqual(coordinator.pending('s'), { live: 1, stale: 0 })
  clock += 10 * 60 * 1000 + 1
  assert.deepEqual(coordinator.pending('s'), { live: 0, stale: 1 })
  const drained = await coordinator.drain('s')
  assert.equal(drained.ran, 0)
  assert.equal(drained.dropped, 1)
  assert.equal(sent, 0, 'a stale request was sent anyway')
})

test('a fresh deferred request runs when the session is idle again', async () => {
  let clock = 0
  const coordinator = createRepairCoordinator({
    now: () => clock,
    request: async () => FENCE + 'dil\n<statRow/>\n' + FENCE,
  })
  coordinator.defer('s', { reply: replyOf('<statRoww/>'), report: reportOf(blockOf([{ code: 'unknown_component', component: 'statRoww' }])) })
  clock += 1000
  const drained = await coordinator.drain('s')
  assert.equal(drained.ran, 1)
  assert.equal(drained.dropped, 0)
  assert.equal(coordinator.source('s', 0, '<statRoww/>'), '<statRow/>')
})

test('the attempt log records block, codes, attempt number, duration and outcome', async () => {
  let clock = 100
  const coordinator = createRepairCoordinator({
    now: () => clock,
    request: async () => { clock += 25; return FENCE + 'dil\n<statRow/>\n' + FENCE },
  })
  await coordinator.repair('s', {
    reply: replyOf('<statRoww/>'),
    report: reportOf(blockOf([{ code: 'unknown_component', component: 'statRoww' }])),
  })
  const [attempt] = coordinator.attempts('s')
  assert.equal(attempt.index, 0)
  assert.deepEqual(attempt.codes, ['unknown_component'])
  assert.equal(attempt.attempt, 1)
  assert.equal(attempt.level, LEVELS.SOFT)
  assert.equal(attempt.durationMs, 25)
  assert.equal(attempt.ok, true)
})

test('a log refuses a duplicate key and refuses a block past k', () => {
  const log = createRepairLog({ now: () => 0 })
  const first = log.begin({ key: 'k1', index: 0, codes: [] })
  assert.ok(first)
  log.finish(first, { ok: false })
  assert.equal(log.seen('k1'), true)
  assert.equal(log.begin({ key: 'k1', index: 0, codes: [] }), undefined, 'a duplicate key was allowed')
  assert.ok(log.begin({ key: 'k2', index: 0, codes: [] }), 'the second attempt of one block must be allowed')
  assert.equal(log.used(0), 2)
  assert.equal(log.begin({ key: 'k3', index: 0, codes: [] }), undefined, 'a third attempt was allowed')
  /* Another block has its own budget. */
  assert.ok(log.begin({ key: 'k4', index: 1, codes: [] }))
})

/* ---- the trigger: after the turn, never during the stream ---- */

test('the trigger runs only on turn/end, never on an event inside the turn', async () => {
  let repairs = 0
  const coordinator = createRepairCoordinator({
    request: async () => { repairs += 1; return FENCE + 'dil\n<statRow/>\n' + FENCE },
  })
  const events = [
    { type: 'turn/start', data: { turn: 1 } },
    { type: 'assistant/message', data: { turn: 1, step: 1, message: { content: [{ type: 'text', text: replyOf('<statRoww/>') }] } } },
  ]
  const session = { id: 's', snapshotEvents: () => events }
  const trigger = createRepairTrigger({
    coordinator,
    inspectReply,
    latestReplyOfTurn: (live, turn) => lastAssistantOfTurn(live.snapshotEvents(), turn),
  })
  /* Every event of a turn in progress is ignored. */
  for (const event of events) assert.equal(await trigger.onEvent(session, event), undefined)
  assert.equal(repairs, 0, 'a repair ran during the turn')

  /* The turn end is the one event that runs it. */
  const ended = await trigger.onEvent(session, { type: 'turn/end', data: { turn: 1 } })
  assert.equal(repairs, 1, 'the turn end did not trigger')
  assert.equal(ended.results[0].ok, true)
})

test('the trigger leaves an unclosed fence alone: that is the stream, not a mistake', async () => {
  let repairs = 0
  const coordinator = createRepairCoordinator({
    request: async () => { repairs += 1; return FENCE + 'dil\n<statRow/>\n' + FENCE },
  })
  /* An interrupted reply: the fence opener has no closer. */
  const reply = 'intro\n\n' + FENCE + 'dil\n<statRoww/>'
  const session = {
    id: 's',
    snapshotEvents: () => [{ type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: reply }] } } }],
  }
  const trigger = createRepairTrigger({
    coordinator,
    inspectReply,
    latestReplyOfTurn: (live, turn) => lastAssistantOfTurn(live.snapshotEvents(), turn),
  })
  assert.equal(await trigger.onEvent(session, { type: 'turn/end', data: { turn: 1 } }), undefined)
  assert.equal(repairs, 0, 'a half-written fence was repaired')
})

test('a busy session defers the repair instead of sending it', async () => {
  let repairs = 0
  let busy = true
  const coordinator = createRepairCoordinator({
    request: async () => { repairs += 1; return FENCE + 'dil\n<statRow/>\n' + FENCE },
  })
  const session = {
    id: 's',
    snapshotEvents: () => [{ type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: replyOf('<statRoww/>') }] } } }],
  }
  const trigger = createRepairTrigger({
    coordinator,
    inspectReply,
    isBusy: () => busy,
    latestReplyOfTurn: (live, turn) => lastAssistantOfTurn(live.snapshotEvents(), turn),
  })
  const deferred = await trigger.onEvent(session, { type: 'turn/end', data: { turn: 1 } })
  assert.deepEqual(deferred, { deferred: true })
  assert.equal(repairs, 0, 'a busy session was repaired anyway')
  /* Once idle, the waiting work runs. */
  busy = false
  const drained = await trigger.flush(session)
  assert.equal(drained.ran, 1)
  assert.equal(repairs, 1)
})

test('a turn with no DIL fence costs nothing', async () => {
  let repairs = 0
  const coordinator = createRepairCoordinator({
    request: async () => { repairs += 1; return '' },
  })
  const session = {
    id: 's',
    snapshotEvents: () => [{ type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: 'just prose' }] } } }],
  }
  const trigger = createRepairTrigger({
    coordinator,
    inspectReply,
    latestReplyOfTurn: (live, turn) => lastAssistantOfTurn(live.snapshotEvents(), turn),
  })
  assert.equal(await trigger.onEvent(session, { type: 'turn/end', data: { turn: 1 } }), undefined)
  assert.equal(repairs, 0)
})

test('the trigger quotes the last assistant message of the turn, whole', async () => {
  const seen = []
  const coordinator = createRepairCoordinator({
    request: async (input) => { seen.push(input.reply); return FENCE + 'dil\n<statRow/>\n' + FENCE },
  })
  const prose = '第一段说明。'
  const full = prose + '\n\n' + FENCE + 'dil\n<statRoww/>\n' + FENCE
  const session = {
    id: 's',
    snapshotEvents: () => [
      { type: 'assistant/message', data: { turn: 1, step: 1, message: { content: [{ type: 'text', text: 'older step' }] } } },
      { type: 'assistant/message', data: { turn: 1, step: 2, message: { content: [{ type: 'text', text: full }] } } },
    ],
  }
  const trigger = createRepairTrigger({
    coordinator,
    inspectReply,
    latestReplyOfTurn: (live, turn) => lastAssistantOfTurn(live.snapshotEvents(), turn),
  })
  await trigger.onEvent(session, { type: 'turn/end', data: { turn: 1 } })
  assert.deepEqual(seen, [full], 'the request did not quote the last message whole')
  assert.match(coordinator.attempts('s')[0].key, /^[0-9a-f]{64}$/)
})

test('the latest record renders even when the records lookup is not wired', async () => {
  /* spec: the records may live anywhere; the fence must still repair without a
   * channel that hands them over — it only loses the ability to draw the fix. */
  const coordinator = createRepairCoordinator({
    request: async () => FENCE + 'dil\n<statRow/>\n' + FENCE,
  })
  const result = await coordinator.repair('s', {
    reply: replyOf('<statRoww/>'), report: reportOf(blockOf([{ code: 'unknown_component', component: 'statRoww' }])),
  })
  assert.equal(result.results[0].ok, true)
  /* Reading the records without any transport still works: the coordinator owns them. */
  assert.deepEqual(coordinator.records('s').map((record) => record.code), ['<statRow/>'])
  assert.equal(coordinator.source('s', 0, 'original'), '<statRow/>')
  /* And an unknown session simply has no records, which renders the original. */
  assert.deepEqual(coordinator.records('unknown'), [])
  assert.equal(coordinator.source('unknown', 0, 'original'), 'original')
})

test('records are capped per fence and per session', async () => {
  const coordinator = createRepairCoordinator({
    fenceLimit: 2,
    recordLimit: 2,
    request: async () => FENCE + 'dil\n<statRow/>\n' + FENCE,
  })
  /* One fence, more repairs than the per-fence cap allows to be kept. */
  for (let index = 0; index < 3; index += 1) {
    await coordinator.repair('s', {
      reply: replyOf('<statRoww' + index + '/>'),
      report: reportOf(blockOf([{ code: 'unknown_component', component: 'x' }])),
    })
  }
  assert.equal(coordinator.recordsFor('s', 0).length, 2, 'the per-fence cap did not hold')

  /* More fences than the per-session cap allows. */
  for (let index = 0; index < 3; index += 1) {
    await coordinator.repair('s', {
      reply: replyOf('<a/>', '<statRoww/>'),
      report: reportOf(blockOf([{ code: 'unknown_component', component: 'x' }], { index: 1 })),
    })
  }
  const fences = new Set(coordinator.records('s').map((record) => record.index))
  assert.ok(fences.size <= 2, 'the per-session fence cap did not hold')
  /* The constants are part of the contract, not incidental numbers. */
  assert.equal(SESSION_FENCE_LIMIT, 64)
  assert.equal(FENCE_RECORD_LIMIT, 4)
  assert.equal(SESSION_LIMIT, 32)
})

/* ---- the fence layer draws the newest version ---- */

/**
 * Load the browser half the way the web shell does.
 *
 * The source is written for esbuild: it imports the stylesheet as text and
 * registers through \`window.__ModuleLoader__\`. Both are emulated at the loader
 * boundary, so the shape under test is the shipped shape.
 */
async function loadFenceLayer() {
  const calls = []
  globalThis.window = {
    __ModuleLoader__: {
      load({ id, factory }) {
        const modules = {
          react: { createElement: (type, props, ...children) => ({ type, props: props === null || props === undefined ? {} : props, children }) },
          'dil-core': coreModule,
          'dil-core/runtime': runtimeModule,
          './render/index.js': renderModule,
        }
        calls.push({ id, exports: factory((specifier) => {
          if (!(specifier in modules)) throw new Error('unexpected require: ' + specifier)
          return modules[specifier]
        }) })
      },
    },
  }
  await import('../src/client.js?repair=' + Math.random())
  return calls[0]
}

const coreModule = await import('dil-core')
const runtimeModule = await import('dil-core/runtime')
const renderModule = await import('../src/render/index.js')

/** Register the fence layer and return its component. */
async function fenceComponent() {
  const loaded = await loadFenceLayer()
  const registrations = []
  loaded.exports.apply({ slots: { inject: (_name, run) => run(), register: (options, component) => { registrations.push({ options, component }); return () => {} } } })
  return { component: registrations[0].component, exports: loaded.exports }
}

test('the fence layer draws the newest repair record', async () => {
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const { component, exports } = await fenceComponent()
    /* With no lookup wired, the model's own text is what renders: an unknown
     * component is drawn as the host's placeholder. */
    const children = { type: 'code-block', props: {}, children: [] }
    const before = component({ owner: { lang: 'dil', code: '<statRoww items={[]}/>', streaming: false }, children })
    assert.match(JSON.stringify(before), /unsupported component/)

    /* Wire the lookup: the repaired body is what renders now, so the unknown
     * tag — and the placeholder it used to draw — are gone. */
    exports.setRepairRecords(() => [{ index: 0, code: '<statRow items={[]}/>', rolledBack: false }])
    const after = component({ owner: { lang: 'dil', code: '<statRoww items={[]}/>', streaming: false }, children })
    const flat = JSON.stringify(after)
    assert.doesNotMatch(flat, /unsupported component/, 'the newest record was not rendered')
    assert.doesNotMatch(flat, /statRoww/, 'the broken tag is still what the card was built from')
  } finally {
    dispose()
  }
})

test('a rolled-back record falls back to the previous version, then to the original', async () => {
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const { component, exports } = await fenceComponent()
    const children = { type: 'code-block', props: {}, children: [] }
    const owner = { lang: 'dil', code: '<statRoww items={[]}/>', streaming: false }

    exports.setRepairRecords(() => [
      { index: 0, code: '<statRow items={[]}/>', rolledBack: false },
      { index: 0, code: '<statRoww items={[]}/>', rolledBack: true },
    ])
    assert.doesNotMatch(JSON.stringify(component({ owner, children })), /unsupported component/)

    exports.setRepairRecords(() => [{ index: 0, code: '<x/>', rolledBack: true }])
    assert.match(JSON.stringify(component({ owner, children })), /unsupported component/, 'a rolled-back record still rendered')
  } finally {
    dispose()
  }
})

test('a lookup that throws leaves the card rendering the model text', async () => {
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const { component, exports } = await fenceComponent()
    exports.setRepairRecords(() => { throw new Error('no transport here') })
    const element = component({
      owner: { lang: 'dil', code: '<statRoww items={[]}/>', streaming: false },
      children: { type: 'code-block', props: {}, children: [] },
    })
    assert.match(JSON.stringify(element), /unsupported component/)
  } finally {
    dispose()
  }
})

test('the layer hands the compile report and the source to the paint', async () => {
  /* The badge is drawn by the renderer, and it can only be drawn from the report
   * plus the text it came from. A card with one dropped attribute therefore
   * proves the wiring: no badge appears unless both values arrive. */
  const dispose = await installWorkerGlobals(globalThis)
  try {
    const { component } = await fenceComponent()
    const children = { type: 'code-block', props: {}, children: [] }
    const dirty = '<text size="huge">大了</text>'
    const dirtyCard = JSON.stringify(component({ owner: { lang: 'dil', code: dirty, streaming: false }, children }))
    assert.match(dirtyCard, /dil-diag/, 'the weak-problem badge never reached the card')

    const clean = '<text>正常</text>'
    const cleanCard = JSON.stringify(component({ owner: { lang: 'dil', code: clean, streaming: false }, children }))
    assert.doesNotMatch(cleanCard, /dil-diag/, 'a clean card wore a badge')
  } finally {
    dispose()
  }
})

/* ---- the Host half: ctx.llm, the event feed, and the whole loop ---- */

/** A host context with just what the Host half reads. */
function hostContext(options = {}) {
  const registered = []
  const listeners = []
  const calls = []
  const ctx = {
    tools: { register(definition) { registered.push(definition) } },
    on(name, listener) { listeners.push({ name, listener }); return () => {} },
    llm: options.llm,
    repairRoute: options.repairRoute,
    registered,
    listeners,
    calls,
  }
  return ctx
}

/** Source text of the Host module, read as text so the guard sees every form. */
function hostSource() {
  return { file: 'src/host.js', text: readFileSync(new URL('../src/host.js', import.meta.url), 'utf8') }
}

/** Source text of every module under src/repair/. */
function repairSources() {
  const dir = new URL('../src/repair/', import.meta.url)
  return readdirSync(dir)
    .filter((name) => name.endsWith('.js'))
    .map((name) => ({ file: 'src/repair/' + name, text: readFileSync(new URL(name, dir), 'utf8') }))
}

/** A fake `ctx.llm` that answers with the given text, recording every request. */
function fakeLlm(answer, calls = []) {
  return {
    prepareCall: async (config) => {
      calls.push({ config })
      return {
        config,
        async *stream(options) {
          calls[calls.length - 1].options = options
          for (const piece of String(answer).match(/[\s\S]{1,7}/g) || []) {
            yield { type: 'text-delta', index: 0, text: piece }
          }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
}

test('requestRepair asks the route the reply was written with, and reads one answer', async () => {
  const calls = []
  const ctx = hostContext({ llm: fakeLlm(FENCE + 'dil\n<statRow/>\n' + FENCE, calls) })
  const session = { requestContext: () => ({ provider: 'deepseek', model: 'deepseek-chat' }) }
  const answer = await requestRepair(ctx, 'please fix this', session)
  assert.equal(answer, FENCE + 'dil\n<statRow/>\n' + FENCE)
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].config, { provider: 'deepseek', model: 'deepseek-chat' })
  const sent = calls[0].options
  assert.equal(sent.messages.length, 1, 'a repair must be one message, not a conversation')
  assert.equal(sent.messages[0].content[0].text, 'please fix this')
  assert.equal(typeof sent.system, 'string')
})

test('requestRepair falls back to a configured route, and refuses when there is none', async () => {
  const calls = []
  const configured = hostContext({ llm: fakeLlm('x', calls), repairRoute: { provider: 'p', model: 'm' } })
  assert.equal(await requestRepair(configured, 'hi', { requestContext: () => undefined }), 'x')
  assert.deepEqual(calls[0].config, { provider: 'p', model: 'm' })

  /* No route anywhere: the chain is told nothing can be asked, and it does not
   * invent a model to call. */
  const bare = hostContext({ llm: fakeLlm('never', calls) })
  assert.equal(await requestRepair(bare, 'hi', undefined), null)
  assert.equal(calls.length, 1, 'a request was made with no route')

  /* No llm service at all: same answer, and no crash. */
  assert.equal(await requestRepair(hostContext({}), 'hi', undefined), null)
})

test('the whole loop: a turn ends, the model is asked, the fence renders the fix', async () => {
  const calls = []
  const ctx = hostContext({ llm: fakeLlm(FENCE + 'dil\n<statRow items={[]}/>\n' + FENCE, calls) })
  const session = {
    id: 'session-a',
    requestContext: () => ({ provider: 'deepseek', model: 'deepseek-chat' }),
    snapshotEvents: () => [
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: replyOf('<statRoww items={[]}/>') }] } } },
      { type: 'turn/end', data: { turn: 1 } },
    ],
  }
  applyHost(ctx, { repair: 'on' })
  /* The Host publishes its config for the page, and listens for the turn end. */
  assert.deepEqual(ctx.listeners.map((entry) => entry.name), ['webserver/index-inject', 'session/event'])

  /* The Host listens; feed it the turn end the way the Session would. */
  await ctx.listeners.find((entry) => entry.name === 'session/event').listener(session, { type: 'turn/end', data: { turn: 1 } })
  await new Promise((resolve) => setTimeout(resolve, 30))

  assert.equal(calls.length, 1, 'the repair request never reached ctx.llm')
  const record = repairObserver.recent(1)[0]
  assert.equal(record.ok, true)
  assert.equal(record.index, 0)
  assert.deepEqual(record.codes, ['unknown_component'])
  assert.equal(typeof record.durationMs, 'number')
})

/**
 * The access gate cordis puts in front of every service property.
 *
 * `ReflectService.handler.get` (`@deepseek-ai/cordis`) throws for a property
 * that is neither a real service nor declared in `inject`, and never returns
 * `undefined`; `ctx.get(name)` is the probe that answers a plain value. The real
 * `dil-plugin` is started with `inject = ['tools']`, so this is a plain object
 * that mimics that gate rather than a mock of our own devising.
 */
function cordisGatedContext(options = {}) {
  const services = { tools: options.tools || { register() {} } }
  if (options.llm !== undefined) services.llm = options.llm
  if (options.repairRoute !== undefined) services.repairRoute = options.repairRoute
  const declared = new Set(['tools'])
  const ctx = {
    get(name) { return Object.hasOwn(services, name) ? services[name] : undefined },
    registered: [],
    listeners: [],
  }
  ctx.tools = services.tools
  ctx.on = (name, listener) => { ctx.listeners.push({ name, listener }); return () => {} }
  for (const name of Object.keys(services)) {
    if (declared.has(name)) continue
    Object.defineProperty(ctx, name, {
      get() { throw new Error('cannot get property "' + name + '" without inject') },
      configurable: true,
    })
  }
  return ctx
}

test('a cordis access gate does not stop the repair chain: the Host probes instead of reading', async () => {
  /* The bug this pins: `requestRepair` read `ctx.llm` directly, which cordis
   * refuses for a service the plugin did not declare in `inject`. The chain is
   * then dead in every profile, and the comment promising "no llm means no
   * repair" is a comment describing an exception instead. */
  const calls = []
  const ctx = cordisGatedContext({ llm: fakeLlm(FENCE + 'dil\n<statRow/>\n' + FENCE, calls) })
  const session = { requestContext: () => ({ provider: 'deepseek', model: 'deepseek-chat' }) }
  const answer = await requestRepair(ctx, 'please fix this', session)
  assert.equal(answer, FENCE + 'dil\n<statRow/>\n' + FENCE, 'the gated context must still answer')
  assert.equal(calls.length, 1)

  /* And a profile with no llm at all is still a null, not a throw. */
  const bare = cordisGatedContext({})
  assert.equal(await requestRepair(bare, 'hi', undefined), null)
})

test('a Host started on a gated context still repairs a soft block', async () => {
  const calls = []
  const ctx = cordisGatedContext({ llm: fakeLlm(FENCE + 'dil\n<statRow items={[]}/>\n' + FENCE, calls) })
  const session = {
    id: 'session-gated',
    requestContext: () => ({ provider: 'deepseek', model: 'deepseek-chat' }),
    snapshotEvents: () => [
      { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: replyOf('<statRoww items={[]}/>') }] } } },
      { type: 'turn/end', data: { turn: 1 } },
    ],
  }
  applyHost(ctx, { repair: 'on' })
  await ctx.listeners.find((entry) => entry.name === 'session/event').listener(session, { type: 'turn/end', data: { turn: 1 } })
  await new Promise((resolve) => setTimeout(resolve, 30))
  assert.equal(calls.length, 1, 'the repair request never reached the gated ctx.llm')
  const record = repairObserver.recent(1)[0]
  assert.equal(record.ok, true)
})

/* ---- the boundary the hard level runs into ---- */

test('a redeclaration is an evaluation error: the compiler reports nothing, so a reply cannot carry it', () => {
  /* The measured fact 16.4 rests on. \`inspectReply\` reads compileSummary, which
   * is the compiler's own diagnostics; a duplicate \`const\` in one fence survives
   * that pass untouched and only throws when the program is evaluated. The
   * assertion is here so the gap is a pinned fact rather than a story: if the
   * compiler ever learns to see it, this test tells the repair chain it can. */
  const report = inspectReply(replyOf('{@body const n = 1}\n{@body const n = 2}'))
  assert.equal(report.found, true)
  assert.deepEqual(report.blocks[0].diagnostics, [], 'the compiler saw a redeclaration it does not report')
  assert.equal(classifyReport(report).repairs.length, 0, 'with no load error nothing is hard')
})

test('the Host half never evaluates the code it inspects', () => {
  /* The tempting shortcut for the hard level is to run the compiled program in
   * the process that checks it. That would put model-written code in the Host,
   * outside the page sandbox, in a process that can read files and spawn
   * programs. The wall is the design, not an accident, so it is pinned here:
   * neither the Host module nor the repair modules may construct a function
   * from a string. */
  const sources = [hostSource(), ...repairSources()]
  for (const { file, text } of sources) {
    assert.doesNotMatch(text, /new\s+Function\s*\(/, file + ' constructs a function from source text')
    assert.doesNotMatch(text, /(^|[^.\w])eval\s*\(/, file + ' evaluates source text')
    assert.doesNotMatch(text, /node:vm|from 'vm'/, file + ' loads the vm module')
  }
})

test('a Host with no event feed keeps the checker and never throws', () => {
  const ctx = hostContext({})
  delete ctx.on
  applyHost(ctx)
  assert.equal(ctx.registered.length, 1, 'the checker must still register')
  assert.equal(ctx.registered[0].name, 'dil_check')
})

test('no route means no repair, and the card keeps the model text', async () => {
  /* \`ctx.llm\` exists but nothing names a route: the chain must give up quietly
   * rather than call an arbitrary model. */
  const ctx = hostContext({ llm: fakeLlm('never') })
  const session = {
    id: 'session-b',
    snapshotEvents: () => [
      { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: replyOf('<statRoww/>') }] } } },
      { type: 'turn/end', data: { turn: 1 } },
    ],
  }
  applyHost(ctx, { repair: 'on' })
  await ctx.listeners.find((entry) => entry.name === 'session/event').listener(session, { type: 'turn/end', data: { turn: 1 } })
  await new Promise((resolve) => setTimeout(resolve, 20))
  const record = repairObserver.recent(1)[0]
  assert.equal(record.ok, false, 'a repair succeeded with no route to ask')
})

/* ---- the switch that decides whether a turn end costs a model call ---- */

/**
 * A turn end that every other test in this file proves triggers a request.
 *
 * The point of the two tests below is the pair: the same session, the same
 * `ctx.llm`, the same turn end — and the only difference is the configuration.
 * Holding everything else fixed is what makes "off" mean the request is gone
 * rather than that the session was quiet.
 */
function repairingSession(calls) {
  return {
    id: 'session-switch',
    requestContext: () => ({ provider: 'deepseek', model: 'deepseek-chat' }),
    snapshotEvents: () => [
      { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: replyOf('<statRoww/>') }] } } },
      { type: 'turn/end', data: { turn: 1 } },
    ],
  }
}

test('the default configuration subscribes to nothing and spends no request', async () => {
  const calls = []
  const ctx = hostContext({ llm: fakeLlm(FENCE + 'dil\n<statRow/>\n' + FENCE, calls) })
  const before = repairObserver.size
  applyHost(ctx)

  assert.deepEqual(ctx.listeners.map((entry) => entry.name), ['webserver/index-inject'],
    'the default config still subscribed to the Session feed')
  assert.equal(ctx.registered.length, 1, 'the checker must register whatever the repair mode is')

  /* Even if a turn end were delivered through some other route, nothing is
   * listening; the assertion above is the mechanism, this is the consequence. */
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(calls.length, 0, 'a request was made with the chain off')
  assert.equal(repairObserver.size, before, 'the chain ran with the chain off')
})

test('repair: on wires the same turn end to exactly one request', async () => {
  const calls = []
  const ctx = hostContext({ llm: fakeLlm(FENCE + 'dil\n<statRow/>\n' + FENCE, calls) })
  const session = repairingSession(calls)
  applyHost(ctx, { repair: 'on' })
  assert.deepEqual(ctx.listeners.map((entry) => entry.name), ['webserver/index-inject', 'session/event'])
  await ctx.listeners.find((entry) => entry.name === 'session/event').listener(session, { type: 'turn/end', data: { turn: 1 } })
  await new Promise((resolve) => setTimeout(resolve, 30))
  assert.equal(calls.length, 1, 'repair: on did not reach ctx.llm')
})

test('an unknown repair mode cannot arrive through Config, and a missing one cannot enable it', () => {
  /* Config rejects the value before apply runs, so this is the second line: a
   * caller that constructs the config object by hand still gets "off". */
  const calls = []
  const ctx = hostContext({ llm: fakeLlm('x', calls) })
  applyHost(ctx, { repair: 'yes' })
  assert.deepEqual(ctx.listeners.map((entry) => entry.name), ['webserver/index-inject'])
})
