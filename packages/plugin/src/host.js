/**
 * DIL - the host half of the plugin.
 *
 * Two jobs, both read-only:
 *
 *   * take the reply text out of the live Session, so the model never has to
 *     pass DIL back through a tool argument and escape it;
 *   * hand that text to dil-core's compileDil and report what the compiler kept,
 *     cut and complained about.
 *
 * The compiler is core's, not a second copy here: a host that re-implemented it
 * would let the fence and the checker disagree about what a document means.
 *
 * The Session log is the only source of truth (plugin practices), so the text
 * comes from the durable assistant/message event and never from a cache.
 */
import { compileDil, compileSummary } from 'dil-core'
import { collectFences as collectFencesFrom } from './repair/fences.js'
import { createRepairCoordinator } from './repair/coordinator.js'
import { createRepairObserver } from './repair/observer.js'
import { createRepairTrigger, lastAssistantOfTurn } from './repair/trigger.js'

export const name = 'dil-plugin'

/**
 * The tool registry is the only service this half needs.
 *
 * `llm` is deliberately NOT declared here. cordis refuses a property read for a
 * service a plugin did not declare in `inject` — `cannot get property "llm"
 * without inject` — and declaring it would gate the whole fiber on a model
 * route: on a profile with no route the checker, the theme config and the page
 * registration would all be parked, which is the opposite of the design. The
 * repair chain is an optional capability, so it probes with `ctx.get(name)`
 * (see `optionalService`) and degrades to "no repair" instead.
 */
export const inject = ['tools']

/**
 * The visual styles this build ships.
 *
 * Named here rather than in the browser half because the settings form is a
 * Host concern: the client reads the value from its own config, and both must
 * agree on the accepted set or a saved style would silently fall back.
 *
 * The names follow the design lineage rather than a numbering: soft is evolved
 * soft-UI, neo the tactile neumorphic variant, glass the liquid-glass surface
 * treatment, lively soft-UI plus entrance motion.
 */
export const STYLES = Object.freeze(['neo'])

/** The style used when the configuration names none this build ships. */
export const DEFAULT_STYLE = 'neo'

/**
 * Whether the repair chain may spend a model call on a block that did not render.
 *
 * `off` is the default, and it is a product decision rather than a cautious
 * default: the fixed text is produced in this process and has no way back to the
 * page, so every request buys a model call and changes nothing the reader sees.
 * docs/profile-test.md §18 records what closes that path and what a host would
 * have to own before `on` is worth switching on.
 */
export const REPAIR_MODES = Object.freeze(['off', 'on'])

/** The repair mode used when the configuration names none. */
export const DEFAULT_REPAIR = 'off'

/**
 * The `globalThis` key this plugin's configuration is published under.
 *
 * The browser half is started by `loader.create({ name })` with no config
 * argument — `dsh-client-modules` never forwards one, and a boot row in
 * `window.__DSH_BOOT__` carries `id/url/rev/inject/immediately/external` and
 * nothing else — so the `config` this half receives cannot reach the page any
 * other way. DSH's own client plugins solve it identically: each pushes a
 * `{ kind: 'global' }` row onto the web server's index-injection table, which
 * `dsh-host-webserver` renders as
 * `<script>globalThis[NAME] = VALUE</script>` in the page's head, ahead of the
 * shell. The pattern is public, not built-in-only: `dsh-client-shortcuts` and
 * `dsh-client-ui-sidebar-documentpreview` do exactly this and declare no
 * special `inject`.
 *
 * The name is namespaced under DIL rather than `__DSH_*`: that prefix belongs
 * to DSH's own plugins, and a third-party row squatting it could collide with a
 * future built-in.
 */
export const CONFIG_GLOBAL = '__DIL_PLUGIN_CONFIG__'

/**
 * The configuration as the page will read it.
 *
 * Only the two fields the browser half acts on are published, already resolved
 * against the schema defaults, so the page never re-implements the accepted set
 * or the default. The value carries no functions and no session state, so one
 * row answers every page render.
 * @param {object} [config] - the validated plugin configuration.
 * @returns {{ enabled: boolean, style: string }} what the client should apply.
 */
export function publishedConfig(config) {
  const given = config !== null && typeof config === 'object' ? config : {}
  const style = STYLES.includes(given.style) ? given.style : DEFAULT_STYLE
  return { enabled: given.enabled !== false, style }
}

