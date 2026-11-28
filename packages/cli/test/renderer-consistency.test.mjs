/**
 * Single-renderer consistency: the CLI page and the plugin card paint the same
 * document into the same core/render element tree.
 *
 * Both hosts compile with dil-core, load the program through dil-core/runtime,
 * decode the batch with decodeBatch and paint it with renderBatch. Only
 * createElement differs: an HTML record factory here, React in the card. A
 * signature of tag, class names and text must therefore be identical, and the
 * serialized page must carry those exact classes.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

import { buildComposites, compileDil } from 'dil-core'
import { createDilRuntime } from 'dil-core/runtime'
import { decodeBatch, renderBatch } from 'dil-core/render'
import { paintDocument, renderDocument } from '../src/render.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const workspace = path.dirname(path.dirname(path.dirname(here)))
const fixtures = path.join(workspace, 'spec', 'fixtures')

const H = (type, props, ...children) => ({
  type: type,
  props: props === undefined || props === null ? {} : props,
  children: children,
})

/** The plugin card's paint path, with a plain factory in place of React. */
function cardTree(source) {
  const compiled = compileDil(source)
  const runtime = createDilRuntime({ catalog: buildComposites })
  const batch = runtime.loadProgram({ code: compiled.code, constants: compiled.constants })
  assert.equal(batch.ok, true, 'the program must load in the shared runtime')
  const nodes = new Map()
  decodeBatch(batch, nodes)
  return renderBatch({ ops: [], strings: [] }, {
    h: H,
    nodes: nodes,
    diagnostics: compiled.diagnostics,
    source: source,
  }).element
}

function classList(props) {
  const value = props === undefined || props === null ? undefined : props.className
  if (value === undefined || value === null) return []
  const text = Array.isArray(value) ? value.filter(Boolean).join(' ') : String(value)
  return text === '' ? [] : text.split(/\s+/)
}

/** Tag, class names and text: the DOM contract both hosts share. */
function signature(nodes) {
  if (Array.isArray(nodes)) return nodes.map(signature)
  if (nodes === null || nodes === undefined || typeof nodes === 'boolean') return null
  if (typeof nodes === 'string' || typeof nodes === 'number') return String(nodes)
  return [nodes.type, classList(nodes.props), signature(nodes.children)]
}

function flattenClasses(tree, out = []) {
  if (Array.isArray(tree)) { tree.forEach((node) => flattenClasses(node, out)); return out }
  if (tree === null || typeof tree !== 'object') return out
  out.push(...classList(tree.props))
  flattenClasses(tree.children, out)
  return out
}

const DOCUMENTS = [
  ['basic', fs.readFileSync(path.join(fixtures, 'basic.dil'), 'utf8')],
  ['state', fs.readFileSync(path.join(fixtures, 'state.dil'), 'utf8')],
  ['composite', fs.readFileSync(path.join(fixtures, 'composite.dil'), 'utf8')],
  [
    'mixed',
    [
      '# Report',
      '',
      '<card title="Seats" tone="brand"><text>Costs are clear.</text></card>',
      '',
      '<table columns={[{key:"name",label:"Name"},{key:"n",label:"N"}]} rows={[{name:"A",n:1}]}/>',
      '<select label="Plan" options={[{label:"Team",value:"team"}]} value="team"/>',
      '<switch checked={true} label="Ready"/>',
      '<chart type="bar" series={[{name:"n",data:[3,7]}]}/>',
    ].join('\n'),
  ],
]

for (const [name, source] of DOCUMENTS) {
  test('CLI and plugin card draw ' + name + ' with the same DOM and classes', () => {
    const cli = paintDocument(source)
    const card = cardTree(source)
    assert.deepEqual(signature(cli.element), signature(card), 'tag, class names and text diverged')

    const page = renderDocument(source).html
    const body = page.split('<main class="dil-root">')[1].split('</main>')[0]
    const inHtml = [...body.matchAll(/class="([^"]*)"/g)].flatMap((match) => match[1].split(/\s+/))
    assert.deepEqual(inHtml, flattenClasses(card), 'the serialized page dropped or reordered classes')

    assert.doesNotMatch(body, /<script\b/i)
    assert.doesNotMatch(body, /\son[a-z]+\s*=/i)
    for (const match of body.matchAll(/<(input|select|textarea|button|option)\b[^>]*>/gi)) {
      assert.match(match[0], /\bdisabled\b/, 'a static control stayed live: ' + match[0])
    }
  })
}

function shape(tree, out = []) {
  if (Array.isArray(tree)) { tree.forEach((node) => shape(node, out)); return out }
  if (tree === null || typeof tree !== 'object') return out
  out.push([tree.type, classList(tree.props)])
  shape(tree.children, out)
  return out
}

function texts(tree, out = []) {
  if (Array.isArray(tree)) { tree.forEach((node) => texts(node, out)); return out }
  if (typeof tree === 'string' || typeof tree === 'number') { out.push(String(tree)); return out }
  if (tree === null || typeof tree !== 'object') return out
  texts(tree.children, out)
  return out
}

test('the basic document keeps its core/render snapshot', () => {
  const card = cardTree(DOCUMENTS[0][1])
  assert.deepEqual(shape(card), [
    ['h3', ['dil-el', 'dil-title', 'dil-size-2xl']],
    ['p', ['dil-el', 'dil-text', 'dil-size-md']],
    ['strong', ['dil-el', 'dil-bold']],
  ])
  assert.deepEqual(texts(card), ['Team plan', 'Your seats are ready. Pick ', 'any', ' add-on before Friday.'])
})

test('the CLI has no second component renderer', () => {
  const source = fs.readFileSync(path.join(here, '..', 'src', 'render.js'), 'utf8')
  assert.match(source, /from 'dil-core\/runtime'/)
  assert.match(source, /from 'dil-core\/render'/)
  assert.match(source, /const runtime = createDilRuntime/)
  assert.match(source, /decodeBatch\(batch, nodes\)/)
  assert.match(source, /renderBatch\(\{ ops: \[\], strings: \[\] \}/)
  assert.doesNotMatch(source, /const ELEMENTS =|function controlHtml|function dataHtml|export function renderNode/)
  const coreImport = source.match(/import \{[^}]+\} from 'dil-core'/)?.[0] || ''
  assert.equal(coreImport, "import { buildComposites, compileDil } from 'dil-core'")
})
