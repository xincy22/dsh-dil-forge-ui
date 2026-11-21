# DIL

A dynamic interface language for generative UI: the model writes a document, a host compiles it, a sandboxed runtime turns it into operations, and the host draws those operations with its own components.

DIL is the language ChatGPT's Intelligent UI writes internally (`model_dil_v2`). There is no public specification for it, so this repository keeps its own: `spec/` is the single source of truth, and every implementation below is held to it by fixtures.

## Layout

| Path | What it is |
| --- | --- |
| `spec/` | The specification: `syntax.md`, `latex.md`, the generated `components.json`, and fixtures that pin behaviour |
| `packages/core` | The compiler, component catalog, operation wire, and sandboxed runtime |
| `packages/cli` | `dil`: check, render, spec, fixtures |
| `packages/plugin` | The DSH plugin: renders ```dil fences in the reply, plus a read-only checker |

`spec/components.json` is generated (`npm run spec`), never edited by hand; a test fails if it drifts from `catalog.js`.

Two front ends, one core. The CLI and the plugin do not import each other; both import `dil-core`.

## Three layers

```
compile(source)  ->  { code, constants, diagnostics, fallbackMarkdown, stats }
createDilRuntime  ->  loadProgram -> operations  ->  a host draws them
```

- **Compile** is a pure function. No Node builtins, no DOM, no `eval`. It accepts an unfinished document, because a reply streams.
- **Runtime** evaluates the program with `new Function` in a **Blob Worker**, after the lockdown removes network, timers, messaging and dynamic evaluation from that global. Hook state lives in absolute-keyed slots, so it survives every recompilation.
- **Host** owns the components, the tokens, and the drawing. Core names a token; a host decides what it is worth. It never evaluates the program itself.

The boundary is the point: the page receives an operation stream (integers plus one string table), never model-written code, and handlers travel only as `fn#N`.

That split is why the same core can draw in a browser, in a static HTML file, and in a terminal: the operation stream is plain data.

## Install

```sh
npm install          # links the three workspace packages
npm run build        # bundles the plugin halves into packages/plugin/lib
npm run verify       # all three suites plus the fixture set
```

The plugin's client half must be bundled: it imports `dil-core` statically, and a
`require` inside the module-loader factory would survive bundling as a dangling
lookup the page cannot resolve. `packages/plugin/test/built.test.mjs` evaluates
the built bundle in a loader table holding only platform modules, so that
failure mode is caught rather than shipped.

## CLI

```sh
node packages/cli/src/main.js check spec/fixtures/state.dil
node packages/cli/src/main.js render spec/fixtures/state.dil --out dist/state.html
node packages/cli/src/main.js fixtures --dir spec/fixtures
node packages/cli/src/main.js spec
```

`check` exits 0 when the document compiles without diagnostics, 1 when it does not, 2 on a usage error. `fixtures` compares each `.dil` against its `.json` expectation and exits non-zero on drift.

## Plugin

The browser half registers one `conversation.chat.markdown.fence` layer under the key `dil`, so a fence in the assistant's reply is rendered in place. The fence body is the reply's own text, never a tool argument, so a LaTeX formula arrives with its backslashes untouched — the model writes markdown, not an escaped JSON string.

The host half registers `dil_check`: it takes no source argument, reads the latest assistant reply from the Session, compiles the ```dil fences it finds, and reports diagnostics. Read-only, and it never edits the reply.

See `packages/plugin/README.md` for the build and install steps.

## A picture of a card

[docs/plugin-preview.png](docs/plugin-preview.png) is [docs/demo.dil](docs/demo.dil) rendered through the plugin's own runner, operation stream and renderer, then screenshotted. Rebuild it with `npm run preview` after `npm run build`.

Four things differ from a real card, and they are the reason the image is evidence rather than a promise: the preview typesets TeX itself instead of leaving it to the host, the `--dsw-*` theme variables fall back to ordinary colours, nothing is interactive, and it draws the finished document rather than the streamed prefixes.

## The LaTeX rule

Inline `\(…\)`, display `\[…\]`, and a `<math value={…}/>` component. A dollar sign is ordinary text — native DIL renders `${price}` as `$29`, and treating `$…$` as a delimiter would break every price in a card.

One constraint is load-bearing: **the delimiters are matched before the Markdown escape table**. A prose escape applies to a small punctuation set only; `\frac`, `\lambda` and `\cdot` keep their backslash. Escaping every following character, the way a plain Markdown parser does, destroys a formula before any renderer sees it.

## Tests

```sh
node --test "packages/core/test/*.test.mjs"    # 14
node --test "packages/cli/test/*.test.mjs"     # 18
node --test "packages/plugin/test/*.test.mjs"  # 11
```