/** The fields the settings form asks for, in one place. */
const CONFIG_FIELDS = [
  {
    name: 'enabled',
    type: 'boolean',
    default: true,
    description: 'Render dil fences as cards. Off leaves them as code blocks.',
  },
  {
    name: 'repair',
    type: 'string',
    values: [...REPAIR_MODES],
    default: DEFAULT_REPAIR,
    description: 'Ask the model to re-settle a DIL block that did not render. Off by default and '
      + 'not yet useful to leave on: the repaired text has no way back to the page, so each failed '
      + 'fence costs one auxiliary model call and the reader still sees the degraded card. Turn it on '
      + 'only while the delivery path is being built (docs/profile-test.md §18).',
  },
]

/**
 * The same two fields as plain JSON Schema.
 *
 * This is documentation, and a fallback for any consumer that understands JSON
 * Schema. It is not what activates the plugin: DSH's own config-schema
 * collection accepts native Schemastery only and reports every other shape as
 * `unsupported`, so this object was never read there either. cordis reads
 * `Config['~standard']` below, and nothing else.
 */
const CONFIG_JSON_SCHEMA = {
  type: 'object',
  properties: Object.fromEntries(CONFIG_FIELDS.map((field) => [field.name, field.type === 'string'
    ? { type: 'string', enum: [...field.values], default: field.default, description: field.description }
    : { type: field.type, default: field.default, description: field.description }])),
  additionalProperties: false,
}

/**
 * One issue in the shape cordis reads: a message, and the path it happened at.
 *
 * The path is omitted at the root, because cordis renders it with
 * `path.join('.')` and an empty array would print "(at )".
 */
function issue(message, path) {
  return path === undefined ? { message } : { message, path }
}

/**
 * Validate one entry config against CONFIG_FIELDS.
 *
 * The defaults are filled in, so a row that names nothing is the same object as
 * an unconfigured one; a wrong value produces an issue naming the field instead
 * of falling back, because a misspelled style that silently became `soft` is
 * indistinguishable from a style that never shipped. Unknown keys are rejected
 * for the same reason, and because the schema this replaces already declared
 * `additionalProperties: false`. Schemastery - what DSH's own plugins use - lets
 * unknown keys through, so this is deliberately the stricter of the two.
 *
 * Always synchronous - see the `~standard` property below for why that is a
 * requirement rather than a preference.
 */
function validateConfig(value) {
  if (value === undefined || value === null) value = {}
  if (typeof value !== 'object' || Array.isArray(value)) {
    return { issues: [issue('expected an object, got ' + (Array.isArray(value) ? 'an array' : typeof value))] }
  }
  const known = new Set([...CONFIG_FIELDS.map((field) => field.name), 'style'])
  const issues = []
  const out = {}
  for (const key of Object.keys(value)) {
    if (!known.has(key)) issues.push(issue('unknown config key "' + key + '"', [key]))
  }
  /* `style` is deprecated: old saved configs stay valid and normalize to the
   * one shipped material, so an existing host fiber is not invalidated. */
  out.style = DEFAULT_STYLE
  for (const field of CONFIG_FIELDS) {
    const given = value[field.name]
    if (given === undefined) {
      out[field.name] = field.default
      continue
    }
    if (field.type === 'boolean' && typeof given !== 'boolean') {
      issues.push(issue('expected a boolean for "' + field.name + '", got ' + typeof given, [field.name]))
      continue
    }
    if (field.type === 'string' && typeof given !== 'string') {
      issues.push(issue('expected a string for "' + field.name + '", got ' + typeof given, [field.name]))
      continue
    }
    if (field.type === 'string' && !field.values.includes(given)) {
      issues.push(issue('expected one of ' + field.values.join(', ') + ' for "' + field.name + '", got "' + given + '"', [field.name]))
      continue
    }
    out[field.name] = given
  }
  return issues.length === 0 ? { value: out } : { issues }
}

