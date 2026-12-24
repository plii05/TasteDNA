import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import sharp from 'sharp'
import { all } from '../lib/gallery'
import { folioCode, readFolio, readShowcase } from '../lib/folio'
import { maxBytes, measure, side } from '../lib/reference'
import type { PersonalPhoto, ShelfData } from '../lib/photoTypes'
import {
  VaultError,
  type VaultCode,
  backupLimit,
  clearShelf,
  importPhoto,
  loadShelf,
  photoLimit,
  photoSide,
  restoreShelf,
  saveShelf,
  shelfBackup,
  showLimit,
  validateShelf,
} from '../lib/photoVault'

const failure = (code: VaultCode) => (e: unknown) => e instanceof VaultError && e.code === code
const image = () => sharp({ create: { width: 4, height: 2, channels: 3, background: '#d4a756' } })
const jpeg = (bytes: Buffer) => 'data:image/jpeg;base64,' + bytes.toString('base64')
const raster = Uint8ClampedArray.from(
  { length: side * side * 4 },
  (_, i) => [212, 167, 86, 255][i % 4],
)
const empty = (): ShelfData => ({ photos: [], shows: [] })
async function example(): Promise<ShelfData> {
  const photo: PersonalPhoto = {
    id: 'local-1',
    at: 1500,
    w: 4,
    h: 2,
    visual: measure(raster),
    src: jpeg(await image().jpeg().toBuffer()),
    label: '午後 🌿',
    album: 'Favourite',
    favorite: true,
  }
  return {
    photos: [photo],
    shows: [
      {
        id: 'mix-9',
        at: 3000,
        value: {
          name: '',
          bio: '',
          title: 'Print',
          layout: 'mosaic',
          paper: 'sand',
          coverStyle: 'type',
          cover: photo.id,
          frames: { [photo.id]: { x: 22, y: 78, zoom: 205, span: 2 } },
          sections: [{ title: 'Intro', ids: [photo.id, all[0].id] }],
        },
      },
    ],
  }
}

test('a local mix keeps precise frame geometry, but cannot become a public link or a synced profile', async () => {
  const shelf = await example()
  assert.deepEqual(validateShelf(shelf), shelf)
  const [show] = shelf.shows
  assert.throws(() => readFolio(show.value))
  assert.throws(() => folioCode(show.value))
  assert.throws(() =>
    readShowcase({
      name: '',
      bio: '',
      featured: [],
      folios: [{ id: 'folio-1', value: show.value }],
    }),
  )
  for (const patch of [
    { bio: 'credit' },
    { name: 'name' },
    { cover: 'local-missing' },
    { title: '  ' },
    { sections: [{ title: 'x', ids: [all[0].id] }] },
  ]) {
    assert.throws(
      () => validateShelf({ ...shelf, shows: [{ ...show, value: { ...show.value, ...patch } }] }),
      failure('invalid'),
    )
  }
  assert.throws(() => validateShelf({ ...shelf, photos: [] }), failure('invalid'))
  assert.throws(() => validateShelf({ ...shelf, shows: [show, show] }), failure('invalid'))
})

test('local validator rejects extra data, malformed vectors, oversized records, EXIF and nonlocal image links', async () => {
  const shelf = await example(),
    [photo] = shelf.photos
  const bad = (patch: unknown) =>
    assert.throws(
      () => validateShelf({ ...shelf, photos: [{ ...photo, ...(patch as object) }] }),
      failure('invalid'),
    )
  const tagged = jpeg(await image().withMetadata().jpeg().toBuffer())
  for (const patch of [
    { id: 'constructor' },
    { id: 'local-../x' },
    { original: 'name.jpg' },
    { label: '\0' },
    { label: '🌿'.repeat(19) },
    { album: 'x'.repeat(21) },
    { favorite: 1 },
    { at: -1 },
    { w: 3 },
    { h: photoSide + 1 },
    { w: 1.25 },
    { src: tagged },
    { src: 'https://example.org/a.jpg' },
    { src: 'blob:temporary' },
    { src: 'data:image/jpeg;base64,bm90IGFuIGltYWdl' },
    { src: jpeg(await image().png().toBuffer()) },
    { src: 'data:image/svg+xml,<svg/>' },
    { src: photo.src + '\n' },
    ...[
      { raw: [1] },
      { raw: [0, 0, Infinity, 0, 0] },
      { layout: [] },
      { palette: [{ hex: '#fffffg', weight: 1 }] },
      { palette: [{ hex: '#222222', weight: 0.8 }] },
    ].map((v) => ({ visual: { ...photo.visual, ...v } })),
  ])
    bad(patch)
  assert.throws(() => validateShelf({ ...shelf, photos: [photo, photo] }), failure('invalid'))
  assert.throws(
    () => validateShelf({ ...shelf, photos: Array(photoLimit + 1).fill(photo) }),
    failure('capacity'),
  )
  assert.throws(
    () => validateShelf({ ...shelf, shows: Array(showLimit + 1).fill(shelf.shows[0]) }),
    failure('capacity'),
  )
  assert.throws(() => validateShelf({ ...shelf, history: [] }), failure('invalid'))
})

