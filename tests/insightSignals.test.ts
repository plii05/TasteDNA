import assert from 'node:assert/strict'
import test from 'node:test'
import { oklab } from '../lib/colorMatch'
import { signals, shares, visualAxes } from '../lib/insightSignals'
import type { PersonalPhoto } from '../lib/photoTypes'
import { photoTraits } from '../lib/photoStyle'
import type { Visual } from '../lib/reference'
import catalogue from '../lib/reference-index.json'

const reference = Object.values(catalogue)
function photo(id: string, visual: Visual, w = 100, h = 100): PersonalPhoto {
  return {
    id,
    visual,
    w,
    h,
    at: 10,
    label: 'secret caption',
    src: 'secret image',
    favorite: false,
    album: 'secret album',
  }
}
function chips(id: string, palette: [string, number][]) {
  return photo(id, { ...reference[0], palette: palette.map(([hex, weight]) => ({ hex, weight })) })
}
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

test('empty scope returns a neutral data shape without inventing evidence', () => {
  assert.deepEqual(signals([]), {
    count: 0,
    palette: [],
    axes: Array(5).fill(0),
    light: Array(16).fill(0),
    symmetry: [],
    detail: [],
    formats: { portrait: [], landscape: [], square: [] },
  })
  assert.deepEqual(visualAxes([]), Array(5).fill(0))
  assert.deepEqual(shares([]), [])
  assert.deepEqual(shares([{ share: 0 }]), [0])
})

test('largest remainders preserve palette order and round to precisely 100', () => {
  for (const [weights, rounded] of [
    [[1], [100]],
    [
      [1, 1, 1],
      [34, 33, 33],
    ],
    [
      [0.236, 0.764],
      [24, 76],
    ],
    [
      [0.2, 0.3, 0.2, 0.29999],
      [20, 30, 20, 30],
    ],
    [
      [0, 0.1, 0.7, 0.1, 0.1],
      [0, 10, 70, 10, 10],
    ],
  ])
    assert.deepEqual(shares(weights.map((share) => ({ share }))), rounded)
})

test('each image receives equal weight, neighboring colors merge and evidence ranks by area', () => {
  const a = chips('a', [
    ['#ff0000', 0.25],
    ['#fd0101', 0.25],
    ['#0000ff', 0.5],
  ])
  const b = { ...chips('b', [['#ff0000', 0.99999]]), w: 1440, h: 1000, favorite: true }
  const source = [a, b]
  const before = structuredClone(source)
  const report = signals(source)
  assert.deepEqual(report.palette, [
    { hex: '#ff0000', share: 0.75, ids: ['b', 'a'] },
    { hex: '#0000ff', share: 0.25, ids: ['a'] },
  ])
  assert.deepEqual(signals([b, a]).palette, report.palette)
  assert.deepEqual(source, before)
  assert.ok(!JSON.stringify(report).includes('secret'))
})

test('one group per measured family with deterministic ties, including a single monochrome image', () => {
  const gray = chips('gray', [
    ['#999999', 0.6],
    ['#9A9A9A', 0.4],
  ])
  assert.deepEqual(signals([gray]).palette, [{ hex: '#999999', share: 1, ids: ['gray'] }])
  const rgb = chips('rgb', [
    ['#FF0000', 1 / 3],
    ['#0000ff', 1 / 3],
    ['#00ff00', 1 / 3],
  ])
  const tones = signals([rgb]).palette
  assert.deepEqual(
    tones.map((t) => t.hex),
    ['#0000ff', '#00ff00', '#ff0000'],
  )
  assert.deepEqual(shares(tones), [34, 33, 33])
  assert.deepEqual(
    signals([
      chips('rgb', [
        ['#00ff00', 1 / 3],
        ['#0000ff', 1 / 3],
        ['#ff0000', 1 / 3],
      ]),
    ]).palette,
    tones,
  )
})

test('a full 120-photo scope stays bounded, deterministic, distinct and supported by real swatches', () => {
  const photos = reference.slice(40, 160).map((v, i) => photo('p' + i, v))
  const { palette, count } = signals(photos)
  assert.equal(count, 120)
  assert.equal(palette.length, 5)
  assert.equal(sum(shares(palette)), 100)
  assert.ok(Math.abs(sum(palette.map((tone) => tone.share)) - 1) < 1e-12)
  assert.deepEqual(signals(photos.slice().reverse()).palette, palette)
  assert.deepEqual(new Set(palette.flatMap((t) => t.ids)), new Set(photos.map((p) => p.id)))
  for (const [i, t] of palette.entries()) {
    assert.ok(t.share > 0 && t.share <= 1)
    if (i) assert.ok(t.share <= palette[i - 1].share)
    assert.equal(t.ids.length, new Set(t.ids).size)
    assert.ok(
      photos.some((p) => t.ids.includes(p.id) && p.visual.palette.some((c) => c.hex === t.hex)),
    )
    for (const other of palette.slice(0, i)) {
      const a = oklab(t.hex),
        b = oklab(other.hex)
      assert.ok(Math.hypot(...a.map((x, index) => x - b[index])) > 0.065)
    }
  }
})

test('gallery and photo percentiles use one scale, averaging individual ranks before rounding', () => {
  assert.deepEqual(visualAxes(reference), [50, 50, 50, 50, 50])
  const photos = reference.slice(0, 17).map((v, i) => photo('id' + i, v))
  const input = photos.map((p) => p.visual)
  const ranks = photos.map(photoTraits)
  const report = signals(photos)
  assert.deepEqual(visualAxes(input), report.axes)
  assert.deepEqual(
    report.axes,
    [0, 1, 2, 3, 4].map((i) => Math.round((100 * sum(ranks.map((row) => row[i]))) / photos.length)),
  )
  const high = (axis: number) => photos.filter((_, i) => ranks[i][axis] >= 0.75).map((p) => p.id)
  assert.deepEqual(report.symmetry, high(4))
  assert.deepEqual(report.detail, high(3))
})

test('format threshold is rotation invariant, and relative lighting uses the 16 ordered cells', () => {
  const brightTop = {
    ...reference[0],
    layout: Array.from({ length: 16 }, (_, i) => (i < 8 ? 0.2 : -0.2)),
  }
  const brightLeft = {
    ...reference[0],
    layout: Array.from({ length: 16 }, (_, i) => (i % 4 < 2 ? 0.1 : -0.1)),
  }
  const photos = [
    photo('tall', brightTop, 94, 100),
    photo('wide', brightTop, 100, 94),
    photo('near-square', brightLeft, 95, 100),
    photo('rotated', brightLeft, 100, 95),
  ]
  const { formats, light } = signals(photos)
  assert.deepEqual(formats, {
    portrait: ['tall'],
    landscape: ['wide'],
    square: ['near-square', 'rotated'],
  })
  assert.deepEqual(
    light.map((n) => Math.round(100 * n)),
    [15, 15, 5, 5, 15, 15, 5, 5, -5, -5, -15, -15, -5, -5, -15, -15],
  )
  assert.ok(Math.abs(sum(light)) < 1e-12)
})