/**
 * The plugin's global configuration, as a Standard Schema.
 *
 * cordis does not read a JSON Schema here. `resolveConfig`
 * (`@deepseek-ai/cordis@4.1.0` `lib/index.js:244-250`) reaches for one property
 * and nothing else:
 *
 *     if (!runtime.Config) return config
 *     const result = runtime.Config['~standard'].validate(config)
 *     if ('then' in result) throw new TypeError('Async config validation is not supported')
 *     if (result.issues) throw new ValidationError(result.issues)
 *     else return result.value
 *
 * So the property is the contract, `validate` must be synchronous, success is
 * `{ value }` and failure is `{ issues }` - each issue carrying `message` and a
 * `path` array, because ValidationError renders it with `path.join('.')`. A plain
 * JSON Schema object satisfies none of that: `Config['~standard']` was
 * `undefined`, `validate` threw, and the fiber never activated - `apply` never
 * ran, so neither the tool nor the page injection registered.
 *
 * The fields are declared once, in CONFIG_FIELDS, and the JSON Schema above is
 * derived from them rather than maintained beside them. One hand-written
 * validator over two fields beats a schema library dependency: the plugin is
 * imported by DSH's loader, and every added runtime dependency is one more
 * specifier that has to resolve there.
 */
export const Config = {
  ...CONFIG_JSON_SCHEMA,
  /** Standard Schema 1.1.0 (`@standard-schema/spec` `dist/index.d.ts:29-56`). */
  '~standard': {
    version: 1,
    vendor: 'dil',
    validate(value) {
      return validateConfig(value)
    },
  },
}

/**
 * The fences one reply carries, in order.
 *
 * Unclosed fences are kept: a reply interrupted mid-stream still has a fence
 * whose body is everything after the opener, and the compiler is built to
 * accept an unfinished document.
 * @param {string} text - the assistant reply.
 * @param {string} [lang] - language to collect; defaults to 'dil'.
 * @returns {Array<{ lang: string, meta: string, code: string, closed: boolean }>}
 */
export function collectFences(text, lang = 'dil') {
  return collectFencesFrom(text, lang)
}

/**
 * The durable event log of one Session, newest last.
 *
 * snapshotEvents is the supported read; eventAt is deprecated in this DSH
 * version ("new calls are prohibited"). The fallback stays here, in one place,
 * because a Host that still ships the older Session shape must keep working,
 * and a second copy elsewhere would drift from this one.
 * @param {object} session - the live Session.
 * @returns {Array<object>} frozen events in append order.
 */
export function sessionEvents(session) {
  if (session === undefined || session === null) return []
  if (typeof session.snapshotEvents === 'function') {
    const events = session.snapshotEvents()
    return Array.isArray(events) ? events : []
  }
  const nodes = session.surface === undefined ? undefined : session.surface.nodes
  if (nodes === undefined || nodes === null) return []
  const out = []
  for (const seq of nodes) {
    const event = session.eventAt(seq)
    if (event !== undefined) out.push(event)
  }
  return out
}

/** The last assistant text in a Session, or undefined before any reply. */
export function latestReply(session) {
  const events = sessionEvents(session)
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event === undefined || event.type !== 'assistant/message') continue
    const content = event.data === undefined || event.data.message === undefined
      ? undefined : event.data.message.content
    /* The position in the snapshot is the only ordering this side needs; the
     * event's own seq is not part of the contract the caller depends on. */
    return { index, turn: event.data.turn, text: textOf(content) }
  }
  return undefined
}

/** Join the text blocks of a message; non-text blocks are not prose. */
function textOf(content) {
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (block === null || block === undefined) continue
    if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join('\n')
}

/**
 * Compile every DIL fence in one reply, one at a time.
 *
 * Each fence is its own card with its own runtime, so each is its own document:
 * two cards may both declare `const [n, setN] = DIL.useState(...)` and both are
 * legal. Joining the fences into one document instead would make those two
 * declarations a redeclaration, and the load would throw "Identifier 'n' has
 * already been declared" — a report that passes while the card cannot run.
 *
 * Per-fence reporting also answers the question a model actually asks: which of
 * these blocks is wrong, not what is wrong with all of them together.
 *
 * @param {string} text - the assistant reply.
 * @returns an inspection report a tool result can carry.
 */
