import assert from 'node:assert/strict'
import test from 'node:test'
import { signals } from '../lib/insightSignals'
import { styleIdentity } from '../lib/styleIdentity'
import { printData } from '../lib/stylePrint'
import { bulkEdit, removePhotos, samplePhotos } from '../lib/photoShelf'
import {
  asSignals,
  readStyles,
  sameSelection,
  snapshot,
  styleLimit,
  type StyleRecord,
} from '../lib/styleArchive'
import {
  loadShelf,
  restoreShelf,
  saveShelf,
  shelfBackup,
  validateShelf,
  VaultError,
} from '../lib/photoVault'
import type { ShelfData } from '../lib/photoTypes'

const photos = samplePhotos((ids) => ids).map((p, i) => ({
  ...p,
  id: 'local-photo-' + i,
  label: 'Test owner ' + i,
  album: 'Private trip',
  src: 'data:image/jpeg;base64,private',
}))
const source = signals(photos)
const entry = snapshot(source, 'album', '  冬日  ', 1739973600000, 'style-dec-1')
const active: StyleRecord = { ...entry, plan: { axis: 3, done: [1, 0] } }
const saved: ShelfData = { photos: [], shows: [], styles: [active] }
const invalid = (e: unknown) => e instanceof VaultError && e.code === 'invalid'

test('a style record keeps the original bilingual analysis and artwork without any photo references', () => {
  assert.equal(entry.title, '冬日')
  assert.doesNotMatch(
    JSON.stringify(active),
    /local-photo|data:image|Test owner|Private trip|"ids":/,
  )
  const replay = asSignals(readStyles(JSON.parse(JSON.stringify([active])))[0])
  assert.ok(replay.palette.every((p) => p.ids.every((id) => id === '')))
  for (const zh of [true, false]) {
    const original = styleIdentity(source, zh)!
    const restored = styleIdentity(replay, zh)!
    assert.deepEqual(restored, original)
    assert.deepEqual(printData(replay, restored, zh, false), printData(source, original, zh, false))
    assert.doesNotMatch(
      JSON.stringify(printData(replay, restored, zh, false)),
      /冬日|style-dec|1739973600|album|done/,
    )
  }
})

test('aggregate equality ignores photo ordering, label edits, progress and record title, not selection changes', () => {
  assert.equal(sameSelection(active, signals(photos.slice().reverse())), true)
  assert.equal(sameSelection({ ...entry, title: 'Another' }, signals(photos)), true)
  assert.equal(sameSelection(entry, signals(photos.slice(0, 6))), false)
  assert.equal(sameSelection(entry, signals([])), false)
  const different = signals(photos)
  different.light[2] += 0.03
  assert.equal(sameSelection(entry, different), false)
  const local = snapshot(source, 'all', '', 1, 'style-second')
  const replay = asSignals(local)
  replay.axes[0] = 100
  replay.light[0] = 2
  replay.palette[0].share = 0
  assert.deepEqual(local.stats, entry.stats)
  assert.equal(sameSelection(local, replay), false)
})

test('the archive survives photo edits and deletion of the full source library', () => {
  const shelf = { ...saved, photos }
  const ids = photos.map((p) => p.id)
  const edited = bulkEdit(shelf, ids, { label: 'update', album: 'new', favorite: true })
  assert.deepEqual(edited.styles, saved.styles)
  assert.equal(sameSelection(active, signals(edited.photos)), true)
  assert.deepEqual(validateShelf(removePhotos(edited, ids)), saved)
})

test('gallery backups accept the legacy schema and strictly version new archives, even after all photos are removed', async () => {
  const toFile = (o: unknown) => new File([JSON.stringify(o)], 'photos.json')
  for (const item of [{ photos: [], shows: [] }, { photos: [], shows: [], styles: [] }, saved]) {
    const blob = shelfBackup(item)
    const raw = JSON.parse(await blob.text())
    assert.equal(raw.version, Object.hasOwn(item, 'styles') ? 2 : 1)
    assert.deepEqual(await restoreShelf(new File([blob], 'photos.json')), item)
    await assert.rejects(
      restoreShelf(toFile({ ...raw, version: raw.version === 2 ? 1 : 2 })),
      invalid,
    )
  }
  const payload = JSON.parse(await shelfBackup(saved).text())
  payload.data.styles[0].plan.done = [2, 2]
  await assert.rejects(restoreShelf(toFile(payload)), invalid)
})

