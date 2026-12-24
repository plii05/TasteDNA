import assert from 'node:assert/strict'
import test from 'node:test'
import { oklab } from '../lib/colorMatch'
import { all, byId } from '../lib/gallery'
import { signals, visualAxes } from '../lib/insightSignals'
import { samplePhotos } from '../lib/photoShelf'
import type { Visual } from '../lib/reference'
import catalogue from '../lib/reference-index.json'
import { inspiration } from '../lib/styleInspiration'

const ids = all.map((item) => item.id)
const library: Record<string, Visual> = catalogue
const samples = samplePhotos((list) => list)
const profile = signals(samples)
const blocked = samples.map((p) => p.id)
const originalIds = blocked.map((id) => id.slice('local-sample-'.length))

for (const mode of ['echo', 'stretch'] as const) {
  test(
    mode + ' has stable, unique prefixes independent of visible order and input duplicates',
    () => {
      const snapshot = structuredClone({ profile, ids, blocked })
      const rows = inspiration(profile, ids, blocked, mode)
      assert.equal(rows.length, 24)
      assert.equal(new Set(rows.map((r) => r.id)).size, 24)
      assert.ok(!rows.some((r) => originalIds.includes(r.id)))
      assert.deepEqual(
        inspiration(profile, [...ids, ...ids].reverse(), originalIds, mode, 8),
        rows.slice(0, 8),
      )
      assert.deepEqual({ profile, ids, blocked }, snapshot)
      assert.ok(new Set(rows.slice(0, 6).map((r) => byId[r.id].cat)).size >= 3)
    },
  )

  test(
    mode + ' explains real catalogue percentiles and the nearest measured profile colour',
    () => {
      for (const { id, axis, from, to, hex } of inspiration(profile, ids, blocked, mode)) {
        const target = visualAxes([library[id]])
        const gaps = target.map((n, i) => Math.abs(n - profile.axes[i]))
        assert.equal(from, profile.axes[axis])
        assert.equal(to, target[axis])
        assert.equal(Math.abs(to - from), mode === 'echo' ? Math.min(...gaps) : Math.max(...gaps))
        if (mode === 'stretch') assert.ok(Math.abs(to - from) >= 20)
        const nearest = (value: string) => {
          const lab = oklab(value)
          return Math.min(
            ...library[id].palette.map((c) =>
              Math.hypot(...oklab(c.hex).map((x, i) => x - lab[i])),
            ),
          )
        }
        assert.ok(profile.palette.some((chip) => chip.hex === hex))
        assert.equal(nearest(hex), Math.min(...profile.palette.map((chip) => nearest(chip.hex))))
      }
    },
  )

  test(mode + ' never fills a depleted pool with unknown, hidden or blocked works', () => {
    const [a, b] = inspiration(profile, ids, blocked, mode, 2)
    const visible = [
      'toString',
      '__proto__',
      'constructor',
      'missing',
      a.id,
      b.id,
      a.id,
      ...originalIds,
    ]
    assert.deepEqual(inspiration(profile, visible, [b.id, ...blocked], mode), [a])
    assert.deepEqual(inspiration(profile, visible, [a.id, b.id, ...blocked], mode), [])
    assert.deepEqual(inspiration(profile, [], [], mode), [])
  })
}

test('a single source work leads its own echo but never counts as an exploration', () => {
  const source = signals([samples[0]])
  assert.equal(inspiration(source, ids, [], 'echo', 1)[0].id, originalIds[0])
  assert.deepEqual(inspiration(source, [originalIds[0]], [], 'stretch'), [])
})

test('exploration changes one dimension substantially while retaining most of the other four', () => {
  const echo = inspiration(profile, ids, blocked, 'echo', 6)
  const stretch = inspiration(profile, ids, blocked, 'stretch', 6)
  assert.ok(!stretch.some((r) => echo.some((e) => e.id === r.id)))
  const meanGaps = (rows: typeof stretch) => {
    const gaps = rows.map((row) =>
      visualAxes([library[row.id]])
        .map((n, i) => Math.abs(n - profile.axes[i]))
        .sort((a, b) => b - a),
    )
    const avg = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
    return [avg(gaps.map((x) => x[0])), avg(gaps.flatMap((x) => x.slice(1)))]
  }
  const [largest, rest] = meanGaps(stretch)
  assert.ok(largest > meanGaps(echo)[0] + 10)
  assert.ok(rest < largest / 2)
})

test('changing only the palette reranks works without using personal IDs or labels', () => {
  const single = (hex: string) => ({
    ...profile,
    palette: [{ hex, share: 1, ids: ['local-secret'] }],
  })
  const dark = inspiration(single('#101010'), ids, [], 'echo', 3)
  const light = inspiration(single('#ededed'), ids, [], 'echo', 3)
  assert.notDeepEqual(
    dark.map((r) => r.id),
    light.map((r) => r.id),
  )
  assert.ok(dark.every((r) => r.hex === '#101010'))
  assert.doesNotMatch(JSON.stringify(dark), /local-secret/)
})

test('empty, invalid and incomplete signals do not produce invented recommendations', () => {
  for (const source of [
    signals([]),
    { ...profile, axes: [1, 2] },
    { ...profile, axes: [0, 10, 100, NaN, 30] },
    { ...profile, axes: [0, 0, 0, 0, 101] },
    { ...profile, palette: [] },
    { ...profile, palette: [{ hex: 'unknown', share: 1, ids: [] }] },
    { ...profile, palette: [{ hex: '#ffabcd', share: 0, ids: [] }] },
  ])
    assert.deepEqual(inspiration(source, ids, [], 'echo'), [])
  for (const limit of [0, -3, NaN, Infinity])
    assert.deepEqual(inspiration(profile, ids, [], 'echo', limit), [])
})