export function inspectReply(text) {
  const fences = collectFences(text)
  if (fences.length === 0) {
    return {
      found: false,
      fences: 0,
      blocks: [],
      components: [],
      unknownComponents: [],
      diagnostics: [],
      stats: { nodes: 0, constants: 0, statements: 0, expressions: 0, math: 0, bytes: 0 },
      fallback: '',
      notes: ['no ```dil fence in the latest assistant reply'],
    }
  }

  const blocks = []
  const components = new Set()
  const unknown = new Set()
  const totals = { nodes: 0, constants: 0, statements: 0, expressions: 0, math: 0, bytes: 0 }
  const notes = []

  for (const [index, fence] of fences.entries()) {
    const summary = compileSummary(fence.code)
    for (const name of summary.components) components.add(name)
    for (const name of summary.unknownComponents) unknown.add(name)
    for (const key of Object.keys(totals)) totals[key] += summary.stats[key] === undefined ? 0 : summary.stats[key]
    for (const diagnostic of summary.diagnostics) {
      notes.push('fence ' + (index + 1) + ': ' + describeDiagnostic(diagnostic))
    }
    if (!fence.closed) notes.push('fence ' + (index + 1) + ' is still open (reply may be streaming)')
    blocks.push({
      index,
      closed: fence.closed,
      components: summary.components,
      unknownComponents: summary.unknownComponents,
      diagnostics: summary.diagnostics,
      stats: summary.stats,
      fallback: summary.fallbackMarkdown,
    })
  }

  return {
    found: true,
    fences: fences.length,
    blocks,
    components: [...components].sort(),
    unknownComponents: [...unknown].sort(),
    diagnostics: blocks.flatMap((block) => block.diagnostics),
    stats: totals,
    fallback: blocks.map((block) => block.fallback).join('\n\n'),
    notes,
  }
}

/** One diagnostic as a greppable line; the same shape the CLI prints. */
export function describeDiagnostic(diagnostic) {
  const fields = Object.keys(diagnostic === undefined || diagnostic === null ? {} : diagnostic)
    .filter((key) => key !== 'code')
    .map((key) => {
      const value = diagnostic[key]
      const printed = typeof value === 'string' && !/\s/.test(value) ? value : JSON.stringify(value)
      return key + '=' + printed
    })
  return [diagnostic === undefined || diagnostic === null ? 'diagnostic' : diagnostic.code].concat(fields).join(' ')
}

/**
 * The text a model reads back from the tool.
 *
 * One line per fence, because the fences are independent documents: a clean
 * summary hides which one is broken, and a model fixing the wrong card wastes
 * the turn.
 */
export function reportLine(report) {
  if (report.found !== true) return 'dil: ' + report.notes[0]
  const blocks = report.blocks === undefined || report.blocks.length === 0
    ? [{ index: 0, closed: true, diagnostics: [], stats: report.stats, unknownComponents: report.unknownComponents }]
    : report.blocks
  const lines = []
  for (const block of blocks) {
    const stats = block.stats === undefined ? { nodes: 0, statements: 0, math: 0 } : block.stats
    const problems = block.diagnostics.length === 0
      ? 'clean'
      : block.diagnostics.length + ' diagnostic(s): ' + block.diagnostics.map((d) => d.code).join(', ')
    const unknown = block.unknownComponents.length === 0 ? '' : ', unknown: ' + block.unknownComponents.join(', ')
    const open = block.closed === false ? ' (still open)' : ''
    lines.push('fence ' + (block.index + 1) + open + ': ' + stats.nodes + ' nodes, ' + (stats.statements || 0)
      + ' statements, ' + (stats.math || 0) + ' math, ' + problems + unknown)
  }
  return 'dil: ' + report.fences + ' fence(s)\n' + lines.join('\n')
}

/* ------------------------------------------------------------------ *
 * The repair chain
 * ------------------------------------------------------------------ */

/**
 * One service, read the way an optional dependency is read on cordis.
 *
 * `ctx.llm` throws for a service the plugin did not declare in `inject`, so the
 * chain cannot read it as a property: the comment promising "no llm means no
 * repair" would describe an exception instead of a value. `ctx.get(name)` is
 * cordis's own probe and answers `undefined` when nothing provides the service,
 * which is exactly the "optional capability" this chain needs. A plain object
 * context (a test harness, an older host) has no `get`; the guarded property
 * read keeps that working and still swallows a gate that throws.
 * @param {object} ctx - host context.
 * @param {string} name - service name.
 * @returns {*} the service, or undefined when this host has none.
 */
export function optionalService(ctx, name) {
  if (ctx === undefined || ctx === null) return undefined
  if (typeof ctx.get === 'function') {
    try { return ctx.get(name) } catch { return undefined }
  }
  try { return ctx[name] } catch { return undefined }
}

/** The process-wide record of repair attempts, bounded by ./repair/observer.js. */
export const repairObserver = createRepairObserver()

