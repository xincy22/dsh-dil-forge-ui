/**
 * DIL - the Host entry.
 *
 * The plugin ships two halves that never import each other: this Host module
 * registers the read-only inspection tool, and exports['./client'] carries the
 * fence layer the browser loads. Neither imports the CLI and neither shells out;
 * both reach the compiler through dil-core's package entry.
 *
 * `name` and `inject` are the shape the Cordis loader reads: `inject` lists the
 * services that must exist before `apply` runs, so a profile without a tool
 * registry leaves this row inactive instead of throwing.
 */
export { name, inject, apply, Config, STYLES } from './host.js'

/* Re-exported so the Host half is one import for a consumer that wants the
 * same fence collection the browser uses. */
export { collectFences, inspectReply, latestReply } from './host.js'