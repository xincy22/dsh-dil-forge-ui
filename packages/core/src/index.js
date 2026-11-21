/**
 * DIL — the public entry of the core package.
 *
 * Re-exports only. Every symbol below is owned by its module; this file exists
 * so a consumer names one path instead of five, and so the package `exports`
 * map has a `.` target.
 *
 * The runtime is deliberately absent: it ships from `./runtime.js`, which the
 * compiler must never need. Re-exporting it here would make every compile-only
 * surface (the CLI, the fence layer) load the runtime module as a side effect.
 *
 * @module dil-core
 */

export * from './compile.js'
export { COMPONENTS, componentNames, validateProps, catalogText, scaleTable } from './catalog.js'
export { COMPOSITE_SOURCES, buildComposites } from './composite.js'
