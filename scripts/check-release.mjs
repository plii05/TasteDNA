import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import vm from 'node:vm'
import { safeFile } from '../lib/offlineKit.ts'
const read = (f) => readFileSync(f, 'utf8')
const json = (f) => JSON.parse(read(f))
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const release = json('lib/release.json')
const lock = json('package-lock.json')
for (const v of [json('package.json').version, lock.version, lock.packages[''].version])
  assert.equal(v, release.version)
for (const f of ['compose.yaml', 'compose.media.yaml'])
  assert(read(f).includes('image: tastedna:' + release.version + '\n'))
const sql = readdirSync('backend/sql')
  .filter((f) => f.endsWith('.sql'))
  .sort()
assert.equal(sql.length, release.schema)
sql.forEach((f, i) => assert(f.startsWith(String(i + 1).padStart(3, '0') + '_')))
const inventory = json('out/offline-list.json')
const hash = createHash('sha256')
assert.equal(inventory.files.length, new Set(inventory.files).size)
let bytes = 0
const files = new Set(inventory.files)
for (const f of files) {
  assert(safeFile(f), f)
  const data = readFileSync('out' + f)
  assert(data.length > 0 && data.equals(readFileSync('dist/client' + f)), f)
  hash.update(f).update(data)
  bytes += data.length
}
assert.equal(bytes, inventory.bytes)
assert(bytes <= 55 * 1024 ** 2)
assert.equal(hash.digest('hex').slice(0, 20), inventory.version)
const shell = read('out/offline-shell.html')
assert.equal(shell, read('out/index.html'))
assert(files.has('/offline-shell.html'))
assert(!/name="tastedna-(server|cloud|study)"/.test(shell))
for (const [, path] of shell.matchAll(/(?:src|href)="(\/_next\/static\/[^"?]+)/g))
  assert(files.has(path), path)
assert(read('dist/client/index.html').includes('name="tastedna-cloud"'))
assert(read('dist/server/index.js').length > 1000)
for (const f of ['out/taste-sw.js', 'dist/server/index.js']) {
  const code = read(f)
  if (f.endsWith('sw.js')) new vm.Script(code)
  else assert(code.includes('tastedna-study'))
}
const html = readFileSync('offline/TasteDNA.html')
assert(html.length <= 70 * 1024 ** 2)
const markup = html.toString()
assert(!/<script[^>]+src=/i.test(markup))
const scripts = [...markup.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
assert.equal(scripts.length, 2)
for (const code of scripts) new vm.Script(code)
assert(scripts[1].includes(release.version))
const images = JSON.parse(scripts[0].split('globalThis.tasteImages=')[1].replace(/;$/, ''))
const art = json('lib/art.json'),
  studio = json('lib/studioAssets.json')
assert.equal(art.length, 608)
assert.equal(studio.length, 48)
assert.equal(Object.keys(images).length, 656)
const ids = new Set()
for (const [group, list] of [
  ['art', art],
  ['studio', studio],
])
  for (const { id } of list) {
    const path = '/' + group + '/' + id + '.webp'
    assert(!ids.has(id) && files.has(path), path)
    ids.add(id)
    const data = readFileSync('public' + path)
    assert(data.equals(readFileSync('out' + path)), path)
    assert.equal(data.toString('ascii', 8, 12), 'WEBP')
    assert.equal(images[id], 'data:image/webp;base64,' + data.toString('base64'), path)
  }
const report = {
  ...release,
  art: art.length,
  studio: studio.length,
  pwaFiles: files.size,
  pwaBytes: bytes,
  pwaVersion: inventory.version,
  offlineBytes: html.length,
  offlineSHA256: sha(html),
  workerSHA256: sha(readFileSync('dist/server/index.js')),
}
writeFileSync('dist/checks.json', JSON.stringify(report, null, 2) + '\n')
console.log(report)
