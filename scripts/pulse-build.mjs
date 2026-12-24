import { build } from 'esbuild'
import fs from 'node:fs'
import assert from 'node:assert/strict'
// Keep out/ a plain static export for the existing Python and desktop builds.
// Only the Worker-hosted HTML advertises the opt-in group study.
const manifest = JSON.parse(fs.readFileSync('.openai/hosting.json', 'utf8'))
assert.equal(manifest.d1, 'DB')
assert.ok(!manifest.static)
const shell = fs
  .readFileSync('out/index.html', 'utf8')
  .replace(
    '</head>',
    '<meta name="tastedna-study" content="v1"><meta name="tastedna-cloud" content="v1"></head>',
  )
assert.ok(shell.includes('name="tastedna-study"'))
fs.rmSync('dist', { recursive: true, force: true })
fs.cpSync('out', 'dist/client', { recursive: true })
fs.writeFileSync('dist/client/index.html', shell)
fs.mkdirSync('dist/.openai', { recursive: true })
fs.copyFileSync('.openai/hosting.json', 'dist/.openai/hosting.json')
fs.cpSync('drizzle', 'dist/.openai/drizzle', { recursive: true })
await build({
  entryPoints: ['worker/index.ts'],
  outfile: 'dist/server/index.js',
  define: { SHELL_HTML: JSON.stringify(shell) },
  platform: 'browser',
  target: 'es2022',
  format: 'esm',
  bundle: true,
  minify: true,
})
console.log('Account and study worker and static assets packaged.')
