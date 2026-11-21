/**
 * The plugin as cordis sees it, not as the module sees it.
 *
 * Every other test in this directory imports a function and calls it. DSH does
 * not: it builds a runtime record from the plugin's exports, lets cordis
 * validate the entry config against Config, and only then calls apply. The
 * module-level tests cannot see that step, so a Config of the wrong shape
 * leaves the whole Host fiber unactivated while every test stays green - which
 * is exactly what happened:
 *
 *   dsh: warning: 1 entry did not activate
 *   dil-plugin (dil-plugin): TypeError: Cannot read properties of undefined
 *     (reading 'validate') at resolveConfig (.../cordis/lib/index.js:246:45)
 *
 * So this file mounts the Host half the way the loader does, with cordis's own
 * validation logic transcribed from its source, and asserts that apply runs and
 * that the page-injection row is registered.
 */
import assert from 'node:assert/strict'
import { stat } from 'node:fs/promises'
import test from 'node:test'

import {
  Config, DEFAULT_REPAIR, DEFAULT_STYLE, REPAIR_MODES, STYLES, CONFIG_GLOBAL, apply as applyHost, inject, name,
} from '../src/host.js'

/* ------------------------------------------------------------------ *
 * cordis, transcribed
 * ------------------------------------------------------------------ */

/**
 * The error cordis raises when a config fails validation.
 *
 * Copied from @deepseek-ai/cordis@4.1.0 lib/index.js:221-234. The message shape
 * matters: it is what a user reads in the "did not activate" warning, and it
 * calls issue.path.join('.'), so path has to be an array of keys.
 */
class ValidationError extends TypeError {
  constructor(issues) {
    super('invalid config:\n' + issues.map((issue) => {
      if (issue.path) return '  - ' + issue.message + ' (at ' + issue.path.join('.') + ')'
      return '  - ' + issue.message
    }).join('\n'))
    this.name = 'ValidationError'
    this.issues = issues
  }
}

/**
 * resolveConfig, copied from @deepseek-ai/cordis@4.1.0 lib/index.js:244-250.
 *
 * The lines that matter are verbatim:
 *
 *   if (!runtime.Config) return config
 *   const result = runtime.Config['~standard'].validate(config)
 *   if ('then' in result) throw new TypeError('Async config validation is not supported')
 *   if (result.issues) throw new ValidationError(result.issues)
 *   else return result.value
 *
 * Two consequences the plugin has to satisfy: validation is synchronous, and
 * the schema is reached through the '~standard' property rather than by calling
 * Config itself.
 */
function resolveConfig(runtime, config) {
  /* Before the fix this threw TypeError: Cannot read properties of undefined
   * (reading 'validate') - runtime.Config was a plain JSON Schema with no
   * '~standard', and the whole fiber never activated. */
  if (!runtime.Config) return config
  const result = runtime.Config['~standard'].validate(config)
  if ('then' in result) throw new TypeError('Async config validation is not supported')
  if (result.issues) throw new ValidationError(result.issues)
  return result.value
}

/**
 * The runtime record ctx.plugin() builds.
 *
 * From lib/index.js:1699-1704: the plugin's Config is read once, as a plain
 * property of the exported object, and kept on the runtime.
 */
function runtimeFor(plugin) {
  return { name: plugin.name, callback: plugin.apply, fibers: [], Config: plugin.Config }
}

/** A context that records what apply asks of it. */
function recorder() {
  const tools = []
  const listeners = []
  const context = {
    tools: { register(definition) { tools.push(definition) } },
    on(event, listener) { listeners.push({ event, listener }); return () => {} },
  }
  return {
    tools,
    listeners,
    context,
    find(event) { return listeners.filter((entry) => entry.event === event) },
  }
}

/** Mount one Host fiber: validate the config the way cordis does, then apply. */
function mount(config) {
  const runtime = runtimeFor({ name, inject, apply: applyHost, Config })
  const ctx = recorder()
  const resolved = resolveConfig(runtime, config)
  const returned = runtime.callback(ctx.context, resolved)
  return { ctx, resolved, returned }
}