/**
 * Ask the model to settle one reply's DIL wording.
 *
 * One auxiliary request, framed as the reader's own follow-up turn: the model
 * sees only that answer and the renderer's complaints, never the earlier
 * conversation. The spec is explicit about that boundary — with the whole
 * conversation the model starts guessing at older intent and rewrites things
 * nobody asked about.
 *
 * The route is the one the reply itself was written with: the Session records it
 * per request, so a repair is answered by the same model rather than by a
 * configured default that may not exist on this profile. When the Session
 * cannot report a route, `ctx.repairRoute` is the fallback.
 * @param {object} ctx - host context; `llm` is optional.
 * @param {string} prompt - the request body from ./repair/chain.js.
 * @param {object} [session] - the live Session the reply came from, for its route.
 * @returns {Promise<string|null>} the model's text, or null when it cannot be asked.
 */
export async function requestRepair(ctx, prompt, session) {
  const llm = optionalService(ctx, 'llm')
  if (llm === undefined || llm === null || typeof llm.prepareCall !== 'function') return null
  const route = repairRouteOf(ctx, session)
  if (route === undefined || route === null) return null
  const call = await llm.prepareCall({ provider: route.provider, model: route.model }, undefined)
  const options = {
    ...call.config,
    messages: [{
      role: 'user',
      content: [{ type: 'text', text: prompt }],
      source: { kind: 'user' },
    }],
    system: '你正在修正一段 AI 界面的渲染写法。只按要求的格式输出，不要解释。',
  }
  /* The chunk vocabulary is dsh-llm's: text arrives as `text-delta` runs and the
   * completed block is echoed by `block-end`. Reading the deltas directly keeps
   * this half free of the assembler type while still being lossless for text,
   * which is all a repair answer carries. */
  const parts = []
  for await (const chunk of call.stream(options)) {
    if (chunk === null || chunk === undefined) continue
    if (chunk.type === 'text-delta' && typeof chunk.text === 'string') parts.push(chunk.text)
  }
  return parts.join('')
}

/**
 * The provider and model a repair should be asked of.
 *
 * The Session's own request context is the accurate answer — it names the route
 * that produced the reply — so it is read first. Everything here is optional:
 * a Session without the accessor, or a host without a configured fallback,
 * simply means no repair is attempted, never a failed one.
 */
export function repairRouteOf(ctx, session) {
  if (session !== undefined && session !== null && typeof session.requestContext === 'function') {
    const context = session.requestContext()
    if (context !== undefined && context !== null) {
      if (typeof context.provider === 'string' && typeof context.model === 'string') {
        return { provider: context.provider, model: context.model }
      }
    }
  }
  const configured = optionalService(ctx, 'repairRoute')
  const route = typeof configured === 'function' ? configured() : configured
  if (route === undefined || route === null) return undefined
  return typeof route.provider === 'string' && typeof route.model === 'string' ? route : undefined
}

/**
 * The repair chain for one host: the coordinator, and the trigger that feeds it.
 * @param {object} ctx - host context; `llm` is optional.
 * @returns {{ coordinator: object, trigger: object }}
 */
export function createRepair(ctx) {
  const coordinator = createRepairCoordinator({
    observer: repairObserver,
    request: async (input) => {
      const text = await requestRepair(ctx, input.prompt, input.session)
      if (text === null) throw new Error('dil-plugin: no model route is available for a repair request')
      return text
    },
  })
  const trigger = createRepairTrigger({
    coordinator,
    inspectReply,
    latestReplyOfTurn: (session, turn) => lastAssistantOfTurn(sessionEvents(session), turn),
    isBusy: (session) => {
      const events = sessionEvents(session)
      const last = events.length === 0 ? undefined : events[events.length - 1]
      /* A session whose last event is not a turn end is still working: the
       * spec says a repair waits rather than competing with the next turn. */
      return last !== undefined && last.type !== 'turn/end'
    },
    onError: (error) => {
      repairObserver.record({ sessionId: 'unknown', ok: false, error: String(error) })
    },
  })
  return { coordinator, trigger }
}

/**
 * Publish this plugin's configuration for the browser half.
 *
 * One row on the web server's index-injection table, which the page receives as
 * `<script>globalThis.__DIL_PLUGIN_CONFIG__ = {...}</script>` in its head. The
 * row is pushed fresh at every render, so a reloaded plugin publishes its
 * current configuration rather than the one it was booted with.
 *
 * A host without a web server (a test harness, a headless profile) has nothing
 * to inject into; the client then reads the constant as absent and keeps its
 * own default. That is the same page it would have got with no row at all, so
 * the listener is simply not useful there — never an error.
 * @param {object} ctx - host context.
 * @param {object} [config] - the validated plugin configuration.
 */
