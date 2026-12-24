import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  emptyShowcase,
  folioCode,
  initialFrame,
  readFolio,
  readFolioCode,
  readPrivateFolio,
  readShowcase,
  snapshotFolio,
  type Folio,
} from '../lib/folio'
import { all, byId, path, tags, workTitle } from '../lib/gallery'
import {
  affectedShows,
  bulkEdit,
  defaults,
  flagRest,
  isDuplicate,
  matchingPhotos,
  photoName,
  removePhotos,
  samplePhotos,
  saveShow,
  toggleOne,
} from '../lib/photoShelf'
import type { PersonalPhoto, ShelfData } from '../lib/photoTypes'
import { spaceIndex } from '../lib/space'

const index = (hidden: string[] = [], muted: string[] = []) =>
  spaceIndex({ boards: [], shortlist: [], opened: [], votes: [], hidden, muted })
const samples = samplePhotos(index().visible)
const ids = (rows: { id: string }[]) => rows.map((p) => p.id)
const sampleId = (p: PersonalPhoto) => p.id.slice('local-sample-'.length)
const photos = ['n61032', 'f12205', 'n61021', 'n61023'].map((id, i) => ({
  ...samples.find((p) => sampleId(p) === id)!,
  id: 'local-sky0' + i,
  at: [300, 100, 400, 200][i],
  label: ['Marina', 'Harbor', '沙丘', ''][i],
  album: i < 2 ? '夏日' : '',
  favorite: i === 1,
}))
const [sea, port, dune, bloom] = photos
const galleryId = all[0].id
const book = (...local: string[]): Folio => ({
  title: '晚风',
  name: '',
  bio: '',
  layout: 'mosaic',
  paper: 'sand',
  sections: [
    { title: '馆藏', ids: [galleryId] },
    { title: '相机', ids: local },
  ],
})

test('samples respect hidden works and muted tags before the twelve-photo limit', () => {
  assert.equal(samples.length, 12)
  assert.equal(new Set(ids(samples)).size, 12)
  for (const p of samples) {
    const work = byId[sampleId(p)]
    assert.equal(p.src, path(work))
    assert.equal(photoName(p, true), workTitle(work, true))
    assert.equal(photoName(p, false), workTitle(work, false))
    assert.equal(photoName({ ...p, label: '夏夜' }, false), '夏夜')
    assert.ok(p.visual.palette.length)
    assert.equal(p.favorite, false)
    assert.equal(p.album, '')
  }
  const hidden = samples.slice(0, 2).map(sampleId)
  const next = samplePhotos(index(hidden).visible)
  assert.equal(next.length, 12)
  assert.deepEqual(next.slice(0, 10), samples.slice(2))
  const muted = tags(byId[sampleId(next[0])])[0]
  const filtered = samplePhotos(index(hidden, [muted]).visible)
  assert.ok(filtered.length > 0)
  assert.ok(!ids(filtered).includes(next[0].id))
  for (const id of filtered.map(sampleId)) {
    assert.ok(!hidden.includes(id))
    assert.ok(!tags(byId[id]).includes(muted))
  }
  assert.deepEqual(samplePhotos(index(ids(all)).visible), [])
})

test('search combines bilingual tags, palette, label, album and favorites in either locale', () => {
  for (const zh of [true, false]) {
    const query = '  夏日  cOoL  冷色   ' + sea.visual.palette[0].hex.toUpperCase() + '  MARINA '
    assert.deepEqual(matchingPhotos(photos, { ...defaults, query }, zh), [sea])
    const filters = { ...defaults, favorite: true, tag: 'cool', album: '夏日' }
    assert.deepEqual(matchingPhotos(photos, filters, zh), [port])
    for (const patch of [{ album: '夏' }, { query: 'marina' }, { tag: 'warm' }]) {
      assert.deepEqual(matchingPhotos(photos, { ...filters, ...patch }, zh), [])
    }
    const fallback = zh ? '照片 SKY03' : 'Photo SKY03'
    assert.equal(photoName(bloom, zh), fallback)
    assert.deepEqual(matchingPhotos(photos, { ...defaults, query: fallback }, zh), [bloom])
  }
})

test('capture order, warmth and light are independent and keep the shelf order intact', () => {
  const order = (order: typeof defaults.order) =>
    matchingPhotos(photos, { ...defaults, order }, true)
  assert.deepEqual(order('new'), [dune, sea, bloom, port])
  assert.deepEqual(order('early'), [port, bloom, sea, dune])
  assert.deepEqual(order('light'), [bloom, port, sea, dune])
  assert.deepEqual(order('warm'), [dune, bloom, port, sea])
  assert.deepEqual(photos, [sea, port, dune, bloom])
})

test('exact duplicates ignore renamed metadata, while review protects favorites and show picks', () => {
  assert.ok(isDuplicate(photos, { ...sea, id: 'local-other', label: 'Renamed' }))
  assert.ok(!isDuplicate(photos, { ...sea, src: 'another image' }))
  assert.ok(!isDuplicate(photos, { ...sea, w: sea.w + 1 }))
  const protectedIds = new Set([bloom.id])
  assert.deepEqual(flagRest(photos, sea.id, protectedIds), [dune.id])
  assert.deepEqual(flagRest(photos, 'local-missing', protectedIds), [])
  const picked = toggleOne([sea.id], port.id)
  assert.deepEqual(toggleOne(picked, sea.id), [port.id])
  assert.deepEqual(picked, [sea.id, port.id])
})