/* ------------------------------------------------------------------ *
 * The schema itself
 * ------------------------------------------------------------------ */

test('Config is a Standard Schema, not a bare JSON Schema', () => {
  const standard = Config['~standard']
  assert.equal(typeof standard, 'object', 'Config has no ~standard property, so cordis cannot validate it')
  assert.notEqual(standard, null)
  /* spec 1.1.0: version is the literal 1, vendor is a free-form string. */
  assert.equal(standard.version, 1)
  assert.equal(typeof standard.vendor, 'string')
  assert.ok(standard.vendor.length > 0)
  assert.equal(typeof standard.validate, 'function')
})

test('validate fills the defaults for an absent config', () => {
  const expected = { value: { enabled: true, style: DEFAULT_STYLE, repair: DEFAULT_REPAIR } }
  assert.deepEqual(Config['~standard'].validate(undefined), expected)
  assert.deepEqual(Config['~standard'].validate(null), expected)
  assert.deepEqual(Config['~standard'].validate({}), expected)
})

test('validate keeps what it was given and reports it under value', () => {
  assert.deepEqual(Config['~standard'].validate({ style: 'glass' }), {
    value: { enabled: true, style: 'glass', repair: DEFAULT_REPAIR },
  })
  assert.deepEqual(Config['~standard'].validate({ enabled: false, style: 'neo', repair: 'on' }).value, {
    enabled: false,
    style: 'neo',
    repair: 'on',
  })
})

test('repair is a closed set that defaults to off', () => {
  /* The default is the product decision: the repaired text has no channel to the
   * page, so a request would cost a model call and change nothing. The set is
   * closed for the same reason the styles are — a misspelling must not silently
   * become a mode that spends calls. */
  assert.equal(DEFAULT_REPAIR, 'off')
  assert.deepEqual([...REPAIR_MODES], ['off', 'on'])
  for (const mode of REPAIR_MODES) {
    assert.deepEqual(Config['~standard'].validate({ repair: mode }).value.repair, mode)
  }
  const wrong = Config['~standard'].validate({ repair: 'yes' })
  assert.equal(Array.isArray(wrong.issues), true)
  assert.deepEqual(wrong.issues[0].path, ['repair'])
  assert.match(wrong.issues[0].message, /off, on/)
})

test('the page is told the style, not the repair mode', () => {
  /* The browser half has nothing to do with repairs, and the injected global is
   * read by every page render. Publishing a Host-only switch there would invite
   * the client to branch on a decision that is not its own. */
  const { ctx } = mount({ style: 'neo', repair: 'on' })
  const table = []
  ctx.find('webserver/index-inject')[0].listener(table)
  assert.deepEqual(table[0].value, { enabled: true, style: 'neo' })
})

test('validate answers issues instead of throwing on bad input', () => {
  /* cordis turns {issues} into its own ValidationError; a thrown error would
   * escape as a raw TypeError and say nothing about which field was wrong. */
  const wrongStyle = Config['~standard'].validate({ style: 'chrome' })
  assert.equal(wrongStyle.value, undefined)
  assert.equal(Array.isArray(wrongStyle.issues), true)
  assert.deepEqual(wrongStyle.issues[0].path, ['style'])
  assert.match(wrongStyle.issues[0].message, new RegExp(STYLES.join('|')))

  const wrongType = Config['~standard'].validate({ enabled: 'yes' })
  assert.equal(Array.isArray(wrongType.issues), true)
  assert.deepEqual(wrongType.issues[0].path, ['enabled'])

  const unknownField = Config['~standard'].validate({ style: 'glass', nope: 1 })
  assert.equal(Array.isArray(unknownField.issues), true)
  assert.deepEqual(unknownField.issues[0].path, ['nope'])

  const notAnObject = Config['~standard'].validate('glass')
  assert.equal(Array.isArray(notAnObject.issues), true)
  /* No path at the root: cordis renders an empty one as "(at )". */
  assert.equal(notAnObject.issues[0].path, undefined)
})

