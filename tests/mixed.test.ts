import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, path } from '../lib/gallery'
import { spaceIndex } from '../lib/space'
import {
  folioCode,
  folioIds,
  layoutKeys,
  readFolio,
  readPrivateFolio,
  initialFrame,
} from '../lib/folio'
import { folioArt, folioPath, folioPNG } from '../lib/folioPrint'
import {
  catalogueIds,
  composeMix,
  filteredMix,
  isLocal,
  mix,
  moveMixed,
  privatePlates,
  recommendations,
  validatedMix,
} from '../lib/mixed'
import type { PersonalPhoto } from '../lib/photoTypes'
import reference from '../lib/reference-index.json'
import type { Visual } from '../lib/reference'

require.extensions['.css'] = () => {}
const { default: MixedStudio } =
  require('../app/MixedStudio') as typeof import('../app/MixedStudio')
const { default: FolioView } = require('../app/FolioView') as typeof import('../app/FolioView')
const data = { hidden: [all[0].id], muted: [], boards: [], shortlist: [], opened: [], votes: [] }
const index = spaceIndex(data)
const photos: PersonalPhoto[] = all.slice(0, 12).map((art, i) => ({
  id: 'local-' + i,
  at: i,
  w: art.w,
  h: art.h,
  label: 'secret-title',
  album: 'secret-album',
  favorite: false,
  src: 'data:image/jpeg;base64,AAAA',
  visual: (reference as Record<string, Visual>)[art.id],
}))
const seeds = photos.map((p) => p.id)
const mine = new Set(seeds)
const pool = catalogueIds(index, seeds)
const guest = { ...photos[1], id: 'local-sample-' + all[1].id, src: path(all[1]) }
const sequence = [seeds[0], pool[0], pool[1]]
const show = composeMix(sequence, false)
const noop = () => {}

