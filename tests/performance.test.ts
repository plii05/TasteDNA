import assert from 'node:assert/strict'
import test from 'node:test'
import { all, personalized, vectors, byVector, proto, unit, categories } from '../lib/gallery'
import { clearSimilarityCache, nearestClipScores } from '../lib/clipScores'
import { previousPersonalized } from '../scripts/bench-recommend'
import report from '../docs/performance.json'

const dot = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0)

test('cold and repeated CLIP rankings are identical to v0.6 across targets, feedback, categories and order', () => {
  clearSimilarityCache()
  for (const [step, diversity] of [0, 1, 0.35, 0.001, 0.999, 0.51, 0.24, 0.88].entries()) {
    const category = categories[step % categories.length]
    const pool = step % 2 ? all.filter((a) => a.cat === category) : [...all].reverse()
    const target = all[step * 7].v
    const exemplars = Array.from({ length: step * 5 }, (_, i) => all[(i * 31 + step) % all.length])
    const hidden = all.slice(0, step * 3).map((a) => a.id)
    const expected = previousPersonalized(pool, target, exemplars, hidden, diversity)
    for (const picks of [exemplars, exemplars.slice().reverse()]) {
      const output = personalized(pool, target, picks, hidden, diversity)
      assert.equal(output.length, expected.length)
      output.forEach((art, i) => assert.strictEqual(art, expected[i]))
    }
  }
})

test('ties, duplicate IDs, custom object references, all items filtered out and empty pools preserve output semantics', () => {
  const twins = [all[0], { ...all[0], v: Array(8).fill(0) }, all[1], all[1]]
  const picks = [all[0], all[0], all[1]]
  const target = Array(8).fill(0.5)
  for (const pool of [twins, []]) {
    for (const avoid of [[], twins.map((a) => a.id)]) {
      const expected = previousPersonalized(pool, target, picks, avoid, 0.4)
      const actual = personalized(pool, target, picks, avoid, 0.4)
      assert.equal(actual.length, expected.length)
      actual.forEach((a, i) => assert.strictEqual(a, expected[i]))
    }
  }
})

test('the bounded cache is symmetric, survives in-place edits, and computes uncached overflow rows directly', () => {
  clearSimilarityCache()
  const [a, b, c] = all.slice(0, 3).map((art) => vectors[art.id].slice())
  const checks = () => {
    assert.deepEqual(nearestClipScores([a, b, c], [c]), [dot(c, a), dot(c, b), dot(c, c)])
    assert.deepEqual(nearestClipScores([c], [a, b]), [Math.max(dot(a, c), dot(b, c))])
  }
  checks()
  a[500] += 1
  c[7] -= 0.5
  checks()
  const extra = Array.from({ length: all.length + 24 }, (_, i) =>
    vectors[all[i % all.length].id].slice(),
  )
  assert.deepEqual(
    nearestClipScores(extra, [a]),
    extra.map((v) => dot(a, v)),
  )
  assert.deepEqual(nearestClipScores([a], [extra.at(-1)!]), [dot(extra.at(-1)!, a)])
  checks()
  assert.deepEqual(nearestClipScores([[1, 2]], [[1, -2]]), [-3])
  delete a[7]
  assert.deepEqual(nearestClipScores([b], [a]), [dot(a, b)])
  assert(Number.isNaN(nearestClipScores([a], [b])[0]))
  a[7] = 1
  checks()
  assert.deepEqual(nearestClipScores([a], []), [-Infinity])
  assert.deepEqual(nearestClipScores([], [a]), [])
})

test('vector retrieval is independent of feed cache contents', () => {
  const query = unit(proto.vintage)
  const pool = [...all].reverse()
  const ref = pool
    .map((a) => ({ a, score: dot(unit(query), vectors[a.id]) }))
    .sort((x, y) => y.score - x.score)
    .map((x) => x.a.id)
  clearSimilarityCache()
  const result = () => byVector(pool, query).map((a) => a.id)
  assert.deepEqual(result(), ref)
  personalized(all, all[0].v, all.slice(2, 39), [], 0.4)
  assert.deepEqual(result(), ref)
})

test('timing results cover the current catalog and use ordered percentiles', () => {
  assert.equal(report.works, all.length)
  assert.equal(report.domains, categories.length)
  assert.deepEqual(
    report.cases.map((c) => c.picks),
    [5, 20, 64],
  )
  for (const row of report.cases) {
    assert.equal(row.picks + row.candidates, all.length)
    for (const { p50, p95 } of [row.baseline, row.cold, row.warm]) {
      assert.ok(p50 >= 0 && p95 >= p50 && Number.isFinite(p95))
    }
  }
})
