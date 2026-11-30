/**
 * DIL — the composite components.
 *
 * Four catalog entries are written in DIL and shipped prebuilt, the way native
 * ChatGPT ships its image and product components: their body compiles once, at
 * load time, into a function expression that the sandbox instantiates with its
 * own `__dil` and `DIL`. A composite therefore renders through the same jsx
 * factory and the same hook slots as a card the model wrote itself.
 *
 * A composite must stay pure. Every instance of a composite shares one hook
 * slot, so state belongs to the card that renders it, never to the body here.
 *
 * Runtime-neutral like the rest of core: no Node builtins, no DOM.
 *
 * @module dil-core/composite
 */

import { compileComposite } from './emit/composite.js'
import { componentPropNames } from './catalog/index.js'

/**
 * Captured at load: `new Function` is the only way to turn compiled source into
 * a callable, and a host that hardens globals later must not take it away from
 * this module.
 */
const Instantiate = Function

/** The prebuilt DIL bodies, keyed by catalog name. */
export const COMPOSITE_SOURCES = Object.freeze({
  statRow: source(`
    {@body const tiles = Array.isArray(items) ? items.filter((tile) => tile !== null && tile !== undefined) : []}
    {@body const tracks = Number(columns) > 0 ? Math.min(Number(columns), 4) : Math.max(1, Math.min(tiles.length, 4))}
    <grid columns={tracks} gap={2}>
      {tiles.map((tile, index) => DIL.h("stat", {
        key: String(index),
        label: tile.label,
        value: tile.value,
        unit: tile.unit,
        delta: tile.delta,
        trend: tile.trend,
        tone: tile.tone,
        help: tile.help,
        size: tile.size,
        variant: tile.variant !== undefined ? tile.variant : variant,
      }))}
    </grid>
  `),

  pricingCard: source(`
    {@body const planFeatures = Array.isArray(features) ? features : []}
    <card padding={4} gap={3} tone={featured ? "brand" : "neutral"}>
      <row align="center" justify="between" gap={2}>
        <title size="lg">{name}</title>
        {featured ? DIL.h("badge", { tone: "brand", variant: "solid", dot: true }, ["Recommended"]) : null}
      </row>
      <row align="end" gap={1}>
        <text size="2xl" weight="semibold">{price}</text>
        {period ? DIL.h("caption", { tone: "muted" }, [String(period)]) : null}
      </row>
      <list gap={1}>
        {planFeatures.map((feature, index) => DIL.h("item", { key: String(index) }, [String(feature)]))}
      </list>
      {fieldName ? DIL.h("field", { name: fieldName, value: action !== undefined ? action : name }) : null}
      <button label="Choose plan" variant="primary" onClick={onChange} action={action} />
    </card>
  `),

  productCard: source(`
    <card padding={3} gap={2}>
      {image ? DIL.h("image", { src: image, alt: title, ratio: "4:3", radius: "md" }) : null}
      {badgeText ? DIL.h("badge", { tone: "brand", variant: "soft" }, [String(badgeText)]) : null}
      <text weight="semibold">{title}</text>
      <row align="baseline" gap={2}>
        <text size="lg" weight="semibold">{price}</text>
        {wasPrice ? DIL.h("text", { size: "sm", tone: "muted" }, [String(wasPrice)]) : null}
      </row>
      <row align="center" gap={2}>
        {rating !== undefined && rating !== null ? DIL.h("rating", { max: 5, value: rating }) : null}
        {Number(reviews) > 0 ? DIL.h("caption", { tone: "muted" }, [String(reviews) + " reviews"]) : null}
      </row>
      {fieldName ? DIL.h("field", { name: fieldName, value: action !== undefined ? action : title }) : null}
      <button label="Select" variant="primary" onClick={onChange} action={action} />
    </card>
  `),

  choiceCard: source(`
    {@body function choiceOf(choice) { return choice !== null && typeof choice === "object" ? choice : { value: choice, label: choice === null || choice === undefined ? "" : String(choice) } }}
    {@body function choiceLabel(choice) { const resolved = choiceOf(choice); return String(resolved.label ?? resolved.value ?? "") }}
    {@body const choices = Array.isArray(options) ? options : []}
    <box padding={3} gap={2}>
      {prompt ? DIL.h("text", { tone: "muted" }, [String(prompt)]) : null}
      {choices.map((choice, index) => DIL.h("option", {
        key: String(index),
        label: choiceLabel(choice),
        description: choiceOf(choice).description,
        meta: choiceOf(choice).meta,
        tone: choiceOf(choice).tone,
        value: choiceOf(choice).value,
        selected: value !== undefined && choiceOf(choice).value === value,
        onClick: onChange,
      }))}
      {name ? DIL.h("field", { name: name, value: value }) : null}
      {allowNote === false ? null : DIL.h("textarea", { name: name ? String(name) + ".note" : "note", placeholder: "Add a note", rows: 2 })}
    </box>
  `),
})

/**
 * Compile and instantiate the composites against a sandbox api.
 *
 * A component whose source fails to compile, or whose body cannot bind the
 * api, is left out rather than thrown: one broken composite must not take the
 * runtime down. If none survives the result is an empty catalog.
 *
 * @param {{ __dil: object, DIL: object }} api - the jsx factory and hook api
 *   the compiled body closes over.
 * @returns {Record<string, Function>} the components that compiled.
 */
export function buildComposites(api) {
  const catalog = Object.create(null)
  for (const name of Object.keys(COMPOSITE_SOURCES)) {
    let compiled
    try {
      compiled = compileComposite(COMPOSITE_SOURCES[name], componentPropNames(name))
    } catch {
      continue
    }
    const component = instantiate(compiled.code, api)
    if (component !== null) catalog[name] = component
  }
  return Object.freeze(catalog)
}

/**
 * The compiled body is a function expression whose free identifiers are `__dil`
 * and `DIL`; binding them as the two parameters keeps the sandbox api in the
 * closure without reaching for a global.
 */
function instantiate(code, api) {
  try {
    const factory = new Instantiate('__dil', 'DIL', `return (${code});`)
    const component = factory(api.__dil, api.DIL)
    return typeof component === 'function' ? component : null
  } catch {
    return null
  }
}

/**
 * The sources below are indented with the file. DIL markup has to start at
 * column 0: the spaces before the first tag otherwise become a text node the
 * fragment renders.
 */
function source(text) {
  const lines = text.split('\n')
  const indented = lines.filter((line) => line.trim() !== '')
  const margin = indented.length === 0 ? 0 : Math.min(...indented.map((line) => line.length - line.trimStart().length))
  return lines.map((line) => line.slice(margin)).join('\n').trim()
}
