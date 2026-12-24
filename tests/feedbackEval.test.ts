import assert from 'node:assert/strict'
import test from 'node:test'
import report from '../docs/feedback-eval.json'
import { cases, feedbackFixture, feedbackReplay, summarizeFeedback } from '../lib/feedbackEval'
import { learnFeed } from '../lib/feedbackRank'
import { rankV3 } from '../lib/rankV3'
import { binaryRanking } from '../lib/evalMetrics'
import { reasons } from '../lib/feedbackMemory'
import { split } from '../scripts/simulate'

test('simulated reactions, quizzes and recent opens never come from the forecast pool', () => {
  const f = feedbackFixture(3)
  const { train, repeat, test } = split(f.seed)
  const trainSet = new Set(train.map((a) => a.id))
  const otherSet = new Set(repeat.map((a) => a.id))
  const candidates = new Set(test.map((a) => a.id))
  assert.deepEqual(new Set(f.input.pool.map((a) => a.id)), candidates)
  assert.equal(candidates.size, 304)
  assert.ok(f.input.positive.every((a) => trainSet.has(a.id)))
  assert.ok(f.input.history!.every((day) => day.ids.every((id) => trainSet.has(id))))
  assert.equal(f.input.recentIds!.length, 8)
  assert.ok(f.input.recentIds!.every((id) => otherSet.has(id)))
  assert.ok(f.panel.every((id) => otherSet.has(id) && !f.input.recentIds!.includes(id)))
  assert.equal(f.panel.length, 104)
  assert.ok(!('truth' in f.input))
  for (const name of cases) {
    const { truth, feedback } = f.scenarios[name]
    assert.equal(new Set(truth).size, 38)
    assert.ok(truth.every((id) => candidates.has(id)))
    assert.equal(new Set(feedback.map((x) => x.id)).size, 6)
    assert.ok(
      feedback.every(
        (e, i) =>
          f.panel.includes(e.id) &&
          !candidates.has(e.id) &&
          e.at <= f.input.now! &&
          (!i || feedback[i - 1].at < e.at),
      ),
    )
    const marks = feedback.map((e) => Object.entries(e.marks))
    assert.ok(
      marks.every(
        (m) => m.length === 1 && reasons.some((k) => m[0][0] === k) && Math.abs(m[0][1]) === 1,
      ),
    )
    if (name !== 'noisy') assert.equal(marks.filter((m) => m[0][1] > 0).length, 3)
  }
  const { steady, shift, noisy } = f.scenarios
  assert.notDeepEqual(steady.truth, shift.truth)
  assert.deepEqual(noisy.truth, shift.truth)
  let flips = 0
  noisy.feedback.forEach((e, i) => {
    const original = shift.feedback[i]
    assert.equal(e.id, original.id)
    assert.equal(e.at, original.at)
    assert.deepEqual(Object.keys(e.marks), Object.keys(original.marks))
    if (Object.values(e.marks)[0] !== Object.values(original.marks)[0]) flips++
  })
  assert.equal(flips, 2)
})

test('prefix replay starts from unmodified v3 and scores only the held-out top ten', () => {
  const fixture = feedbackFixture(7)
  const base = rankV3(fixture.input).items
  const before = base.slice(0, 10)
  const replay = feedbackReplay(7)
  for (const name of cases) {
    const { truth, feedback } = fixture.scenarios[name]
    for (const [i, step] of [0, 1, 3, 6].entries()) {
      const items = learnFeed(base, feedback.slice(0, step), fixture.input.now).items
      assert.equal(items.length, 304)
      assert.deepEqual(new Set(items), new Set(base))
      const first = items.slice(0, 10)
      const result = binaryRanking(
        first.map((a) => a.id),
        new Set(truth),
      )
      const actual = replay[name][i]
      assert.equal(actual.ndcg, result.ndcg)
      assert.equal(actual.hitRate, result.hitRate)
      assert.equal(actual.precision, result.precision)
      assert.equal(actual.domains, new Set(first.map((a) => a.cat)).size)
      assert.equal(actual.changed, first.filter((a) => !before.includes(a)).length)
    }
  }
  assert.deepEqual(replay.noisy[0], replay.shift[0])
  assert.throws(() => summarizeFeedback([replay, replay], 'steady'), /distinct/)
  assert.throws(() => summarizeFeedback([], 'steady'), /distinct/)
  const single = summarizeFeedback([replay], 'shift')
  assert.deepEqual(single[0].ndcgChange, { delta: 0, low: 0, high: 0 })
  assert.deepEqual(single[0].counts, { better: 0, tied: 1, worse: 0 })
  assert.equal(single[3].ndcgChange.low, single[3].ndcgChange.high)
})

test('the released summary reports absolute changes, uncertainty and mixed outcomes', () => {
  assert.equal(report.simulated, true)
  const { profiles, steps } = report.design
  assert.equal(profiles, 64)
  assert.deepEqual(steps, [0, 1, 3, 6])
  for (const name of cases) {
    const rows = report.scenarios[name]
    assert.deepEqual(
      rows.map((r) => r.step),
      steps,
    )
    assert.equal(rows[0].changed, 0)
    assert.equal(rows[0].counts.tied, profiles)
    for (const r of rows) {
      const { delta, low, high } = r.ndcgChange
      assert.ok(low <= high && low >= -1 && high <= 1)
      assert.ok(Math.abs(delta - (r.ndcg - rows[0].ndcg)) < 1.01e-6)
      assert.ok([r.ndcg, r.hitRate, r.precision].every((x) => x >= 0 && x <= 1))
      assert.ok(r.changed >= 0 && r.changed <= 10)
      assert.ok(r.domains >= 1 && r.domains <= 8)
      assert.equal(r.counts.better + r.counts.tied + r.counts.worse, profiles)
    }
  }
  assert.deepEqual(report.scenarios.shift[0], report.scenarios.noisy[0])
})
