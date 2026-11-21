/**
 * DIL — the repair chain, as one import.
 *
 * The Host half owns the trigger and the model call; the client half owns which
 * version of a fence it draws. Both read the same policy, the same dedupe key
 * and the same "latest record wins" rule from here, because a fence that is
 * repaired on one side and stale on the other is the failure this module exists
 * to prevent.
 *
 * @module dil-plugin/repair
 */
export {
  MAX_ATTEMPTS, EXPIRY_MS, buildRepairPrompt, createRepairLog, dedupeKey, describeCode,
  fenceFromResponse, latestSource, planRepair, recordPatch, recordsFor,
} from './chain.js'
export { collectFences } from './fences.js'
export {
  LEVELS, HARD_CODES, SOFT_CODES, WEAK_CODES, classifyBlock, classifyReport, codesOfBlock, levelOf, repairCodes,
} from './levels.js'
export { RING_LIMIT, createRepairObserver } from './observer.js'
export {
  FENCE_RECORD_LIMIT, SESSION_FENCE_LIMIT, SESSION_LIMIT, createRepairCoordinator,
} from './coordinator.js'
export { sha256 } from './sha256.js'
