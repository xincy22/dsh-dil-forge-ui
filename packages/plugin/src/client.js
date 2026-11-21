/**
 * DIL - the browser half, in the module-loader form the 0.2.2 web shell expects.
 *
 * The shell evaluates a client plugin by calling
 * `window.__ModuleLoader__.load({ id, factory })` and keeps the factory's return
 * value as the plugin's exports. `require` inside the factory resolves against
 * the platform table (react, react-dom, ...).
 *
 * Everything that is not a platform module is a static import above this
 * comment, so the bundle step inlines it. Calling `require('dil-core')` inside
 * the factory would look resolved while producing a bundle that loads nothing:
 * esbuild leaves a plain `require` alone, the page's require table has no entry
 * for it, and the plugin dies on first render.
 *
 * One seat: `conversation.chat.markdown.fence`. It is an hoc slot, so the layer
 * wraps the fence's plain code block. The layer returns its own element instead
 * of `children`, which is what replaces that code block with the card.
 *
 * Three jobs, and none of them evaluates model-written code:
 *
 *   * compile the fence text (dil-core's compiler, a pure function);
 *   * hand the program to a sandboxed Worker and receive operations;
 *   * paint those operations with React, using the catalog as the only tag set.
 *
 * When the sandbox cannot start, or the program fails to load, the fence falls
 * back to `children` so a DIL bug degrades to the code block rather than to an
 * empty row.
 */
import { compileDil } from 'dil-core'
import { latestSource } from './repair/chain.js'
import { RUNNER_SOURCE } from './generated/runner-source.js'
import { createSandbox } from './sandbox.js'
import { decodeBatch, renderBatch } from './render/index.js'
import themeCss from './styles.js'

