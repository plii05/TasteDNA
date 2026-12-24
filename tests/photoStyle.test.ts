import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, path, tags } from '../lib/gallery'
import { spaceIndex } from '../lib/space'
import { type PersonalPhoto } from '../lib/photoTypes'
import {
  galleryMatches,
  nearbyPhotos,
  photoTraits,
  samePhoto,
  similarGroups,
  tagKeys,
  tagLabel,
} from '../lib/photoStyle'
import catalogue from '../lib/reference-index.json'
import { measure, side, type Visual } from '../lib/reference'

require.extensions['.css'] = () => {}
const { default: PhotoStudy } = require('../app/PhotoStudy') as typeof import('../app/PhotoStudy')
const noop = () => {}
const library: Record<string, Visual> = catalogue
function photo(index: number): PersonalPhoto {
  const work = all[index]
  return {
    id: 'local-sample-' + work.id,
    visual: library[work.id],
    at: 1000 + index,
    w: work.w,
    h: work.h,
    label: '',
    album: '',
    favorite: false,
    src: path(work),
  }
}
function solid(r: number, g = r, b = r): PersonalPhoto {
  const pixels = new Uint8Array(side * side * 4)
  for (let i = 0; i < pixels.length; i += 4) pixels.set([r, g, b, 255], i)
  const key = [r, g, b].join('-')
  return { ...photo(0), id: 'local-' + key, src: 'fixture-' + key, visual: measure(pixels) }
}
test('tags express only measured attributes in both languages and never assign gray prints a color cast', () => {
  const gray = solid(145),
    red = solid(255, 30, 20),
    blue = solid(12, 35, 251)
  assert.ok(tagKeys(gray).includes('monochrome'))
  for (const key of ['cool', 'warm', 'vivid', 'muted']) assert.ok(!tagKeys(gray).includes(key))
  assert.ok(tagKeys(red).includes('warm') && tagKeys(red).includes('vivid'))
  assert.ok(tagKeys(blue).includes('cool') && tagKeys(blue).includes('dark'))
  const found = new Set<string>()
  for (let i = 0; i < all.length; i++) {
    const p = photo(i),
      keys = tagKeys(p),
      raw = photoTraits(p)
    assert.equal(raw.length, 5)
    assert.ok(raw.every((n) => n >= 0 && n <= 1))
    assert.ok(keys.length > 0 && new Set(keys).size === keys.length)
    assert.ok(!(keys.includes('bright') && keys.includes('dark')))
    assert.ok(!(keys.includes('warm') && keys.includes('cool')))
    keys.forEach((k) => found.add(k))
  }
  assert.ok(found.size >= 10)
  for (const key of found) assert.notEqual(tagLabel(key, true), tagLabel(key, false))
  assert.equal(tagLabel('constructor', true), 'constructor')
})
test('full stored images are required for duplicate rejection, even when all five features and the palette agree', () => {
  const a = photo(0),
    b = { ...a, id: 'local-other', src: 'another-image' }
  assert.ok(
    samePhoto(a, {
      ...a,
      id: 'local-renamed',
      favorite: true,
      label: 'changed',
      album: 'other',
      at: 5678,
    }),
  )
  assert.ok(!samePhoto(a, b))
  assert.ok(!samePhoto(a, { ...a, w: a.w + 1 }))
  assert.ok(!samePhoto({ ...a, src: '' }, { ...b, src: '' }))
  assert.deepEqual(similarGroups([a, b], 'strict'), [
    [a, b].sort((x, y) => x.id.localeCompare(y.id)),
  ])
})
test('complete linkage avoids a chain of close pairs collapsing into a false match', () => {
  const a = solid(50),
    b = solid(70),
    c = solid(90)
  assert.equal(similarGroups([a, b], 'balanced').length, 1)
  assert.equal(similarGroups([b, c], 'balanced').length, 1)
  assert.equal(similarGroups([a, c], 'balanced').length, 0)
  const list = [a, b, c]
  assert.deepEqual(similarGroups(list, 'strict'), [])
  assert.equal(similarGroups(list, 'balanced').flat().length, 2)
  assert.equal(similarGroups(list, 'loose').flat().length, 3)
  assert.deepEqual(similarGroups([], 'strict'), [])
  assert.deepEqual(similarGroups([a], 'loose'), [])
})
test('review groups are deterministic, disjoint, and place favorite prints ahead of recent ones', () => {
  const a = solid(31),
    b = { ...a, id: 'local-second', src: 'second', favorite: true, at: 1 }
  const c = solid(244),
    d = { ...c, id: 'local-fourth', at: 2000 }
  const inputs = [a, c, d, b]
  const before = structuredClone(inputs),
    groups = similarGroups(inputs, 'balanced')
  assert.deepEqual(groups, similarGroups(inputs.slice().reverse(), 'balanced'))
  assert.equal(groups.length, 2)
  assert.deepEqual(
    groups.find((g) => g.includes(a)),
    [b, a],
  )
  assert.deepEqual(
    groups.find((g) => g.includes(d)),
    [d, c],
  )
  assert.equal(new Set(groups.flat()).size, 4)
  assert.deepEqual(nearbyPhotos(a, inputs)[0], b)
  assert.ok(!nearbyPhotos(a, inputs).includes(a))
  assert.deepEqual(inputs, before)
})
test('sample matches exclude their own source, hidden works, and muted styles in every mode', () => {
  const selected = photo(0),
    hidden = all.slice(1, 5).map((p) => p.id),
    muted = [tags(all[6])[0]]
  const index = spaceIndex({ boards: [], shortlist: [], opened: [], votes: [], hidden, muted })
  for (const mode of ['balanced', 'color', 'layout'] as const) {
    const matches = galleryMatches(selected, index.visible, mode)
    assert.ok(matches.length > 0)
    assert.deepEqual(index.visible(matches), matches)
    assert.ok(!matches.includes(all[0].id))
    assert.ok(hidden.every((id) => !matches.includes(id)))
    assert.deepEqual(
      galleryMatches(selected, () => [], mode),
      [],
    )
  }
})
test('photo study shows one local image and its five traits without other photo labels or sources', () => {
  const first = { ...photo(16), label: 'Private <day> & light', album: 'folder A' }
  const second = { ...photo(18), label: 'Unrelated photo', album: 'Other folder' }
  const index = spaceIndex({
    boards: [],
    shortlist: [],
    opened: [],
    votes: [],
    hidden: [],
    muted: [],
  })
  for (const zh of [true, false]) {
    const html = renderToStaticMarkup(
      createElement(PhotoStudy, {
        photo: first,
        photos: [first, second],
        zh,
        index,
        guest: true,
        chosen: false,
        choose: noop,
        close: noop,
        view: noop,
        save: async () => true,
        mix: noop,
        color: noop,
      }),
    )
    assert.match(html, /Private &lt;day&gt; &amp; light/)
    assert.ok(html.includes(first.src))
    assert.ok(!html.includes(second.src))
    assert.doesNotMatch(html, /Unrelated photo|Other folder/)
    assert.ok(html.includes(zh ? '加入选图' : 'Select'))
    assert.ok(html.includes(zh ? '混合策展' : 'Mix works'))
    assert.ok(html.includes(zh ? '相似照片' : 'Similar photos'))
    assert.ok(html.includes(zh ? '馆藏匹配' : 'Gallery'))
    assert.ok(html.includes(zh ? '标签是怎么来的？' : 'How are tags assigned?'))
    assert.ok(html.includes(first.visual.palette[0].hex.toUpperCase()))
    for (const value of photoTraits(first))
      assert.ok(html.includes('>' + Math.round(value * 100) + '</strong>'))
  }
})
