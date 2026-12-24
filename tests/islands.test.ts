import test from 'node:test'
import assert from 'node:assert/strict'
import type { Art } from '../lib/engine'
import { all } from '../lib/gallery'
import { oklab } from '../lib/colorMatch'
import {
  islandColor,
  islandCover,
  islandDistance,
  islandOf,
  islandReason,
  islandText,
  islandTitle,
  nearWorks,
} from '../lib/islands'

const ids = Array.from({ length: 8 }, (_, id) => id)
const groups = ids.map((id) => all.filter((a) => islandOf(a) === id))

test('Every catalog work maps to one of eight named regions with enough variety for discovery', () => {
  assert.equal(new Set(groups.flat().map((a) => a.id)).size, 608)
  assert.deepEqual(
    groups.map((group) => group.length),
    [46, 97, 91, 79, 52, 96, 77, 70],
  )
  for (const zh of [true, false]) {
    assert.equal(new Set(ids.map((i) => islandTitle(i, zh))).size, 8)
    for (const i of ids) {
      assert.match(islandTitle(i, zh), zh ? /^[\u4e00-\u9fa5]{4,5}$/ : /^[A-Za-z ]+$/)
      assert.ok(islandText(i, zh).length > 8)
      assert.match(islandColor(i), /^#[0-9a-f]{6}$/)
    }
  }
  const avg = (g: number, axis: number) =>
    groups[g].reduce((s, a) => s + a.v[axis], 0) / groups[g].length
  for (let col = 0; col < 4; col++) assert.ok(avg(col, 2) > avg(col + 4, 2))
  for (const row of [0, 4])
    for (let col = 0; col < 3; col++) assert.ok(avg(row + col, 1) < avg(row + col + 1, 1))
  assert.ok(avg(1, 0) < 0.2 && avg(3, 0) > 0.8 && avg(6, 3) > 0.8)
})

// Re-fit independently to verify the shipped centers reproduce the catalog
// partition. This also documents how to recalibrate after a gallery update.
test('Stored assignments reproduce weighted k-means on all reference works', () => {
  const vectors = all.map((a) => {
    const colors = a.palette.map(oklab)
    const light = colors.map((c) => c[0])
    const channel = (j: number) => colors.reduce((s, c, i) => s + c[j] * (5 - i), 0) / 15
    return [
      ...a.v.slice(0, 5),
      channel(0),
      4 * channel(1) + 0.5,
      4 * channel(2) + 0.5,
      Math.max(...light) - Math.min(...light),
    ]
  })
  const weights = [1, 1, 0.9, 0.7, 0.2, 0.45, 2, 4, 0.4]
  let centers = ids.map((i) => [
    i % 4 === 0 || i % 4 === 3 ? 0.8 : 0.2,
    i % 4 < 2 ? 0.2 : 0.8,
    i < 4 ? 0.8 : 0.2,
    0.5,
    0.5,
    0.5,
    0.5,
    0.5,
    0.5,
  ])
  let partition: number[] = []
  for (let iteration = 0; iteration < 100; iteration++) {
    const next = vectors.map((v) => {
      const costs = centers.map((c) => weights.reduce((s, w, k) => s + w * (c[k] - v[k]) ** 2, 0))
      return costs.indexOf(Math.min(...costs))
    })
    if (next.every((region, i) => region === partition[i])) {
      assert.deepEqual(all.map(islandOf), next)
      return
    }
    partition = next
    centers = ids.map((i) => {
      const pts = vectors.filter((_, j) => partition[j] === i)
      return weights.map((_, k) => pts.reduce((s, p) => s + p[k], 0) / pts.length)
    })
  }
  assert.fail('Calibration did not converge')
})

test('Each cover minimizes total squared distance in its visible pool without mutating it', () => {
  assert.equal(islandCover([]), undefined)
  assert.equal(islandCover([all[0]]), all[0])
  for (const list of groups) {
    const original = list.slice()
    const cover = islandCover(list)!
    assert.ok(list.includes(cover))
    const cost = (candidate: Art) => list.reduce((s, a) => s + islandDistance(candidate, a) ** 2, 0)
    const best = cost(cover)
    assert.ok(list.every((a) => cost(a) >= best - 1e-10))
    const reversed = list.slice().reverse()
    assert.equal(islandCover([...reversed, ...list]), cover)
    assert.notEqual(islandCover(list.filter((a) => a !== cover)), cover)
    assert.deepEqual(list, original)
  }
})

test('Neighbors rank by ascending distance using only provided works and suppress repeats', () => {
  const a = all[0],
    pool = all.slice(80, 180)
  const ranked = nearWorks(a, pool, 5)
  assert.deepEqual(ranked, nearWorks(a, [a, ...pool.slice().reverse(), ...pool], 5))
  assert.equal(ranked.length, 5)
  for (let i = 0; i < ranked.length; i++) {
    assert.ok(pool.includes(ranked[i]))
    const d = islandDistance(a, ranked[i])
    assert.equal(d, islandDistance(ranked[i], a))
    assert.ok(d > 0 && Number.isFinite(d))
    assert.ok(pool.filter((b) => islandDistance(a, b) < d).length <= i)
  }
  for (const limit of [0, -1, NaN, Infinity]) assert.deepEqual(nearWorks(a, pool, limit), [])
  assert.deepEqual(nearWorks(a, [a, a], 3), [])
  assert.equal(nearWorks(a, pool, 123).length, pool.length)
})

test('The visual model distinguishes palette and contrast independently of topic or metadata', () => {
  const a = all[0],
    b = { ...a, id: 'copy', credit: 'Test', v: [...a.v.slice(0, 5), 0, 0, 0] }
  assert.equal(islandDistance(a, b), 0)
  assert.equal(islandOf(a), islandOf(b))
  const red = { ...b, palette: ['#ff0000'] },
    blue = { ...b, palette: ['#0000ff'] }
  assert.ok(islandDistance(red, blue) > 0)
  const bad = { ...b, palette: ['invalid'], v: [NaN] }
  assert.ok(Number.isFinite(islandDistance(bad, a)))
  assert.ok(ids.includes(islandOf(bad)))
})

test('Shared traits, strong differences and neutral matches have grounded bilingual wording', () => {
  const art = (warmth: number) => ({ ...all[0], v: [0.5, warmth, 0.5, 0.5, 0.5] })
  for (const zh of [true, false]) {
    assert.match(islandReason(art(0.1), art(0.2), zh), zh ? /冷/ : /cool/)
    assert.match(islandReason(art(0.1), art(0.9), zh), zh ? /冷暖差异/ : /warmth/)
    assert.match(islandReason(art(0.5), art(0.52), zh), zh ? /相近/ : /Similar/)
  }
})
