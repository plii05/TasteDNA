import assert from 'node:assert/strict'
import test from 'node:test'
import benchmark from '../lib/benchmark.json'
import { discover } from '../lib/discovery'
import { nextPair, profile, type Art, type Vote } from '../lib/engine'
import { binaryRanking, listMetrics, pairedCI } from '../lib/evalMetrics'
import { ablations, algorithms, rankModels } from '../lib/evalRanking'
import { all, byId, categories, chosen, personalized } from '../lib/gallery'
import {
  N,
  PANEL,
  SEED,
  policies,
  referencePanel,
  sampling,
  simulate,
  simulator,
  split,
  steps,
  styles,
  summarize,
  training,
} from '../scripts/simulate'

const ids = (items: Art[]) => items.map((a) => a.id)
const exposed = (votes: Vote[]) => votes.flatMap((v) => [v.a, v.b])
const strategies = [...algorithms, ...ablations, 'comfort', 'explore'] as const

test('binary ranking discounts hits at ranks one and three and normalizes by the ideal list', () => {
  const ranking = ['a', 'b', 'c', 'd', 'e']
  const truth = new Set(['a', 'c', 'e'])
  assert.deepEqual(binaryRanking(ranking, truth, 4), {
    precision: 2 / 4,
    recall: 2 / 3,
    hitRate: 1,
    ndcg: (1 + 0.5) / (1 + 1 / Math.log2(3) + 0.5),
  })
  assert.deepEqual(binaryRanking(ranking, new Set(['a', 'b', 'c']), 2), {
    precision: 1,
    recall: 2 / 3,
    hitRate: 1,
    ndcg: 1,
  })
  assert.deepEqual(binaryRanking(ranking, new Set(['e']), 4), {
    precision: 0,
    recall: 0,
    hitRate: 0,
    ndcg: 0,
  })
})

test('rejects empty labels, invalid cutoffs, duplicate items and unscorable probes', () => {
  const truth = new Set(['a'])
  for (const k of [-1, 0, 1.5, 3, NaN]) assert.throws(() => binaryRanking(['a', 'b'], truth, k))
  assert.throws(() => binaryRanking(['a', 'a'], truth, 2))
  assert.throws(() => binaryRanking(['a', 'b'], new Set(), 2))
  const list = all.slice(0, 10)
  const relevant = new Set(ids(list))
  const pair: Vote = { a: list[0].id, b: list[1].id, choice: 'a' }
  for (const probes of [[], [{ ...pair, b: all[10].id }], [{ ...pair, choice: 'skip' as const }]]) {
    assert.throws(() => listMetrics(list, relevant, probes, []), /Invalid test pair/)
  }
  const metrics = listMetrics(list, relevant, [pair, { ...pair, choice: 'b' }], [])
  assert.equal(metrics.accuracy, 0.5)
  assert.equal(metrics.novelty, 1)
  assert.equal(metrics.ndcg, 1)
})

test('bootstrap resamples paired differences, preserves sign, and requires matched samples', () => {
  assert.deepEqual(pairedCI([0.75, 0.5, 1], [0.5, 0.25, 0.75], SEED), {
    delta: 0.25,
    low: 0.25,
    high: 0.25,
  })
  const ci = pairedCI([0, 0.5], [1, 0], SEED)
  assert.deepEqual(ci, { delta: -0.25, low: -1, high: 0.5 })
  assert.deepEqual(pairedCI([0, 0.5], [1, 0], SEED), ci)
  assert.throws(() => pairedCI([], [], SEED), /Unmatched/)
  assert.throws(() => pairedCI([1], [1, 0], SEED), /Unmatched/)
})

