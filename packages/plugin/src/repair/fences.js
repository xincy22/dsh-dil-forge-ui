/**
 * DIL — splitting one assistant reply into the fences it carries.
 *
 * Both halves of the repair chain need the same reading of a reply: the Host
 * detects which block failed and quotes "the 2nd \`\`\`dil block" in the repair
 * request, and the chain re-reads the model's answer as one fence. Two scanners
 * would drift, and a report that names block 3 where the model sees block 2 is
 * worse than no report at all.
 *
 * It lives under `repair/` because the chain is the side that needs the block
 * *index*; the Host re-exports it so its public surface is unchanged.
 *
 * @module dil-plugin/repair/fences
 */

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
  const lines = String(text === undefined || text === null ? '' : text).split(/\r?\n/)
  const fences = []
  let index = 0
  while (index < lines.length) {
    const opener = /^\s*(`{3,}|~{3,})(.*)$/.exec(lines[index])
    if (opener === null) { index += 1; continue }
    const fenceMarker = opener[1]
    const fenceChar = fenceMarker[0]
    const info = opener[2].trim()
    const word = info.split(/\s+/)[0].toLowerCase()
    const closePattern = new RegExp('^\\s*' + (fenceChar === '`' ? '`' : '~') + '{' + fenceMarker.length + ',}\\s*$')
    let end = index + 1
    while (end < lines.length) {
      if (closePattern.test(lines[end])) break
      end += 1
    }
    if (word === lang) {
      fences.push({
        lang: word,
        meta: info.slice(word.length).trim(),
        code: lines.slice(index + 1, end).join('\n'),
        closed: end < lines.length,
      })
    }
    index = end + 1
  }
  return fences
}