test('private starting points support all three match modes, filters and unique balanced chapters', () => {
  for (const mode of ['balanced', 'color', 'layout'] as const) {
    const output = mix(photos, pool, mode)
    assert.equal(output.length, 18)
    assert.equal(new Set(output).size, 18)
    assert.deepEqual(output.filter(isLocal), seeds)
    assert.ok(output.every((id) => mine.has(id) || pool.includes(id)))
    assert.ok(!output.includes(all[0].id))
    const clean = readPrivateFolio(composeMix(output, true), mine)
    assert.deepEqual(
      clean.sections.map((s) => s.ids.length),
      [6, 6, 6],
    )
    const next = mix(photos, pool, mode, output)
    assert.ok(next.every((id) => mine.has(id) || !output.includes(id)))
    assert.deepEqual(mix([photos[0]], [], mode), [seeds[0]])
    assert.ok(output.every((id) => !all.slice(0, 12).some((art) => art.id === id)))
    assert.deepEqual(mix([photos[1]], [all[1].id], mode), [seeds[1]])
    const single = mix([photos[1]], pool, mode)
    assert.equal(single.length, 3)
    assert.equal(single[0], seeds[1])
    assert.ok(!single.includes(all[1].id))
    const order = recommendations(photos, pool, mode)
    assert.deepEqual(new Set(order), new Set(pool))
  }
})
test('guest works resolve only to the matching public path, respect hiding and never reappear as suggestions', () => {
  const plates = privatePlates([guest], true, true, index)
  assert.equal(folioPath(folioArt(guest.id, plates)), guest.src)
  const others = catalogueIds(index, [guest.id])
  assert.ok(!others.includes(all[1].id))
  assert.ok(!mix([guest], pool, 'balanced').includes(all[1].id))
  assert.equal(privatePlates([{ ...guest, src: path(all[2]) }], true, true, index).size, 0)
  assert.equal(privatePlates([guest], true, false, index).size, 0)
  assert.equal(
    privatePlates([guest], true, true, spaceIndex({ ...data, hidden: [all[1].id] })).size,
    0,
  )
  assert.throws(() => folioPath({ ...folioArt(guest.id, plates), url: path(all[2]) }))
  assert.throws(() => folioPath({ ...folioArt(guest.id, plates), url: photos[0].src }))
})
test('private editions stay out of profile links and prune hidden cover and crop data', () => {
  assert.deepEqual(validatedMix(show, mine, pool), show)
  assert.throws(() => readFolio(show))
  assert.throws(() => folioCode(show))
  assert.equal(validatedMix(show, new Set(), pool), undefined)
  assert.equal(validatedMix(composeMix([pool[1]], true), mine, pool), undefined)
  assert.equal(validatedMix({ ...show, title: ' ' }, mine, pool), undefined)
  const edited = { ...show, cover: pool[0], frames: { [pool[0]]: initialFrame } }
  const reduced = filteredMix(edited, mine, pool.slice(1))
  assert.deepEqual(folioIds(reduced), [seeds[0], pool[1]])
  assert.equal(reduced.cover, seeds[0])
  assert.equal(reduced.frames, undefined)
  assert.equal(validatedMix(edited, mine, pool.slice(1)), undefined)
  const base = composeMix(seeds, true)
  const moved = composeMix(moveMixed(seeds, 0, 10), true, base, true)
  assert.deepEqual(moved.sections[1].ids[4], seeds[0])
  assert.equal(moved.cover, seeds[0])
  assert.deepEqual(moveMixed(seeds, 0, -1), seeds)
})
test('all six readers keep local photos scoped and display neutral captions only', () => {
  for (const zh of [true, false]) {
    const privateArt = privatePlates(photos, zh, false, index)
    assert.throws(() => folioArt(seeds[0]))
    assert.throws(() =>
      folioPath({ ...folioArt(seeds[0], privateArt), url: 'https://invalid.example/' }),
    )
    assert.equal(
      privatePlates([{ ...photos[0], src: 'https://invalid.example/' }], zh, false, index).size,
      0,
    )
    for (const layout of layoutKeys) {
      const rendered = renderToStaticMarkup(
        createElement(FolioView, {
          folio: { ...show, layout },
          privateArt,
          tools: { zh, open: noop },
        }),
      )
      assert.ok(rendered.includes(photos[0].src))
      assert.ok(rendered.includes(path(byId[pool[0]])))
      assert.ok(rendered.includes(zh ? '个人图库' : 'My library'))
      assert.doesNotMatch(rendered, /secret-|art\/local-|#folio=/)
    }
  }
  assert.equal(byId[seeds[0]], undefined)
})
test('studio offers an explicit local save action only outside guest mode', () => {
  const props = { index, close: noop, save: async () => true }
  const local = renderToStaticMarkup(
    createElement(MixedStudio, { ...props, photos, seeds: seeds.slice(0, 2), zh: false }),
  )
  assert.ok(local.includes('Save locally') && local.includes(photos[0].src))
  assert.match(local, /data-unsaved="true"/)
  const saved = renderToStaticMarkup(
    createElement(MixedStudio, {
      ...props,
      photos,
      seeds: [],
      existing: { id: 'mix-1', at: 0, value: readPrivateFolio(show, mine) },
      zh: false,
    }),
  )
  assert.doesNotMatch(saved, /data-unsaved/)
  assert.ok(saved.includes('Saved on this device'))
  const demo = renderToStaticMarkup(
    createElement(MixedStudio, {
      ...props,
      photos: [guest],
      seeds: [guest.id],
      guest: true,
      zh: true,
    }),
  )
  assert.ok(demo.includes('示例模式') && demo.includes(guest.src))
  assert.doesNotMatch(demo, /保存到本机|data:image|data-unsaved/)
  const empty = renderToStaticMarkup(
    createElement(MixedStudio, { ...props, photos: [], seeds: [], zh: false }),
  )
  assert.doesNotMatch(empty, /art\/local-|data:image/)
})
test('PNG reads private data only via scoped plates, with no title or album text', async (t) => {
  const words: string[] = [],
    sources: string[] = []
  const ctx = {
    font: '',
    measureText: (value: string) => ({ width: value.length * 15 }),
    scale() {},
    fillRect() {},
    fillText(value: string) {
      words.push(value)
    },
    drawImage(image: { src: string }) {
      sources.push(image.src)
    },
  }
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx,
    toBlob(done: (png: Blob) => void) {
      done(new Blob(['png'], { type: 'image/png' }))
    },
  }
  class MockImage {
    src = ''
    naturalWidth = 1000
    naturalHeight = 900
    async decode() {}
  }
  const { document, Image } = globalThis
  Object.assign(globalThis, { document: { createElement: () => canvas }, Image: MockImage })
  t.after(() => {
    Object.assign(globalThis, { document, Image })
  })
  await assert.rejects(folioPNG(show, false))
  await folioPNG(show, false, undefined, privatePlates(photos, false, false, index))
  assert.deepEqual(sources, [
    photos[0].src,
    photos[0].src,
    path(byId[pool[0]]),
    path(byId[pool[1]]),
  ])
  assert.match(words.join(''), /My library/)
  assert.doesNotMatch(words.join(''), /secret-/)
})