test('each stratified split partitions the gallery into independent training, retest and test pools', () => {
  const galleryIds = new Set(ids(all))
  for (let i = 0; i < N; i++) {
    const { train, repeat, test } = split(SEED + 97 * i + 2)
    assert.deepEqual(
      [train.length, repeat.length, test.length],
      [sampling.train, sampling.retest, sampling.heldOut],
    )
    assert.equal(test.length / 2, sampling.probes)
    for (let j = 0; j < test.length; j += 2) assert.equal(test[j].cat, test[j + 1].cat)
    assert.deepEqual(new Set(ids([...train, ...repeat, ...test])), galleryIds)
    for (const cat of categories) {
      const quarter = all.filter((a) => a.cat === cat).length / 4
      assert.deepEqual(
        [train, repeat, test].map((pool) => pool.filter((a) => a.cat === cat).length),
        [quarter, quarter, 2 * quarter],
      )
    }
  }
})

test('all training policies use fresh same-domain pairs and obey their selection rules', () => {
  const { train } = split(SEED + 2)
  const { decide } = simulator(SEED + 1, 'visual')
  const seed = SEED + 3
  const histories = new Set<string>()
  const squared = (art: Art, target: number[]) =>
    art.v.reduce((s, v, i) => s + (v - target[i]) ** 2, 0)
  for (const policy of policies) {
    const votes = training(train, seed, decide, policy)
    assert.deepEqual(training(train, seed, decide, policy), votes)
    assert.equal(votes.length, 30)
    assert.equal(new Set(exposed(votes)).size, 60)
    histories.add(JSON.stringify(votes))
    for (const [i, vote] of votes.entries()) {
      const a = byId[vote.a],
        b = byId[vote.b]
      assert.ok(train.includes(a) && train.includes(b))
      assert.equal(a.cat, b.cat)
      assert.deepEqual(vote, decide(a, b))
      const prior = votes.slice(0, i)
      if (policy === 'adaptive') {
        assert.deepEqual(ids(nextPair(train, prior, [], seed)), [a.id, b.id])
      } else if (policy !== 'randomPair') {
        const used = new Set(exposed(prior))
        const options = train.filter((x) => x.cat === a.cat && !used.has(x.id))
        const prefs = profile(train, prior, [], [])
        const objective = (x: Art, y: Art) =>
          policy === 'contrast' ? squared(x, y.v) : -Math.abs(squared(x, prefs) - squared(y, prefs))
        for (const [j, x] of options.entries())
          for (const y of options.slice(j + 1))
            assert.ok(objective(a, b) + 1e-12 >= objective(x, y), policy)
      }
    }
  }
  assert.equal(histories.size, 4)
})

test('all rankers exclude both sides of every exposure and hybrid matches the default feed', () => {
  const { train } = split(SEED + 2)
  const votes = training(train, SEED + 3, simulator(SEED + 1, 'mixed').decide, 'adaptive').slice(
    0,
    20,
  )
  votes[0].choice = 'skip'
  votes[1].choice = 'none'
  votes[2].choice = 'both'
  const excluded = exposed(votes)
  const pool = all.filter((a) => !excluded.includes(a.id))
  const ranking = rankModels(all, votes, SEED)
  for (const order of Object.values(ranking)) {
    assert.equal(order.length, pool.length)
    assert.deepEqual(new Set(ids(order)), new Set(ids(pool)))
  }
  const prefs = profile(all, votes, [], [])
  const picks = chosen(votes).map((id) => byId[id])
  const feed = personalized(all, prefs, picks, excluded, 0.35)
  assert.deepEqual(ids(ranking.hybrid), ids(discover(feed, prefs, picks, 'personal', [], SEED)))
})