function replaceGlobal(t: TestContext, key: string, value: unknown) {
  const saved = Object.getOwnPropertyDescriptor(globalThis, key)
  Object.defineProperty(globalThis, key, { value, writable: true, configurable: true })
  t.after(() => {
    if (saved) Object.defineProperty(globalThis, key, saved)
    else Reflect.deleteProperty(globalThis, key)
  })
}
function mockImage(t: TestContext) {
  const data = { releases: 0, decodes: 0, width: 4, height: 2, breakDecode: false }
  class LocalImage {
    src = ''
    naturalWidth = data.width
    naturalHeight = data.height
    async decode() {
      assert.ok(this.src.startsWith('data:image/jpeg;base64,') || this.src.startsWith('blob:'))
      data.decodes++
      if (data.breakDecode) throw new Error('Bad pixels')
    }
    removeAttribute(key: string) {
      assert.equal(key, 'src')
      data.releases++
    }
  }
  replaceGlobal(t, 'Image', LocalImage)
  return data
}
test('private backups are independent, strictly versioned and re-decoded before any restore is possible', async (t) => {
  const image = mockImage(t)
  const shelf = await example()
  const blob = shelfBackup(shelf)
  assert.equal(blob.type, 'application/json')
  const json = JSON.parse(await blob.text())
  const file = new File([blob], 'demo.json')
  assert.deepEqual(await restoreShelf(file), shelf)
  assert.equal(image.decodes, 1)
  for (const item of [
    { ...json, version: 2 },
    { ...json, type: 'other' },
    { ...json, remote: 'link' },
    shelf,
    { ...json, data: { ...shelf, photos: [] } },
  ])
    await assert.rejects(
      restoreShelf(new File([JSON.stringify(item)], 'demo.json')),
      failure('invalid'),
    )
  await assert.rejects(restoreShelf({ size: backupLimit + 1 } as File), failure('backupSize'))
  await assert.rejects(restoreShelf(new File(['not JSON'], 'demo.json')), failure('invalid'))
  assert.equal(image.decodes, 1)
  image.width = 5
  await assert.rejects(restoreShelf(file), failure('invalid'))
  image.breakDecode = true
  await assert.rejects(restoreShelf(file), failure('invalid'))
  assert.equal(image.releases, 3)
})