test('batch edits are immutable and removing photos cascades only to dependent shows', () => {
  const shelf: ShelfData = { photos, shows: [] }
  const first = saveShow(shelf, book(sea.id, port.id), 'mix-coast', 1)
  const second = saveShow(first, book(bloom.id), 'mix-spring', 2)
  const data = saveShow(second, book(dune.id, sea.id), 'mix-sun', 3)
  const selected = [sea.id, dune.id, sea.id, 'local-missing']
  const patch = { album: '秋日', favorite: true }
  const edited = bulkEdit(data, selected, patch)
  assert.deepEqual(edited.photos, [{ ...sea, ...patch }, port, { ...dune, ...patch }, bloom])
  assert.deepEqual(edited.shows, data.shows)
  assert.equal(sea.album, '夏日')
  assert.equal(dune.favorite, false)
  assert.deepEqual(ids(affectedShows(edited, selected)), ['mix-sun', 'mix-coast'])
  assert.deepEqual(removePhotos(edited, selected), {
    photos: [port, bloom],
    shows: [second.shows[0]],
  })
  assert.deepEqual(affectedShows(edited, [galleryId, 'local-missing']), [])
  assert.deepEqual(removePhotos(edited, [galleryId]), edited)
  assert.deepEqual(removePhotos(edited, []), edited)
  assert.deepEqual(removePhotos(edited, ids(photos)), { photos: [], shows: [] })
  assert.equal(edited.shows.length, 3)
})

test('resaving a show updates only that show and validates against the current shelf', () => {
  const first = saveShow({ photos, shows: [] }, book(sea.id), 'mix-a', 1)
  const second = saveShow(first, book(port.id), 'mix-b', 2)
  const revision = book(dune.id)
  const next = saveShow(second, revision, 'mix-a', 3)
  assert.deepEqual(next.shows, [{ id: 'mix-a', value: revision, at: 3 }, second.shows[0]])
  revision.sections[1].ids.length = 0
  assert.deepEqual(next.shows[0].value, book(dune.id))
  assert.deepEqual(first.shows[0].value, book(sea.id))
  assert.throws(() => saveShow(removePhotos(next, [sea.id]), book(sea.id), 'mix-a', 4))
})

test('private books require an anonymous local member and scope crops and cover to this book', () => {
  const local = new Set(ids(photos))
  const value = {
    ...book(sea.id),
    cover: sea.id,
    frames: { [sea.id]: initialFrame, [galleryId]: initialFrame },
  }
  assert.deepEqual(readPrivateFolio(value, local), value)
  const longest = 'local-' + 'a'.repeat(60)
  assert.deepEqual(readPrivateFolio(book(longest), new Set([longest])), book(longest))
  assert.throws(() => readPrivateFolio(value, new Set([port.id])))
  for (const patch of [
    { name: 'by me' },
    { bio: 'about me' },
    { cover: port.id },
    { frames: { [port.id]: initialFrame } },
    { sections: value.sections.slice(0, 1) },
    { sections: [...value.sections, { title: 'Duplicate', ids: [sea.id] }] },
  ])
    assert.throws(() => readPrivateFolio({ ...value, ...patch }, local))
  for (const bad of [
    'mix-show',
    'local-',
    'local-Ä',
    'local-' + 'x'.repeat(61),
    'constructor',
    'https://example.org/x.jpg',
  ]) {
    assert.throws(() => readPrivateFolio(book(sea.id, bad), new Set([sea.id, bad])))
  }
})

test('public snapshots, pasted codes, profile pins and revision history reject private IDs', () => {
  const mixed = book(sea.id)
  const normal = { ...mixed, sections: mixed.sections.slice(0, 1) }
  const forge = (value: Folio) => 'F1.' + Buffer.from(JSON.stringify(value)).toString('base64url')
  assert.deepEqual(readFolioCode(forge(normal)), normal)
  for (const value of [
    mixed,
    { ...normal, cover: sea.id },
    { ...normal, frames: { [sea.id]: initialFrame } },
  ]) {
    assert.throws(() => readFolio(value))
    assert.throws(() => folioCode(value))
    assert.equal(readFolioCode('#folio/' + forge(value)), null)
  }
  for (const signed of [true, false]) assert.throws(() => snapshotFolio(mixed, signed))
  assert.throws(() => readShowcase({ ...emptyShowcase, featured: [sea.id] }))
  assert.throws(() => readShowcase({ ...emptyShowcase, folios: [{ id: 'mix-1', value: normal }] }))
  const saved = { id: 'folio-1', value: normal, versions: [{ at: 1, value: mixed }] }
  assert.throws(() => readShowcase({ ...emptyShowcase, folios: [saved] }))
})

require.extensions['.css'] = () => {}
for (const zh of [true, false]) {
  test(
    'Photos SSR defers browser storage and displays an accessible local picker ' +
      (zh ? 'zh' : 'en'),
    () => {
      const { default: Photos } = require('../app/Photos') as typeof import('../app/Photos')
      const html = renderToStaticMarkup(
        createElement(Photos, { zh, index: index(), color: () => {} }),
      )
      assert.ok(html.includes(zh ? '正在读取本机图库' : 'Opening local library'))
      assert.ok(html.includes(zh ? '选择本机照片' : 'Choose local photos'))
      assert.match(html, /role="status"/)
      assert.match(html, /<input[^>]+type="file"[^>]+multiple/)
      assert.match(html, /accept="[^"]*image\/jpeg[^"]*image\/webp[^"]*image\/png"/)
      assert.doesNotMatch(html, /<img\b|data:image|local-sample-|#folio\/|role="alert"/)
    },
  )
}