test('the independent popularity panel and seeded simulations reproduce the published examples', () => {
  const pop = referencePanel()
  assert.equal(pop.size, all.length)
  for (const cat of categories) {
    const wins = all.filter((a) => a.cat === cat).map((a) => pop.get(a.id)!)
    assert.ok(wins.every((n) => Number.isInteger(n) && n >= 0 && n <= PANEL))
    assert.equal(
      wins.reduce((a, b) => a + b, 0),
      (PANEL * wins.length) / 2,
    )
  }
  for (const [i, kind] of styles.entries()) {
    const run = simulate(i, pop)
    const summary = summarize([run])
    assert.equal(run.kind, kind)
    const { test: pool } = split(run.seed + 2)
    const { score } = simulator(run.seed + 1, kind)
    assert.deepEqual(
      run.truth,
      ids([...pool].sort((a, b) => score(b) - score(a)).slice(0, sampling.relevant)),
    )
    const popular = ids([...pool].sort((a, b) => pop.get(b.id)! - pop.get(a.id)!).slice(0, 10))
    for (const n of steps) {
      const example = summary[n].example
      assert.deepEqual(example, benchmark.cohorts[kind][n].example)
      if (i === 0) assert.deepEqual(example, benchmark.cohorts.all[n].example)
      assert.deepEqual(example.picks, chosen(run.train.slice(0, n)))
      assert.deepEqual(example.top.popular, popular)
      const prefix = rankModels(pool, run.train.slice(0, n), run.seed + 5)
      for (const [name, order] of Object.entries(prefix)) {
        assert.deepEqual(example.top[name as keyof typeof prefix], ids(order.slice(0, 10)))
      }
    }
  }
})

test('every cohort and checkpoint reports complete, internally consistent held-out results', () => {
  assert.equal(benchmark.source, 'simulation')
  assert.deepEqual(
    [benchmark.seed, benchmark.profiles, benchmark.referenceProfiles],
    [SEED, N, PANEL],
  )
  assert.deepEqual(benchmark.steps, steps)
  assert.deepEqual(benchmark.sampling, sampling)
  assert.equal(sampling.works, all.length)
  assert.equal(sampling.domains, categories.length)
  assert.equal(sampling.relevant / sampling.heldOut, 1 / 8)
  assert.deepEqual(new Set(Object.keys(benchmark.cohorts)), new Set(['all', ...styles]))
  for (const [name, cohort] of Object.entries(benchmark.cohorts)) {
    assert.deepEqual(Object.keys(cohort), steps.map(String))
    for (const n of steps) {
      const { models, active, example, splitCount, stability, jaccard } = cohort[n]
      assert.ok(splitCount >= 0 && splitCount <= (name === 'all' ? N : N / styles.length))
      assert.ok(stability >= 0 && stability <= 1 && jaccard >= 0 && jaccard <= 1)
      assert.deepEqual(new Set(Object.keys(models)), new Set(strategies))
      assert.deepEqual(new Set(Object.keys(active)), new Set(policies))
      assert.equal(active.adaptive.ndcg, models.hybrid.ndcg)
      assert.equal(active.adaptive.accuracy, models.hybrid.accuracy)
      assert.deepEqual(models.hybrid.ci, { delta: 0, low: 0, high: 0 })
      const { train, test: pool } = split(example.seed + 2)
      const checkIds = (values: string[], expected: number, source: Art[]) => {
        assert.equal(values.length, expected)
        assert.equal(new Set(values).size, expected)
        assert.ok(values.every((id) => source.includes(byId[id])))
      }
      checkIds(example.picks, n, train)
      checkIds(example.truth, sampling.relevant, pool)
      for (const key of strategies) {
        checkIds(example.top[key], 10, pool)
        const { ci, ...metrics } = models[key]
        assert.ok(Object.values(metrics).every((x) => x >= 0 && x <= 1))
        assert.ok(Math.abs(ci.delta - (metrics.ndcg - models.hybrid.ndcg)) < 2e-6)
        assert.ok(ci.low <= ci.delta && ci.delta <= ci.high)
        // The report independently rounds both ratios to six decimal places.
        const roundingError = (10 + sampling.relevant) * 0.5e-6 + Number.EPSILON * 10
        assert.ok(
          Math.abs(metrics.precision * 10 - metrics.recall * sampling.relevant) <= roundingError,
        )
        if (name === 'all') {
          const mean =
            styles.reduce((s, k) => s + benchmark.cohorts[k][n].models[key].ndcg, 0) / styles.length
          assert.ok(Math.abs(mean - metrics.ndcg) < 1.1e-6)
        }
      }
    }
  }
})
