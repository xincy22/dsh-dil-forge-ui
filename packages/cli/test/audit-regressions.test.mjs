/**
 * Regression tests for CLI HTML serialization and flag validation fixes.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { htmlElement, renderDocument, serializeElements } from '../src/render.js'
import { runFixtures } from '../src/fixtures.js'

test('CLI serializer appends px to numeric length styles and keeps unitless CSS properties unitless', () => {
  const node = htmlElement('div', {
    style: { width: 320, height: 180, opacity: 0.5, zIndex: 4, flexGrow: 1, marginTop: 0, '--custom': 2 },
    tabIndex: 0,
    'aria-expanded': false,
    'aria-selected': true,
  }, 'ok')
  const html = serializeElements([node])
  assert.ok(html.includes('width: 320px'))
  assert.ok(html.includes('height: 180px'))
  assert.ok(html.includes('opacity: 0.5'))
  assert.ok(html.includes('z-index: 4'))
  assert.ok(html.includes('flex-grow: 1'))
  assert.ok(html.includes('margin-top: 0'))
  assert.ok(html.includes('--custom: 2'))
  assert.ok(html.includes('tabindex="0"'))
  assert.ok(html.includes('aria-expanded="false"'))
  assert.ok(html.includes('aria-selected="true"'))
})

test('CLI serializer preserves preformatted newlines inside codeblock', () => {
  const page = renderDocument('<codeblock language="js">const a = 1\n  const b = 2</codeblock>')
  assert.ok(page.html.includes('const a = 1\n  const b = 2'))
})

test('CLI fixtures rejects unknown flags with exit code 2', () => {
  let err = ''
  const code = runFixtures(['--unknown-flag'], {
    stdout: { write() {} },
    stderr: { write(chunk) { err += chunk } },
  })
  assert.equal(code, 2)
  assert.match(err, /unknown option/)
})
