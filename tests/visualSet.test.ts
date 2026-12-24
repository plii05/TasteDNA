import test from 'node:test'
import assert from 'node:assert/strict'
import { describeReferences, frequentLabels, sharedPalette, rankReferences } from '../lib/visualSet'
import { visualRank, type Visual } from '../lib/reference'
import index from '../lib/reference-index.json'

const library = Object.values(index)
const photos = library.slice(0, 6)
test('multi-photo rank fusion is order independent and keeps the single-photo ranking', () => {
  const excluded = Object.keys(index).slice(0, 6)
  for (const mode of ['color', 'layout', 'balanced'] as const) {
    const ids = rankReferences(photos, index, mode, excluded)
    assert.deepEqual(ids, rankReferences(photos.slice().reverse(), index, mode, excluded))
    assert.equal(ids.length, library.length - excluded.length)
    assert.equal(new Set(ids).size, ids.length)
    assert.ok(ids.every((id) => !excluded.includes(id)))
    assert.deepEqual(rankReferences([photos[1]], index, mode), visualRank(photos[1], index, mode))
    assert.deepEqual(rankReferences([], index, mode), [])
  }
})
const solid = (v: number, hex: string): Visual => ({
  raw: Array(5).fill(v),
  palette: [{ hex, weight: 1 }],
  layout: Array(16).fill(0),
})
test('a shared palette merges near-identical swatches, without inventing new hues or modifying inputs', () => {
  const red = solid(0, '#ff0000'),
    near = solid(0, '#fd0001'),
    blue = solid(0, '#0000ff')
  const palette = sharedPalette([red, blue, near])
  assert.equal(palette.length, 2)
  assert.equal(palette[1], '#0000ff')
  assert.deepEqual(sharedPalette([near, blue, red]), palette)
  assert.deepEqual(sharedPalette([red]), ['#ff0000'])
  assert.equal(near.palette[0].weight, 1)
  assert.equal(sharedPalette(photos).length, 5)
  assert.deepEqual(sharedPalette([]), [])
})
test('measured match is based on each photo and ignores unobserved semantic dimensions', () => {
  const low = solid(0, '#000000'),
    high = solid(1, '#ffffff'),
    ref = [solid(0.5, '#aaaaaa')]
  const neutral = Array(5).fill(0.5)
  const group = describeReferences([low, high], ref, neutral)!
  assert.equal(group.match, 50)
  assert.deepEqual(group.means, neutral)
  assert.equal(group.common.length, 0)
  assert.equal(describeReferences([low], ref, [0, 0, 0, 0, 0, 1, 1, 1])!.match, 100)
  assert.equal(describeReferences([low], ref, [1, 1, 1, 1, 1, 0, 0, 0])!.match, 0)
  assert.equal(describeReferences([low], ref)!.match, null)
  assert.equal(describeReferences([low], ref, [1, 1])!.match, null)
  assert.equal(describeReferences([], ref), null)
  assert.equal(describeReferences([low], []), null)
  assert.ok(
    describeReferences([low, low, high], ref)!.common.every((c) => c.direction === 0 && c.support === 2),
  )
})
test('neighbor labels must recur across different gallery works', () => {
  assert.deepEqual(
    frequentLabels([
      ['solo', 'solo', 'red'],
      ['blue', 'red'],
      ['red', 'blue'],
    ]),
    [
      ['red', 3],
      ['blue', 2],
    ],
  )
  assert.deepEqual(frequentLabels([['a', 'a']]), [])
})
