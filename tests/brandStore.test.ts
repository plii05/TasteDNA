import test from 'node:test'
import assert from 'node:assert/strict'
import { all } from '../lib/gallery'
import { suggestKit, contrast } from '../lib/brandEngine'
import {
  addBrand,
  blankShelf,
  brandMood,
  defaultFocus,
  folioTheme,
  kitLimit,
  packBrand,
  readBrand,
  removeBrand,
  unpackBrand,
  type Project,
} from '../lib/brandStore'
import { createDoc, fileData, notes, pics, readFile } from '../lib/moodProject'

function example(round = 0): Project {
  const { kit, ids } = suggestKit({ pool: all, positive: [], round, zh: true })
  return {
    kit,
    ids,
    copy: { title: kit.name, subtitle: '光影与日常', author: '' },
    scene: 'social',
    focus: defaultFocus(),
  }
}

test('The shelf reopens all twelve projects, updates by ID at capacity and never evicts silently', () => {
  assert.equal(kitLimit, 12)
  let shelf = readBrand(null)
  assert.deepEqual(shelf, blankShelf())
  const projects = Array.from({ length: 12 }, (_, i) => {
    const value = example(i)
    value.copy.author = '创作者 ' + i
    value.focus.social.x = i * 7
    return value
  })
  for (const [i, p] of projects.entries()) shelf = addBrand(shelf, 'kit-' + i, p)
  const restored = readBrand(JSON.stringify(shelf))
  assert.equal(restored.items.length, 12)
  assert.equal(restored.active, 'kit-11')
  for (const [i, p] of projects.entries()) {
    assert.deepEqual(restored.items.find((row) => row.id === 'kit-' + i)?.project, p)
  }
  assert.throws(() => addBrand(restored, 'extra', example()))
  const changed = addBrand(restored, 'kit-5', example(3))
  assert.equal(changed.items.length, 12)
  assert.equal(changed.active, 'kit-5')
  assert.deepEqual(changed.items[0], { id: 'kit-5', project: example(3) })
  assert.deepEqual(restored, shelf)
  assert.equal(removeBrand(changed, 'kit-3').active, 'kit-5')
  const withoutActive = removeBrand(changed, 'kit-5')
  assert.equal(withoutActive.active, 'kit-11')
  assert.equal(withoutActive.items.length, 11)
  assert.deepEqual(removeBrand(addBrand(blankShelf(), 'only', example()), 'only'), blankShelf())
})

test('Saving and importing preserve independent crops, text, colors and selected scene', () => {
  const p = example()
  p.copy = { title: '光影与日常 · Édition', subtitle: '雾中的森林与海岸', author: '作者' }
  p.scene = 'poster'
  p.focus.wallpaper.x = 0
  p.focus.social.y = 100
  p.focus.poster.zoom = 2.5
  assert.deepEqual(p.focus.portfolio, { x: 50, y: 50, zoom: 1 })
  const raw = packBrand(p)
  const parsed = unpackBrand(raw)
  const saved = addBrand(blankShelf(), 'summer', p)
  assert.deepEqual(parsed, p)
  assert.deepEqual(saved.items[0].project, p)
  p.ids.reverse()
  p.kit.colors[0] = '#112233'
  p.copy.author = ''
  p.focus.social.y = 0
  assert.deepEqual(saved.items[0].project, parsed)
  parsed.focus.social.y = 50
  assert.equal(saved.items[0].project.focus.social.y, 100)
  assert.deepEqual(unpackBrand(raw), saved.items[0].project)
})

