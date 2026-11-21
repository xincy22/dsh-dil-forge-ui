
import { compileDil } from 'dil-core'
for (const src of [
  '<board><node id="a" width={200} height={60} title="T"><text>a body line long enough to need more than the sixty pixels the node was given</text></node></board>',
  '<board><node id="a" title="A"/><node id="b" title="B"/><edge from="a" to="ghost"/></board>',
]) {
  const out = compileDil(src)
  console.log('--- diagnostics:', JSON.stringify(out.diagnostics))
  console.log(out.code.split('\n').filter(l=>/board|node|edge|height/.test(l)).slice(0,10).join('\n'))
}
