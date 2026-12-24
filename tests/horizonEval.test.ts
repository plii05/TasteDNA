import assert from 'node:assert/strict'
import test from 'node:test'
import reference from '../docs/feedback-eval.json'
import report from '../docs/horizon-eval.json'
import { binaryRanking, pairedCI } from '../lib/evalMetrics'
import { cases, feedbackFixture } from '../lib/feedbackEval'
import { learnFeed } from '../lib/feedbackRank'
import { horizon } from '../lib/horizon'
import { horizonReplay, summarizeHorizon } from '../lib/horizonEval'
import { rankV3 } from '../lib/rankV3'

test('first-visit scoring and repeat suppression use separate passes over the same learned list', () => {
  const fixture = feedbackFixture(8)
  const replay = horizonReplay(8)
  assert.equal(replay.seed, fixture.seed)
  const { input } = fixture
  const base = rankV3(input).items
  for (const name of cases) {
    const { feedback, truth } = fixture.scenarios[name]
    const items = learnFeed(base, feedback, input.now).items
    const params = { items, positive: input.positive, ratio: 'auto', suppress: true } as const
    const fresh = horizon({ ...params, viewed: [] })
    const viewed = [items[0].id, items[3].id, items[6].id]
    const returning = horizon({ ...params, viewed })
    const row = replay[name]
    const ids = (list: typeof items) => list.slice(0, 10).map((a) => a.id)
    for (const list of [items, fresh.items, returning.items]) {
      assert.equal(list.length, 304)
      assert.deepEqual(new Set(list), new Set(input.pool))
    }
    for (const [scores, list] of [
      [row.baseline, items],
      [row.adaptive, fresh.items],
    ] as const) {
      const expected = binaryRanking(ids(list), new Set(truth))
      assert.equal(scores.ndcg, expected.ndcg)
      assert.equal(scores.hitRate, expected.hitRate)
      assert.equal(scores.precision, expected.precision)
      assert.equal(scores.domains, new Set(list.slice(0, 10).map((a) => a.cat)).size)
    }
    assert.equal(row.changed, ids(fresh.items).filter((id) => !ids(items).includes(id)).length)
    assert.equal(row.quota, fresh.quota)
    assert.equal(row.inserted, fresh.inserted)
    assert.equal(row.revisit.before, 0.3)
    assert.equal(
      row.revisit.after,
      ids(returning.items).filter((id) => viewed.includes(id)).length / 10,
    )
  }
})

test('paired differences and counts preserve small losses before rounding', () => {
  const sample = horizonReplay(2)
  assert.throws(() => summarizeHorizon([], 'steady'), /distinct/)
  assert.throws(() => summarizeHorizon([sample, sample], 'steady'), /distinct/)
  const before = [0.4, 0.4, 0.1, 0.8]
  const after = [0.4, 0.3999999, 0.5, 0.2]
  const runs = before.map((x, seed) => ({
    ...sample,
    seed,
    steady: {
      ...sample.steady,
      baseline: { ...sample.steady.baseline, ndcg: x },
      adaptive: { ...sample.steady.adaptive, ndcg: after[seed] },
    },
  }))
  const summary = summarizeHorizon(runs, 'steady')
  assert.deepEqual(summary.counts, { better: 1, tied: 1, worse: 2 })
  assert.deepEqual(summary.ndcgChange, pairedCI(after, before, report.design.bootstrapSeed))
})

test('the released simulation retains the v3.1 six-rating baseline for every scenario', () => {
  assert.equal(report.simulated, true)
  const { profiles, feedback, candidates, depth, openedRanks } = report.design
  assert.deepEqual([profiles, feedback, candidates, depth], [64, 6, 304, 10])
  assert.deepEqual(openedRanks, [1, 4, 7])
  for (const name of cases) {
    const row = report.scenarios[name]
    const { ndcg, hitRate, precision, domains } = reference.scenarios[name].find(
      (r) => r.step === 6,
    )!
    assert.deepEqual(row.baseline, { ndcg, hitRate, precision, domains })
    const { delta, low, high } = row.ndcgChange
    assert.ok(Math.abs(delta - (row.adaptive.ndcg - ndcg)) < 1.01e-6)
    assert.ok(-1 <= low && low <= high && high <= 1)
    assert.equal(row.counts.better + row.counts.tied + row.counts.worse, profiles)
    assert.ok(row.inserted >= 0 && row.inserted <= row.quota && row.quota <= 3)
    assert.ok(row.inserted <= row.changed && row.changed <= depth)
    assert.ok(row.adaptive.domains >= 1 && row.adaptive.domains <= 8)
    assert.deepEqual(row.revisit, { before: 0.3, after: 0 })
  }
})