test('Reject malformed styles, injected fields, invalid images, broken crops and invalid envelopes', () => {
  const p = example()
  const envelope = JSON.parse(packBrand(p))
  for (const invalid of [
    null,
    [],
    { ...envelope, format: 'TasteDNA/moodboard' },
    { ...envelope, version: '1' },
    { ...envelope, version: 2 },
    { ...envelope, history: [] },
    JSON.parse('{"__proto__":{},"version":1}'),
  ])
    assert.throws(() => unpackBrand(JSON.stringify(invalid)))
  assert.throws(() => unpackBrand(' '.repeat(16000) + packBrand(p)))
  assert.throws(() => unpackBrand('{'))
  const broken = [
    null,
    [],
    { ...p, secret: 'value' },
    { ...p, scene: 'web' },
    ...[
      [],
      ['__proto__'],
      ['constructor'],
      ['unknown'],
      [p.ids[0], p.ids[0]],
      [...p.ids, all[0].id],
    ].map((ids) => ({ ...p, ids })),
    ...[
      { colors: p.kit.colors.slice(0, 4) },
      { colors: [...p.kit.colors, '#000000'] },
      { colors: ['url(https://invalid.test)', ...p.kit.colors.slice(1)] },
      { name: '  ' },
      { name: 'a'.repeat(41) },
      { face: 'url(x)' },
      { composition: 'free' },
      { space: 'large' },
      { align: 'right' },
    ].map((patch) => ({ ...p, kit: { ...p.kit, ...patch } })),
    ...[
      { title: 'a'.repeat(49) },
      { subtitle: 'a'.repeat(81) },
      { author: 'a'.repeat(33) },
      { author: 'x\u0000y' },
      { text: 123 },
    ].map((patch) => ({ ...p, copy: { ...p.copy, ...patch } })),
    { ...p, focus: { social: p.focus.social } },
    ...[
      { x: -1 },
      { y: 101 },
      { zoom: 0.99 },
      { zoom: 2.51 },
      { zoom: '1' },
      { zoom: null },
      { x: null },
      { extra: true },
    ].map((patch) => ({ ...p, focus: { ...p.focus, poster: { ...p.focus.poster, ...patch } } })),
  ]
  for (const project of broken) {
    assert.throws(() => unpackBrand(JSON.stringify({ ...envelope, project })))
    assert.throws(() => readBrand(JSON.stringify({ active: 'x', items: [{ id: 'x', project }] })))
  }
  const malformed = example()
  malformed.focus.poster.x = NaN
  assert.throws(() => packBrand(malformed))
  malformed.focus.poster.x = Infinity
  assert.throws(() => packBrand(malformed))
})

test('Read failures do not silently repair duplicate keys, orphan active IDs or overlong shelves', () => {
  const row = { id: 'a', project: example() }
  for (const invalid of [
    { active: 'a', items: [] },
    { active: 'b', items: [row] },
    { active: 'a', items: [row, row] },
    { active: 'a', items: [row], other: true },
    { active: 'bad name', items: [{ ...row, id: 'bad name' }] },
    { active: 'a0', items: Array.from({ length: 13 }, (_, i) => ({ ...row, id: 'a' + i })) },
  ])
    assert.throws(() => readBrand(JSON.stringify(invalid)))
  assert.throws(() => readBrand(' '.repeat(96000) + JSON.stringify(blankShelf())))
})

test('Applying a kit preserves images, crop, text and layout, freezes swatches and respects locks', () => {
  const doc = createDoc(all.slice(0, 4), '原稿', '题注', 'collage', 'portrait')
  Object.assign(pics(doc)[0], { zoom: 1.8, fx: 0.22, fy: 0.84 })
  const { kit } = example()
  kit.align = 'center'
  const initial = structuredClone(doc),
    originalKit = structuredClone(kit)
  const applied = brandMood(doc, kit)
  assert.deepEqual(doc, initial)
  assert.deepEqual(kit, originalKit)
  assert.deepEqual(applied.swatches, kit.colors)
  assert.equal(applied.bg, kit.colors[0])
  assert.deepEqual(pics(applied), pics(initial))
  assert.equal(applied.layout, initial.layout)
  assert.equal(applied.paper, initial.paper)
  assert.equal(applied.title, initial.title)
  assert.deepEqual(
    applied.layers.map((l) => l.key),
    initial.layers.map((l) => l.key),
  )
  assert.deepEqual(
    notes(applied),
    notes(initial).map((l) => ({
      ...l,
      align: 'center',
      serif: l.key === 'headline',
      color: kit.colors[1],
    })),
  )
  assert.deepEqual(readFile(fileData(applied)), applied)
  applied.swatches![2] = '#010203'
  assert.deepEqual(kit, originalKit)
  kit.colors[1] = '#020304'
  assert.equal(applied.swatches![1], originalKit.colors[1])
  for (const layer of initial.layers) {
    const locked = structuredClone(initial)
    locked.layers.find((l) => l.key === layer.key)!.locked = true
    const before = structuredClone(locked)
    assert.throws(() => brandMood(locked, kit))
    assert.deepEqual(locked, before)
  }
})

test('Moodboard and portfolio use the same fallback ink without overwriting the requested palette', () => {
  const { kit } = example(2)
  kit.colors[1] = kit.colors[0]
  const initial = structuredClone(kit)
  const theme = folioTheme(kit)
  const mood = brandMood(createDoc(all.slice(0, 2), 'Title', 'Subtitle'), kit)
  assert.equal(theme.paper, mood.bg)
  assert.equal(theme.line, kit.colors[3])
  assert.ok(contrast(theme.ink, theme.paper) >= 4.5)
  assert.ok(notes(mood).every((n) => n.color === theme.ink))
  assert.deepEqual(kit, initial)
  assert.deepEqual(mood.swatches, kit.colors)
})