test('style validation rejects unbounded arrays, invalid IDs, timestamps, plans, counts and foreign metadata', () => {
  const stats = entry.stats
  const chip = stats.palette[0]
  const maximum = Array.from({ length: styleLimit }, (_, i) => ({ ...entry, id: 'style-' + i }))
  assert.deepEqual(readStyles(maximum), maximum)
  for (const styles of [
    false,
    null,
    '',
    undefined,
    {},
    [entry, entry],
    [...maximum, entry],
    Array(3),
  ])
    assert.throws(() => validateShelf({ ...saved, styles }), invalid)
  for (const change of [
    { id: 'local-234' },
    { id: 'style-' + 'a'.repeat(59) },
    { id: 'style-abc.' },
    { at: -1 },
    { at: NaN },
    { at: 8640000000000001 },
    { title: 'a'.repeat(25) },
    { title: 'a\nb' },
    { title: '\u202E' },
    { scope: 'custom' },
    { photo: 'ref' },
    { plan: undefined },
    { plan: { axis: 3, done: [2, 2] } },
    { plan: { axis: 5, done: [] } },
    { plan: { axis: 0, done: [3] } },
    { plan: { axis: 1, done: ['1'] } },
    { plan: { axis: 0, done: [], notes: 'private' } },
    ...[
      { count: 0 },
      { count: 121 },
      { formats: { ...stats.formats, square: 12 } },
      { axes: [0, 1, 2, 3, 101] },
      { axes: [0, 1, 2, 3, 4.5] },
      { light: [NaN, ...stats.light.slice(1)] },
      { symmetry: 13 },
      { detail: -1 },
      { palette: [] },
      { palette: [chip, chip] },
      { palette: [{ ...chip, share: 1, count: 1 }] },
      { palette: [{ ...chip, share: 1, hex: 'bad color' }] },
      { palette: stats.palette.map((p) => ({ ...p, ids: ['private'] })) },
      { palette: stats.palette.slice().reverse() },
      { album: 'hidden' },
    ].map((p) => ({ stats: { ...stats, ...p } })),
  ])
    assert.throws(() => validateShelf({ ...saved, styles: [{ ...active, ...change }] }), invalid)
})

test('a legacy IndexedDB manifest can add an archive and update progress with stale writes rejected', async (t) => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
  t.after(() =>
    prior
      ? Object.defineProperty(globalThis, 'indexedDB', prior)
      : Reflect.deleteProperty(globalThis, 'indexedDB'),
  )
  let row: unknown = { key: 'index', revision: 'old', photos: [], shows: [] }
  const read = (result: unknown) => {
    const req = { result, onsuccess() {} }
    queueMicrotask(() => req.onsuccess())
    return req
  }
  const transaction = () => {
    let next = row
    const store = {
      getAll: () => read([structuredClone(row)]),
      get: () => read(structuredClone(row)),
      put(data: unknown, key: string) {
        assert.equal(key, 'index')
        next = structuredClone(data)
      },
    }
    let aborted = false
    const tx = {
      objectStore: () => store,
      abort: () => {
        aborted = true
      },
      onabort() {},
      oncomplete() {},
    }
    setImmediate(() => {
      if (aborted) tx.onabort()
      else {
        row = next
        tx.oncomplete()
      }
    })
    return tx
  }
  Object.defineProperty(globalThis, 'indexedDB', {
    value: { open: () => read({ transaction, close() {} }) },
    configurable: true,
  })
  const old = await loadShelf()
  assert.deepEqual(old, { photos: [], shows: [] })
  await saveShelf(saved, old)
  const initial = await loadShelf()
  assert.deepEqual(initial, saved)
  const completed = { ...initial, styles: [{ ...active, plan: { axis: 3, done: [1, 0, 2] } }] }
  await saveShelf(completed, initial)
  await assert.rejects(
    saveShelf({ ...initial, styles: [] }, initial),
    (e) => e instanceof VaultError && e.code === 'conflict',
  )
  assert.deepEqual(await loadShelf(), completed)
})
