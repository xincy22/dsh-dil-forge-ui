/**
 * DIL — diagnostic collection.
 *
 * One document can report the same problem twice: a construct is cut by the
 * scanner and then rejected again by the lowering. Duplicates make a report
 * unreadable and a count meaningless, so every public entry passes its list
 * through here on the way out.
 *
 * @module dil-core/emit/diagnostics
 */

export function dedupeDiagnostics(diagnostics) {
  const seen = new Set()
  const out = []
  for (const diagnostic of diagnostics) {
    const key = JSON.stringify(diagnostic)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(diagnostic)
  }
  return out
}