test('validate is synchronous: cordis throws on anything thenable', () => {
  /* lib/index.js:247 - if ('then' in result) throw new TypeError('Async config
   * validation is not supported'). An async validator would fail every mount. */
  for (const input of [undefined, {}, { style: 'glass' }, { style: 'chrome' }]) {
    const result = Config['~standard'].validate(input)
    assert.equal(typeof result.then, 'undefined')
  }
})

/* ------------------------------------------------------------------ *
 * The mount, which is the part the module tests could not see
 * ------------------------------------------------------------------ */

test('the Host mounts through cordis: resolveConfig, then apply, then the injection', () => {
  const { ctx, resolved } = mount({ style: 'glass' })

  assert.deepEqual(resolved, { enabled: true, style: 'glass', repair: DEFAULT_REPAIR },
    'apply was handed something other than the validated config')

  assert.equal(ctx.tools.length, 1, 'apply never registered the dil_check tool, so the fiber did not run')
  assert.equal(ctx.tools[0].name, 'dil_check')

  const injection = ctx.find('webserver/index-inject')
  assert.equal(injection.length, 1, 'apply never subscribed to webserver/index-inject')

  const table = []
  injection[0].listener(table)
  assert.equal(table.length, 1)
  assert.equal(table[0].kind, 'global')
  assert.equal(table[0].name, CONFIG_GLOBAL)
  assert.deepEqual(table[0].value, { enabled: true, style: 'glass' }, 'the configured style never reached the page')
})

test('an entry with no config mounts on the defaults', () => {
  /* The patch row in cordis.patch.yml carries no config at all, so this is the
   * shape every real installation takes. */
  const { ctx } = mount(undefined)
  assert.equal(ctx.tools.length, 1)
  const table = []
  ctx.find('webserver/index-inject')[0].listener(table)
  assert.deepEqual(table[0].value, { enabled: true, style: DEFAULT_STYLE })
})

test('a bad config fails at resolveConfig, before apply runs at all', () => {
  /* This is the trade: a misspelled style stops the plugin instead of silently
   * rendering something else. It has to fail with cordis's ValidationError and
   * name the field, not with a bare TypeError. */
  let applied = false
  const runtime = runtimeFor({
    name,
    inject,
    apply(ctx, config) { applied = true; applyHost(ctx, config) },
    Config,
  })
  assert.throws(
    () => resolveConfig(runtime, { style: 'chrome' }),
    (error) => {
      assert.equal(error.name, 'ValidationError')
      assert.match(error.message, /invalid config:/)
      assert.match(error.message, /style/)
      return true
    },
  )
  assert.equal(applied, false, 'apply ran even though the config was rejected')
})

/* ------------------------------------------------------------------ *
 * The shipped artifact, because that is what DSH imports
 * ------------------------------------------------------------------ */

/**
 * Mount lib/index.js - the file package.json's main points at - rather than the
 * source.
 *
 * The tests above prove the schema is right; this one proves the file a loader
 * actually imports carries it. The two can disagree: lib/ is a build output, and
 * a stale build ships the old Config while the source looks fixed. Skipped only
 * when nothing has been built, so a clean checkout still runs.
 */
test('the built Host bundle mounts through cordis too', async (t) => {
  const built = new URL('../lib/index.js', import.meta.url)
  try {
    await stat(built)
  } catch {
    t.skip('lib/index.js has not been built; run npm run build')
    return
  }
  const plugin = await import(built.href)

  assert.equal(plugin.name, name)
  assert.deepEqual(plugin.inject, inject)
  assert.equal(typeof plugin.Config['~standard'].validate, 'function', 'the built bundle ships a Config cordis cannot read')

  const config = resolveConfig(runtimeFor(plugin), { style: 'glass' })
  assert.deepEqual(config, { enabled: true, style: 'glass', repair: DEFAULT_REPAIR })

  const ctx = recorder()
  plugin.apply(ctx.context, config)
  assert.equal(ctx.tools.length, 1)
  assert.equal(ctx.tools[0].name, 'dil_check')
  const table = []
  ctx.find('webserver/index-inject')[0].listener(table)
  assert.deepEqual(table[0].value, { enabled: true, style: 'glass' })
})