export function publishConfig(ctx, config) {
  if (ctx === undefined || ctx === null || typeof ctx.on !== 'function') return
  const value = publishedConfig(config)
  ctx.on('webserver/index-inject', (table) => {
    table.push({ kind: 'global', name: CONFIG_GLOBAL, value })
  })
}

/**
 * Register the read-only inspection tool, and — when the configuration asks for
 * it and the host offers a Session event feed — the repair chain that runs after
 * a turn ends.
 *
 * The tool takes no DIL argument on purpose: were it to accept source, the
 * model would have to copy a fence into a JSON string and escape it, and a
 * broken escape would read as a broken document. The tool reads the reply.
 *
 * The repair chain is off unless `repair: 'on'`. Off is not a cautious default:
 * a repair produces a fixed card in this process and has no channel to the page,
 * so every request costs one auxiliary model call and leaves the reader with the
 * same degraded card. The chain keeps its tests and its `on` mode because the
 * missing piece is a transport, not the logic — see docs/profile-test.md §18 for
 * what exactly is missing and why no supported channel exists today.
 * @param {object} ctx - host context carrying the tool registry, and optionally
 *   `on` (the Cordis event feed) plus `llm` and `repairRoute` for repairs.
 * @param {object} [config] - the validated global configuration. Its `style`
 *   is what the browser half reads; this half only forwards it. `repair` decides
 *   whether the chain is wired at all.
 */
export function apply(ctx, config) {
  publishConfig(ctx, config)
  ctx.tools.register({
    name: 'dil_check',
    description: 'Compile the DIL fenced blocks in your latest reply with dil-core and report what the compiler '
      + 'kept, dropped and complained about. Read-only: it takes no source argument and never edits the reply. '
      + 'Writing contract: keep headings, prose, lists and quotes as native Markdown; use a DIL fence only for '
      + 'charts, timelines, carousels, calculators, architecture diagrams or stateful interaction. Each fence has '
      + 'one root element, declares {@body} state before use, shares no names with other fences, and is checked '
      + 'here after writing. Run it after each block.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: {
      schema: {
        type: 'object',
        properties: {
          found: { type: 'boolean' },
          fences: { type: 'number' },
          blocks: { type: 'array', items: { type: 'object' } },
          components: { type: 'array', items: { type: 'string' } },
          unknownComponents: { type: 'array', items: { type: 'string' } },
          diagnostics: { type: 'array', items: { type: 'object' } },
          stats: { type: 'object' },
          fallback: { type: 'string' },
          notes: { type: 'array', items: { type: 'string' } },
        },
        required: ['found', 'fences'],
      },
      render: (_args, value) => [{ type: 'text', text: reportLine(value) }],
    },
    async execute(_args, exec) {
      const session = exec === undefined || exec.agent === undefined ? undefined : exec.agent.session
      const reply = latestReply(session)
      if (reply === undefined) {
        return {
          found: false,
          fences: 0,
          blocks: [],
          components: [],
          unknownComponents: [],
          diagnostics: [],
          stats: { nodes: 0, constants: 0, statements: 0, expressions: 0, math: 0, bytes: 0 },
          fallback: '',
          notes: ['this Session has no assistant reply yet'],
        }
      }
      return inspectReply(reply.text)
    },
  })

  /* Off is the default and it returns here, before the chain exists: no trigger,
   * no `session/event` subscription, and therefore no request. A profile that
   * never names `repair` pays nothing for a capability it cannot observe. */
  const effective = config !== undefined && config !== null && typeof config === 'object' ? config : {}
  if (effective.repair !== 'on') return undefined

  /* On, but a host with no event feed (a test harness, a profile without
   * sessions) still keeps the read-only checker and nothing else. */
  const chain = createRepair(ctx)
  if (typeof ctx.on !== 'function') return chain
  ctx.on('session/event', (_session, event) => {
    chain.trigger.onEvent(_session, event).then(() => chain.trigger.flush(_session), () => {})
  })
  return chain
}

/* compileDil travels with this module so a consumer of the Host half does not
 * have to import dil-core twice; it is the same symbol the checker uses. */
export { compileDil }

/* The repair chain's pieces travel with the Host half too: a host that wants its
 * own trigger, or a test that wants the policy without the plumbing, imports
 * them from here rather than reaching into ./repair/. */
export {
  MAX_ATTEMPTS, buildRepairPrompt, classifyReport, latestSource, planRepair, dedupeKey,
} from './repair/index.js'
