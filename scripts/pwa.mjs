import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
// Snapshot the static Next shell before the server or Worker adds account flags.
const shell = fs.readFileSync('out/index.html', 'utf8')
assert(!/<meta name="tastedna-(server|cloud|study)"/i.test(shell))
fs.writeFileSync('out/offline-shell.html', shell)
const files = [
  '/offline-shell.html',
  '/taste-192.png',
  '/taste-512.png',
  '/apple-touch-icon.png',
  '/favicon.svg',
  '/manifest.webmanifest',
]
for (const root of ['art', 'studio', '_next/static']) {
  for (const file of fs.readdirSync('out/' + root, { recursive: true })) {
    const rel = path.join(root, file).split(path.sep).join('/')
    if (/\.(js|css|woff2?|webp|png|svg)$/.test(rel)) files.push('/' + rel)
  }
}
const hash = createHash('sha256')
let bytes = 0
for (const f of files.sort()) {
  const data = fs.readFileSync('out' + f)
  bytes += data.length
  hash.update(f)
  hash.update(data)
}
fs.writeFileSync(
  'out/offline-list.json',
  JSON.stringify({ version: hash.digest('hex').slice(0, 20), files, bytes }),
)
console.log('Static offline inventory:', files.length, bytes)
