#!/usr/bin/env node
/** Generate core/src/theme/structure.js from structure.css. */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const cssPath = path.resolve(dir, '../packages/core/src/theme/structure.css')
const jsPath = path.resolve(dir, '../packages/core/src/theme/structure.js')
const source = fs.readFileSync(cssPath, 'utf8')
const rulesOnly = source.replace(/\/\*[\s\S]*?\*\//g, '')
if (rulesOnly.includes('@import') || rulesOnly.includes('url(') || rulesOnly.includes('@font-face')) {
  throw new Error('structure.css must stay self-contained')
}
fs.writeFileSync(jsPath,
  '/** Generated from structure.css by scripts/emit-theme-structure.mjs. Do not edit. */\n'
  + 'export const structureCss = ' + JSON.stringify(source) + '\n', 'utf8')
console.log('wrote ' + path.relative(path.resolve(dir, '..'), jsPath))
