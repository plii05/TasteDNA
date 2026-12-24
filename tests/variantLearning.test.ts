import test from 'node:test'
import assert from 'node:assert/strict'
import { all } from '../lib/gallery'
import { createDoc, idsOf } from '../lib/moodProject'
import { singleMix, sources, type Trio, type Part } from '../lib/variantTypes'
import {
  readLearning,
  learnChoice,
  forgetChoice,
  preference,
  type Memory,
} from '../lib/variantLearning'

const empty = readLearning(null)
const boards: Trio = [
  createDoc(all.slice(0, 4), '私人标题', 'sample caption', 'editorial'),
  createDoc(all.slice(8, 12), 'hidden title', 'sample caption', 'grid'),
  createDoc(all.slice(16, 20), 'long title', 'sample caption', 'collage'),
]
for (const k of sources) {
  const b = boards[k]
  b.bg = ['#e8cda7', '#0a1c27', '#d8e5fa'][k]
  b.layers = b.layers.map((l) =>
    l.kind === 'text' ? { ...l, serif: k !== 1, bold: k !== 0, font: 50 + k * 4 } : l,
  )
}
const selected = (memory: Memory, k: 0 | 1 | 2) => learnChoice(memory, boards, singleMix(k))
const mixed = learnChoice(empty, boards, { images: 0, layout: 2, colors: 1, type: 2 })
const expected = structuredClone(boards)

test('design memory starts empty and keeps only visual summaries of chosen parts', () => {
  assert.deepEqual(empty, { enabled: true, choices: [] })
  assert.equal(preference(empty, boards, true).recommended, null)
  const data = JSON.stringify(mixed)
  assert.deepEqual(readLearning(data), mixed)
  for (const doc of boards)
    for (const fragment of [doc.title, doc.bg, 'sample caption', ...idsOf(doc)])
      assert.ok(!data.includes(fragment))
  for (const [part, id] of [
    ['images', 0],
    ['layout', 2],
    ['colors', 1],
    ['type', 2],
  ] as const) {
    assert.deepEqual(mixed.choices[0][part], selected(empty, id).choices[0][part])
  }
  assert.deepEqual(boards, expected)
})

test('recommendations follow style across reordered options and independent mixes, not option letters', () => {
  const shuffled: Trio = [boards[2], boards[0], boards[1]]
  for (const k of sources) {
    const m = selected(empty, k)
    const zh = preference(m, shuffled, true),
      en = preference(m, shuffled, false)
    assert.equal(zh.recommended, (k + 1) % 3)
    assert.equal(en.recommended, zh.recommended)
    assert.ok(zh.traits.length && zh.reason !== en.reason)
    assert.doesNotMatch(en.reason, /[\u4e00-\u9fa5]/)
  }
  const from = mixed.choices[0]
  for (const name of ['layout', 'images', 'colors', 'type'] as Part[]) {
    const only = structuredClone(from)
    for (const part of ['layout', 'images', 'colors', 'type'] as Part[])
      if (part !== name) only[part].fill(null)
    const pref = preference({ enabled: true, choices: [only] }, boards, true)
    assert.equal(pref.recommended, { images: 0, layout: 2, colors: 1, type: 2 }[name])
  }
})

test('a fixed or duplicated option cannot be mistaken for a preference, or break ties by position', () => {
  const fixed: Trio = [boards[1], boards[1], boards[1]]
  assert.equal(learnChoice(empty, fixed, singleMix(0)), empty)
  assert.equal(preference(mixed, fixed, true).recommended, null)
  const sameLayouts = structuredClone(boards)
  for (const doc of sameLayouts) doc.layout = 'grid'
  const m = learnChoice(empty, sameLayouts, singleMix(1))
  assert.deepEqual(m.choices[0].layout, [null, null])
  const dup: Trio = [boards[0], boards[0], boards[1]]
  assert.equal(preference(selected(empty, 0), dup, true).recommended, null)
  const close = selected(selected(empty, 0), 1)
  assert.equal(preference(close, boards, true).recommended, null)
})

test('a paused history neither learns nor steers, and removing the last save restores prior behavior', () => {
  const paused = { ...mixed, enabled: false }
  assert.equal(selected(paused, 2), paused)
  assert.deepEqual(preference(paused, boards, false).traits, [])
  assert.equal(preference(paused, boards, false).recommended, null)
  assert.deepEqual(forgetChoice(selected(mixed, 1)), mixed)
  assert.deepEqual(forgetChoice(paused), { enabled: false, choices: [] })
  assert.equal(forgetChoice(empty), empty)
  let m = selected(empty, 1)
  for (let i = 0; i < 24; i++) m = selected(m, 2)
  assert.equal(m.choices.length, 24)
  assert.ok(
    m.choices.every((c) => JSON.stringify(c) === JSON.stringify(selected(empty, 2).choices[0])),
  )
  assert.equal(preference(m, boards, true).recommended, 2)
  assert.deepEqual(readLearning(JSON.stringify(m)), m)
})

test('local storage rejects malformed choices and any injected metadata', () => {
  const c = mixed.choices[0]
  for (const bad of ['{', '', 'null', '[]', '{"enabled":true,"choices":{},"title":"other"}'])
    assert.throws(() => readLearning(bad))
  for (const record of [
    null,
    {},
    { ...c, title: 'hidden' },
    { ...c, layout: [2, 3] },
    { ...c, colors: [101, 0, 0, 0, 0] },
    { ...c, type: [0, 0.1, 1, 2] },
    { ...c, images: [1, 2, 3] },
  ]) {
    assert.throws(() => readLearning(JSON.stringify({ enabled: true, choices: [record] })))
  }
  assert.throws(() => readLearning(JSON.stringify({ enabled: true, choices: Array(25).fill(c) })))
  assert.throws(() => readLearning(JSON.stringify({ ...mixed, debug: 'hidden' })))
})
