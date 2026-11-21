/**
 * The stylesheet, assembled.
 *
 * One structure plus four visual languages. The sheets are joined here rather
 * than with @import because each is consumed as text — the browser plugin
 * inlines the result, the CLI writes it into a page, the preview script does the
 * same — and a text sheet resolves no imports. A single entry also keeps the
 * four styles from drifting apart between those three consumers.
 *
 * This is a .js module on purpose: `--loader:.css=text` turns a .css file's own
 * source into a string, which would ship the import statements instead of the
 * rules.
 */
import base from './theme.css'
import soft from './styles/soft.css'
import neo from './styles/neo.css'
import glass from './styles/glass.css'
import lively from './styles/lively.css'

export default [base, soft, neo, glass, lively].join('\n')
