/** Reproducible microbenchmark. Run with npm run bench:recommend. */
import { performance } from 'node:perf_hooks'
import { cpus } from 'node:os'
import assert from 'node:assert/strict'
import { recommend, profile, type Art } from '../lib/engine'
import { all, categories, personalized, vectors } from '../lib/gallery'
import { clearSimilarityCache } from '../lib/clipScores'

// Frozen v0.6.0 reference. Deliberately keep its original reduce/map loops.
const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0)
export function previousPersonalized(
  pool: Art[],
  prefs: number[],
  positives: Art[],
  avoid: string[],
  diversity: number,
) {
  const ranked = recommend(pool, prefs, avoid, diversity)
  if (!positives.length) return ranked
  const semanticScores = ranked
    .map((a) => ({
      a,
      score: Math.max(...positives.map((p) => dot(vectors[p.id], vectors[a.id]))),
    }))
    .sort((a, b) => b.score - a.score)
  const places = new Map(semanticScores.map(({ a }, i) => [a.id, i]))
  const mix = 0.23 * (1 - diversity)
  return ranked
    .map((a, i) => ({ a, cost: i * (1 - mix) + mix * places.get(a.id)! }))
    .sort((x, y) => x.cost - y.cost)
    .map((t) => t.a)
}

function distribution(durations: number[]) {
  const ordered = durations.slice().sort((a, b) => a - b)
  const percentile = (q: number) => Number(ordered[Math.ceil(q * ordered.length) - 1].toFixed(3))
  return { p50: percentile(0.5), p95: percentile(0.95) }
}
export function benchmark(samples = 100) {
  const diversity = [0, 0.1, 0.35, 0.5, 0.65, 0.8, 1]
  const cases = [5, 20, 64].map((count) => {
    // A fixed, non-contiguous slice of the actual gallery, not user history.
    const picks = Array.from({ length: count }, (_, i) => all[(i * 47 + 13) % all.length])
    const excluded = picks.map((a) => a.id)
    assert.equal(new Set(excluded).size, count, 'Benchmark needs distinct picks')
    const target = profile(all, [], excluded, [])
    const rank = (f: typeof personalized, i: number) =>
      f(all, target, picks, excluded, diversity[i % diversity.length])
    const ids = (rows: Art[]) => rows.map((a) => a.id)
    // Warm up the JS engine. Accuracy assertions are outside timed regions.
    for (let i = 0; i < 21; i++) {
      const expected = ids(rank(previousPersonalized, i))
      clearSimilarityCache()
      assert.deepEqual(ids(rank(personalized, i)), expected)
      assert.deepEqual(ids(rank(personalized, i)), expected)
    }
    const times = [[], [], []] as number[][]
    const methods = [previousPersonalized, personalized, personalized]
    // Rotate measurement order to limit bias. Prime the full pair set before
    // each warm measurement using a different variety setting.
    for (let i = 0; i < samples; i++) {
      for (let j = 0; j < 3; j++) {
        const mode = (i + j) % 3
        if (mode === 1) clearSimilarityCache()
        if (mode === 2) rank(personalized, i + 1)
        const start = performance.now()
        const rows = rank(methods[mode], i)
        times[mode].push(performance.now() - start)
        assert.equal(rows.length, all.length - count)
      }
    }
    const [baseline, cold, warm] = times.map(distribution)
    return { picks: count, candidates: all.length - count, baseline, cold, warm }
  })
  return {
    node: process.version,
    platform: process.platform,
    cpu: cpus()[0]?.model,
    works: all.length,
    domains: categories.length,
    samples,
    units: 'ms',
    diversity,
    cases,
  }
}
if (require.main === module) console.log(JSON.stringify(benchmark(), null, 2))
