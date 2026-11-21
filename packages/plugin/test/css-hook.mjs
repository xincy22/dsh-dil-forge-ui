/**
 * Resolve and load a .css import as a default-exported string.
 *
 * This mirrors the bundler's `--loader:.css=text`: the module's default export
 * is the file's text, nothing else.
 */
import { readFile } from 'node:fs/promises'

export async function load(url, context, nextLoad) {
  if (url.endsWith('.css')) {
    const text = await readFile(new URL(url), 'utf8')
    return { format: 'module', source: 'export default ' + JSON.stringify(text), shortCircuit: true }
  }
  return nextLoad(url, context)
}