window.__ModuleLoader__.load({
  id: 'dil-plugin',
  factory: (require) => {
    const React = require('react')

    const SLOT = 'conversation.chat.markdown.fence'
    const KEY = 'dil'

    /* The visual styles this build ships. One is chosen globally, not per
     * session: the reader sees one language, and a card that silently switched
     * style between turns would read as a rendering bug. */
    const STYLES = new Set(['soft', 'neo', 'glass', 'lively'])
    const DEFAULT_STYLE = 'soft'

    /**
     * The `globalThis` key the Host half publishes the configuration under.
     *
     * Kept in step with `CONFIG_GLOBAL` in src/host.js by a test, not by an
     * import: this module is bundled for the page and the Host module is not,
     * so importing the constant would drag the Host half's Node-side repair
     * chain into the browser bundle.
     */
    const CONFIG_GLOBAL = '__DIL_PLUGIN_CONFIG__'

    let pluginStyle = DEFAULT_STYLE
    const CACHE_LIMIT = 32

    /**
     * The configuration the page was published, or an empty object.
     *
     * The shell starts a client plugin as `loader.create({ name })` with no
     * config argument, and `window.__DSH_BOOT__` rows carry no `config` field,
     * so `apply`'s second parameter is always undefined here. The value the
     * Host actually validated arrives as `globalThis[CONFIG_GLOBAL]`, injected
     * into the document head ahead of the shell — the same route DSH's own
     * client plugins use. A page served without that row (a test harness, an
     * older Host) reads `undefined`, which is not an error: every field is
     * optional and the defaults below stay in force.
     * @returns {object} the published configuration, or an empty object.
     */
    function publishedConfig() {
      let value
      try {
        value = globalThis[CONFIG_GLOBAL]
      } catch {
        /* A page that forbids property access on the global reads as unpublished. */
        return {}
      }
      return value !== null && typeof value === 'object' ? value : {}
    }

    /**
     * Where this half asks which repairs a fence has.
     *
     * A repair record lives on the Host, in the coordinator that made it, and it
     * has no way to this page: the only DSH path from a Host plugin to the
     * browser is a committed session event, and the only writer of the
     * \`ignorable\` marker that keeps such an event readable is
     * \`appendPluginRecord\`, which DSH reserves to its own experimental packages
     * (docs/profile-test.md §18 records the file and line of that restriction). An
     * event without the marker is worse than none: the persistence read path
     * refuses the whole log.
     *
     * The lookup is therefore a seam rather than a promise: the fence layer asks
     * this function for the records of one fence and renders the newest, and a
     * host that can hand them over wires it in with \`setRepairRecords\`. The
     * interface is keyed by the fence's own text on purpose: a fence is named by
     * what it says, so finding its record needs no session id and no message
     * ordinal. With nothing wired the layer renders the model's own text, which
     * is the un-repaired state and still a working card.
     *
     * The rule about which record wins is NOT here: it is \`latestSource\` in
     * src/repair/chain.js, shared with the Host, so a rollback means the same
     * thing on both sides.
     */
    let repairRecords = null

    /**
     * Wire the repair-record lookup for this page.
     * @param {null|((input: { code: string, meta: string, lang: string }) => Array<object>)} lookup
     *   returns the records attached to that fence, oldest first; it may throw.
     */
    function setRepairRecords(lookup) {
      repairRecords = typeof lookup === 'function' ? lookup : null
    }

    /**
     * The records attached to one fence.
     *
     * A throwing lookup is the same as no lookup: a fence that cannot reach its
     * repair history must still draw the card it has.
     */
    function recordsOf(owner, code) {
      if (repairRecords === null) return []
      try {
        const records = repairRecords({ code, meta: owner && owner.meta, lang: owner && owner.lang })
        return Array.isArray(records) ? records : []
      } catch {
        return []
      }
    }

    /* Compile once per distinct source. A streaming fence re-renders on every
     * chunk and the compiler is pure, so the last result is still current. */
    const compiledCache = new Map()

    function compileCached(source) {
      const text = String(source === undefined || source === null ? '' : source)
      if (compiledCache.has(text)) return compiledCache.get(text)
      const compiled = compileDil(text)
      compiledCache.set(text, compiled)
      if (compiledCache.size > CACHE_LIMIT) compiledCache.delete(compiledCache.keys().next().value)
      return compiled
    }

    /**
     * One card's state: the sandbox channel, the node map it fills, and the
     * last element tree painted from it.
     */
    function createState(onUpdate, sandbox = createSandbox) {
      const state = { nodes: new Map(), code: null, compiled: null, element: null, error: null, channel: null }

      /**
       * The resolver the decoder is handed.
       *
       * A handler travels on the wire as an id and becomes a callable only here.
       * This has to happen while the batch is decoded: a tree decoded without it
       * has `onChange` set to `undefined`, and a resolver supplied to a later paint
       * finds nothing left to resolve — every control paints and is dead.
       *
       * It closes over `state` rather than over the channel because a batch can
       * arrive while `createSandbox` is still running, before `state.channel` has
       * been assigned. Reading the channel when the interaction happens is safe in
       * that case and correct in every later one; with no channel (a page that
       * cannot start a Worker) the event is dropped rather than thrown.
       */
      const onHandler = (handler) => (...args) => {
        const channel = state.channel
        if (channel === null) return
        channel.post({ t: 'event', handler, args })
      }

      state.channel = sandbox({
        source: RUNNER_SOURCE,
        onMessage(message) {
          if (message.ok !== true) {
            // A failed program keeps the last good tree on screen: the batch is
            // dropped, the card the reader is already using stays.
            state.error = message.error === undefined ? { message: 'program failed' } : message.error
            onUpdate()
            return
          }
          if (message.firstRender === true) {
            // A new program starts a new tree, but the old element stays mounted
            // until the new paint replaces it — otherwise every streamed chunk
            // would flash the raw code block.
            const nodes = new Map()
            decodeBatch(message, nodes, { onHandler })
            state.nodes = nodes
            state.error = null
          } else {
            decodeBatch(message, state.nodes, { onHandler })
          }
          state.element = paint(state)
          onUpdate()
        },
      })
      return state
    }

    /**
     * Paint the node map as it stands.
     *
     * The batch is empty on purpose: the tree was decoded when it arrived, and
     * re-decoding it here would find handler ids that resolution has already
     * turned into functions. Handlers are therefore not this function's business
     * — `onHandler` belongs to `createState`, where the decode happens.
     *
     * The compile report and the card's own source go with it so the renderer can
     * badge the weak problems — an attribute the catalog dropped, a literal of the
     * wrong type. That badge is where a weak problem is allowed to surface: it is
     * not worth a model round trip on its own, and without it the reader would
     * never learn the card lost a property.
     */
    function paint(state) {
      const compiled = state.compiled
      return renderBatch({ ops: [], strings: [] }, {
        h: React.createElement,
        nodes: state.nodes,
        diagnostics: compiled === null || compiled === undefined ? undefined : compiled.diagnostics,
        source: state.code === null || state.code === undefined ? undefined : String(state.code),
      }).element
    }

    /**
     * Send the program for one source text to the runner.
     *
     * The previous card is deliberately left mounted: a streaming fence reloads
     * on every chunk, and clearing the tree here would replace the card with the
     * code block between each chunk and its answer.
     */
    function load(state, source) {
      const compiled = compileCached(source)
      state.code = source
      state.compiled = compiled
      if (state.channel === null) return
      state.channel.post({
        t: 'program',
        code: compiled.code,
        constants: compiled.constants,
      })
    }

    /**
     * The fence layer.
     *
     * An `hoc` slot hands the layer two separate props, not one merged bag:
     * `owner` carries the fence info `{ lang, code, streaming, meta }` and
     * `children` is the default code block. Reading `props.code` would be
     * permanently undefined, which looks exactly like an empty fence.
     *
     * The root element sets no margin: the fence's own block box already spaces
     * it among adjacent blocks, and a margin here would double it.
     * @param {object} props - `{ owner, children }`.
     */
    function FenceLayer(props) {
      // Tolerate a flattened props object too: a test or a future host may pass
      // the fence fields at the top level.
      const owner = props === undefined || props === null ? undefined : (props.owner === undefined ? props : props.owner)
      const styleName = STYLES.has(pluginStyle) ? pluginStyle : DEFAULT_STYLE
      const original = owner === undefined || owner.code === undefined ? '' : String(owner.code)
      /* The newest repair record wins; with none, this is the model's own text. */
      const code = latestSource(original, recordsOf(owner, original))
      const stateRef = React.useRef === undefined ? { current: null } : React.useRef(null)
      const setVersion = React.useState === undefined ? null : React.useState(0)[1]
      const requestRender = () => { if (typeof setVersion === 'function') setVersion((value) => value + 1) }

      if (stateRef.current === null) stateRef.current = createState(requestRender)
      const state = stateRef.current

      if (state.code !== code) load(state, code)

      const fallback = props === undefined || props.children === undefined ? null : props.children
      const element = state.element
      if (element === null || (typeof element.length === 'number' && element.length === 0)) return fallback

      return React.createElement('div', {
        // `dil-el` is the token anchor and the style switch: every rule in
        // theme.css is scoped to it, and `data-dil-style` selects an override.
        className: `dil-el dil-fence dil-style-${styleName}`,
        'data-dil-style': styleName,
        style: { display: 'block', minWidth: 0, margin: 0 },
      }, element)
    }

    /** The stylesheet the renderer's class names refer to. */
    const STYLE_ID = 'dil-plugin/theme.css'

    /**
     * Mount the stylesheet for exactly this plugin's lifetime.
     *
     * Without it every element the renderer returns carries a class name no
     * rule defines, which looks like a rendering failure rather than like a
     * missing stylesheet. `data-plugin` is the attribute the shell's module
     * system matches when it drains a replaced bundle; the disposer covers an
     * ordinary disable, which does not go through that path.
     */
    function installStyles(ctx) {
      if (typeof document === 'undefined') return
      ctx.effect(() => {
        const tag = document.createElement('style')
        tag.dataset.plugin = 'dil-plugin'
        tag.dataset.pluginCss = STYLE_ID
        tag.textContent = themeCss
        document.head.appendChild(tag)
        return () => { tag.remove() }
      }, 'dil-plugin: theme')
    }

    /** Services this plugin reads: the slot registry is the only one. */
    const inject = ['slots']

    /**
     * Read the configuration this page was published.
     *
     * `apply`'s own `config` argument is honoured as well, for a host that can
     * pass one — but in the real shell it is always undefined (see
     * `publishedConfig`). The injected global is the one that carries the
     * Host's validated value.
     *
     * An unknown style name is not an error: it means the page and the Host
     * disagree about the accepted set, and the honest response is the default
     * rather than a card with no matching rules.
     * @param {object} [config] - the argument handed to `apply`, if any.
     */
    function adoptConfig(config) {
      const source = config !== undefined && config !== null && typeof config === 'object'
        ? config : publishedConfig()
      if (typeof source.style === 'string' && STYLES.has(source.style)) pluginStyle = source.style
      return source
    }

    /**
     * Register the fence layer.
     *
     * @param {object} ctx - client root context.
     * @param {object} [config] - the plugin's global configuration. `style`
     *   picks the visual language; `enabled` is the single on/off switch.
     */
    function apply(ctx, config) {
      const effective = adoptConfig(config)
      if (effective.enabled === false) return
      installStyles(ctx)
      ctx.slots.inject(SLOT, () => ctx.slots.register({
        name: SLOT,
        key: KEY,
        id: 'dil-plugin/fence',
      }, FenceLayer))
    }

    return {
      inject, apply, FenceLayer, compileCached, setRepairRecords, adoptConfig, publishedConfig,
      /* Exposed for the tests that need the exact timing of the first batch: the
       * factory lets one deliver a batch synchronously, from inside the boot.
       * Production code reaches this function through `FenceLayer` alone. */
      createState, SLOT, KEY, CONFIG_GLOBAL,
    }
  },
})
