/**
 * Loads the built artifact and asserts it exports the Cordis function-plugin
 * face the harness loader requires. Run after `npm run build`.
 * @module
 */
import assert from 'node:assert/strict'

const mod = await import(new URL('../lib/index.js', import.meta.url).href)

assert.equal(mod.name, 'dsh-seo-tool', 'plugin name export')
assert.deepEqual(mod.inject, ['tools'], 'inject declares the tools service')
assert.equal(typeof mod.apply, 'function', 'apply is a function')
assert.ok(mod.Config, 'Config schema export present')

const registered = []
mod.apply({ tools: { register: def => registered.push(def) } }, { siteUrl: 'https://example.com', changefreq: 'weekly', priority: 0.8 })
assert.deepEqual(registered.map(t => t.name).sort(), ['seo_analyze', 'seo_meta', 'seo_sitemap'], 'all three tools register')

// The tools are pure; exercise one in-memory path to prove the artifact executes.
const analyze = registered.find(t => t.name === 'seo_analyze')
const result = await analyze.execute({ html: '<title>Smoke</title><h1>Go</h1>' }, {})
assert.equal(result.title, 'Smoke', 'seo_analyze runs from the built artifact')

console.log('load-smoke: ok —', registered.length, 'tools registered from built artifact')
