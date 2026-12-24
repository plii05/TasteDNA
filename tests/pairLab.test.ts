import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, categories, tags, path } from '../lib/gallery'
import { oklab } from '../lib/colorMatch'
import { firstPair, pairPool, editPair, pairEvidence, nearestInk } from '../lib/pairLab'
require.extensions['.css'] = () => {}
const { default: PairLab } = require('../app/PairLab') as typeof import('../app/PairLab')
const base = { focus: [], positive: [], target: Array(8).fill(0.5), hidden: [], muted: [] }
const noop = () => {}
test('anchor order is explicit work, selected works, confirmed likes, then samples with distinct IDs', () => {
  const [a, b, c] = all
  const catalog = pairPool({ ...base, anchor: a, focus: [b, a], positive: [b, c] })
  assert.deepEqual(catalog.choices.slice(0, 3), [a, b, c])
  assert.deepEqual(catalog.target, base.target)
  const without = pairPool({ ...base, anchor: a, focus: [b, a], positive: [b, c], hidden: [a.id] })
  assert.equal(without.choices[0], b)
  assert.equal(firstPair(without, a), undefined)
  assert.equal(pairPool(base).target, undefined)
})
test('each domain can lead a deterministic five-work set across five different fields', () => {
  const data = pairPool(base)
  for (const cat of categories) {
    const lead = all.find((a) => a.cat === cat)!
    for (const mode of ['color', 'mood', 'contrast'] as const) {
      const result = firstPair(data, lead, mode)!
      assert.equal(result.main, lead)
      assert.deepEqual(firstPair(data, lead, mode), result)
      assert.equal(new Set([lead, ...result.pieces].map((a) => a.cat)).size, 5)
      assert.equal(new Set([lead, ...result.pieces].map((a) => a.id)).size, 5)
      assert.ok(lead.palette.includes(result.ink))
    }
  }
})
test('chip evidence is the actual nearest Oklab swatch rather than an invented matching color', () => {
  const data = pairPool(base),
    initial = firstPair(data)!
  const refs = initial.main.palette.map((ink) => editPair(data, initial, { type: 'ink', ink }))
  assert.ok(new Set(refs.map((s) => s.pieces[0].id)).size > 1)
  for (const ref of refs) {
    for (const art of ref.pieces) {
      const color = oklab(ref.ink)
      const min = Math.min(
        ...art.palette.map((hex) => Math.hypot(...oklab(hex).map((c, i) => c - color[i]))),
      )
      const ev = pairEvidence(ref, art, true)
      assert.ok(art.palette.includes(ev.hex!))
      assert.equal(ev.copy, ev.hex!.toUpperCase())
      assert.equal(nearestInk(art, ref.ink).gap, min)
    }
  }
  assert.equal(editPair(data, initial, { type: 'ink', ink: 'not a swatch' }), initial)
})
test('brightness contrast shows the actual differences and creates stronger contrasts than shared mood', () => {
  const data = pairPool(base),
    initial = firstPair(data)!
  const mood = editPair(data, initial, { type: 'mode', mode: 'mood' })
  const contrast = editPair(data, mood, { type: 'mode', mode: 'contrast' })
  const anchor = Math.round(100 * initial.main.v[2])
  const gap = (a: typeof initial.main) => Math.abs(Math.round(100 * a.v[2]) - anchor)
  assert.ok(
    contrast.pieces.reduce((s, a) => s + gap(a), 0) > mood.pieces.reduce((s, a) => s + gap(a), 0),
  )
  for (const art of contrast.pieces) {
    assert.ok(pairEvidence(contrast, art, false).copy.includes(String(gap(art))))
    assert.ok(pairEvidence(contrast, art, true).copy.includes(String(gap(art))))
  }
  assert.notDeepEqual(initial.pieces, mood.pieces)
})
test('pins survive swatches, mode switches, changes and rotations, with immutable one-step states', () => {
  const data = pairPool(base),
    initial = firstPair(data)!
  const [fixed, next] = initial.pieces
  const pinned = editPair(data, initial, { type: 'pin', cat: fixed.cat })
  const mode = editPair(data, pinned, { type: 'mode', mode: 'contrast' })
  const color = editPair(data, mode, { type: 'ink', ink: mode.main.palette[0] })
  const rotated = editPair(data, color, { type: 'rotate' })
  for (const ref of [pinned, mode, color, rotated]) {
    assert.equal(ref.pieces[0], fixed)
    assert.deepEqual(ref.fixed, [fixed.id])
  }
  assert.deepEqual(initial.fixed, [])
  assert.equal(editPair(data, rotated, { type: 'rotate', cat: fixed.cat }), rotated)
  const available = categories.find(
    (c) => ![rotated.main, ...rotated.pieces].some((a) => a.cat === c),
  )!
  assert.equal(
    editPair(data, rotated, { type: 'change', cat: fixed.cat, next: available }),
    rotated,
  )
  assert.equal(editPair(data, rotated, { type: 'change', cat: next.cat, next: fixed.cat }), rotated)
  const changed = editPair(data, rotated, { type: 'change', cat: next.cat, next: available })
  assert.equal(changed.pieces[1].cat, available)
  assert.equal(changed.pieces[0], fixed)
  assert.equal(changed.pieces[2], rotated.pieces[2])
  assert.equal(changed.pieces[3], rotated.pieces[3])
  const other = editPair(data, changed, { type: 'main', id: data.choices[1].id })
  assert.equal(other.main, data.choices[1])
  assert.deepEqual(other.fixed, [])
})
test('per-field cycling stays in its top ten and leaves every other slot unchanged', () => {
  const data = pairPool(base),
    initial = firstPair(data)!
  let result = initial
  const picked = new Set<string>()
  for (let i = 0; i < 10; i++) {
    picked.add(result.pieces[0].id)
    result = editPair(data, result, { type: 'rotate', cat: result.pieces[0].cat })
    assert.deepEqual(result.pieces.slice(1), initial.pieces.slice(1))
  }
  assert.equal(picked.size, 10)
  assert.deepEqual(result, initial)
})
test('muted and hidden works cannot reenter through supplied anchors, fallback or an exhausted field', () => {
  const [a, b] = all
  const hidden = [a.id],
    muted = tags(b).slice(0, 1)
  const data = pairPool({ ...base, anchor: a, focus: [b], positive: [a, b], hidden, muted })
  for (const work of [...data.choices, ...[...data.pool.values()].flat()]) {
    assert.notEqual(work.id, a.id)
    assert.ok(!tags(work).includes(muted[0]))
  }
  const keep = [a, byId.r172894]
  const limited = pairPool({
    ...base,
    anchor: a,
    hidden: all.filter((art) => !keep.includes(art)).map((art) => art.id),
  })
  const sparse = firstPair(limited)!
  assert.deepEqual(sparse.pieces, [byId.r172894])
  assert.equal(editPair(limited, sparse, { type: 'rotate' }), sparse)
  assert.equal(firstPair(pairPool({ ...base, hidden: all.map((art) => art.id) })), undefined)
})
test('the pairing panel renders real works in both languages including a useful all-hidden state', () => {
  for (const zh of [true, false]) {
    const render = (hidden: string[]) =>
      renderToStaticMarkup(
        createElement(PairLab, {
          ...base,
          tools: { zh, open: noop, toggle: noop, saved: [] },
          hidden,
          book: noop,
          save: noop,
          find: noop,
        }),
      )
    const result = render([])
    const pair = firstPair(pairPool(base))!
    for (const art of [pair.main, ...pair.pieces]) assert.ok(result.includes(path(art)))
    assert.ok(result.includes(zh ? '制作主题画册' : 'Make a book'))
    assert.ok(result.includes(zh ? '保存灵感板' : 'Save board'))
    const empty = render(all.map((a) => a.id))
    assert.ok(empty.includes(zh ? '没有可用的主图' : 'No anchor available'))
    assert.ok(!empty.includes('<img'))
  }
})