test('import flattens metadata and transparency, measures pixels, releases temporary resources, tolerates misleading filenames', async (t) => {
  const data = mockImage(t)
  const bytes = await image().jpeg().toBuffer()
  const encoded = jpeg(bytes)
  const tagged = jpeg(
    Buffer.concat([
      bytes.subarray(0, 2),
      Buffer.from([255, 225, 0, 8, 69, 120, 105, 102, 0, 0]),
      bytes.subarray(2),
    ]),
  )
  const input = new File(
    [Uint8Array.from(await image().withMetadata().png().toBuffer())],
    'private-name.jpeg',
    { type: 'image/jpeg' },
  )
  let pixels = raster
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      drawImage() {},
      fillRect() {},
      getImageData() {
        return { data: pixels }
      },
    }),
    toDataURL: (mime: string) => {
      assert.equal(mime, 'image/jpeg')
      return tagged
    },
  }
  replaceGlobal(t, 'document', { createElement: () => canvas })
  const signal = new AbortController().signal
  const result = await importPhoto(input, signal)
  assert.equal(result.src, encoded)
  assert.equal(result.favorite, false)
  assert.equal(result.label, '')
  assert.deepEqual(result.visual, measure(raster))
  assert.doesNotMatch(JSON.stringify(result), /private-name|blob:/)
  assert.equal(validateShelf({ photos: [result], shows: [] }).photos.length, 1)
  assert.equal(canvas.width + canvas.height, 0)
  pixels = new Uint8ClampedArray(raster.length)
  await assert.rejects(importPhoto(input, signal), failure('empty'))
  data.breakDecode = true
  await assert.rejects(importPhoto(input, signal), failure('decode'))
  const cancelled = new AbortController()
  cancelled.abort()
  await assert.rejects(importPhoto(input, cancelled.signal), failure('cancelled'))
  await assert.rejects(importPhoto(new File(['<svg/>'], 'x.png'), signal), failure('format'))
  await assert.rejects(importPhoto({ size: maxBytes + 1 } as File, signal), failure('size'))
  assert.equal(data.releases, data.decodes)
})

test('unavailable IndexedDB reports storage failure rather than pretending photos were saved', async (t) => {
  replaceGlobal(t, 'indexedDB', undefined)
  await assert.rejects(loadShelf(), failure('storage'))
  await assert.rejects(clearShelf(), failure('storage'))
  await assert.rejects(saveShelf(await example(), empty()), failure('storage'))
})

// A small transaction double that commits the pending writes only on success.
function mockDB(t: TestContext) {
  const db = { records: new Map<string, unknown>(), payloadWrites: 0, full: false }
  function request(result: unknown) {
    const req = { result, onsuccess: () => {} }
    queueMicrotask(() => req.onsuccess())
    return req
  }
  function transaction() {
    const changes = new Map(db.records)
    let cancelled = false
    const store = {
      getAll: () => request(structuredClone([...changes.values()])),
      get: (key: string) => request(structuredClone(changes.get(key))),
      put: (data: unknown, key: string) => {
        if (key.startsWith('local-')) db.payloadWrites++
        if (db.full && key === 'index') throw new DOMException('Full', 'QuotaExceededError')
        changes.set(key, structuredClone(data))
      },
      delete: (key: string) => changes.delete(key),
      clear: () => changes.clear(),
    }
    const tx = {
      objectStore: () => store,
      onabort: () => {},
      oncomplete: () => {},
      abort() {
        cancelled = true
      },
    }
    setImmediate(() => {
      if (cancelled) tx.onabort()
      else {
        db.records = changes
        tx.oncomplete()
      }
    })
    return tx
  }
  replaceGlobal(t, 'indexedDB', { open: () => request({ transaction, close() {} }) })
  return db
}
test('gallery commits are atomic, reject stale changes, never rewrite unchanged photos and clear all records', async (t) => {
  const db = mockDB(t)
  const current = await loadShelf(),
    stale = await loadShelf()
  assert.deepEqual(current, empty())
  const shelf = await example()
  await saveShelf(shelf, current)
  assert.deepEqual(await loadShelf(), shelf)
  assert.equal(db.records.size, 2)
  await assert.rejects(saveShelf(empty(), stale), failure('conflict'))
  const edited = { ...shelf, photos: shelf.photos.map((p) => ({ ...p, album: 'A day' })) }
  await saveShelf(edited, shelf)
  assert.equal(db.payloadWrites, 1)
  assert.deepEqual(await loadShelf(), edited)
  await assert.rejects(
    saveShelf({ ...edited, photos: edited.photos.map((p) => ({ ...p, w: 2 })) }, edited),
    failure('invalid'),
  )
  db.full = true
  await assert.rejects(saveShelf(empty(), edited), failure('quota'))
  assert.deepEqual(await loadShelf(), edited)
  db.full = false
  await saveShelf(empty(), edited)
  assert.equal(db.records.size, 1)
  const last = await loadShelf()
  await clearShelf()
  assert.equal(db.records.size, 0)
  await assert.rejects(saveShelf(edited, last), failure('conflict'))
  assert.deepEqual(await loadShelf(), empty())
})
