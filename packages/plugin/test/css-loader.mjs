/**
 * A .css module for the test runner.
 *
 * The client imports its stylesheet as text, which is what the bundler does and
 * what Node cannot do. Registering this hook lets `node --test` import the same
 * client source the browser gets, instead of a variant with the stylesheet
 * removed.
 *
 * Usage: node --import ./test/css-loader.mjs --test ...
 */
import { register } from 'node:module'

if (typeof register === 'function') {
  register('./css-hook.mjs', import.meta.url)
}
