import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId } from '../lib/gallery'
import { rankV3 } from '../lib/rankV3'
import { assess, fixture, profiles, replay, scenarios, seedBase, summarizeV3 } from '../lib/evalV3'
import { simulator, split } from '../scripts/simulate'
import report from '../docs/rank-v3.json'

require.extensions['.css'] = () => {}
const RankEvaluation = (require('../app/RankEvaluation') as typeof import('../app/RankEvaluation'))
  .default

test('feedback never includes future candidates and labels use an independent simulated preference', () => {
  for (const [i, s] of scenarios.entries()) {
    const { input, kind, truth, seed, candidates } = fixture(i, s)
    const { train, repeat, test } = split(seed + 3)
    const inTrain = new Set(train.map((a) => a.id))
    const seen = input.exclude
    assert.equal(input.diversity, 0.35)
    assert.equal(input.history.length, s === 'cold' ? 0 : 3)
    assert.equal(input.positive.length, s === 'cold' ? 3 : 23)
    assert.equal(input.recentIds.length, s === 'cold' ? 0 : 8)
    assert.equal(new Set(input.recentIds).size, input.recentIds.length)
    assert.ok(input.recentIds.every((id) => repeat.some((a) => a.id === id)))
    assert.ok(input.positive.every((a) => seen.includes(a.id)))
    assert.ok(
      input.history.every(
        (entry) => entry.at! < input.now && entry.ids.every((id) => seen.includes(id)),
      ),
    )
    assert.ok(seen.every((id) => inTrain.has(id)))
    assert.equal(new Set(seen).size, s === 'cold' ? 3 : 126)
    assert.deepEqual(new Set(candidates), new Set(test.map((a) => a.id)))
    assert.deepEqual(
      input.pool.filter((a) => !seen.includes(a.id)).map((a) => a.id),
      candidates,
    )
    const judge = simulator(seed + (s === 'shift' ? 2 : 1), kind)
    assert.equal(truth.length, Math.round(candidates.length / 8))
    assert.ok(truth.every((id) => candidates.includes(id)))
    assert.ok(
      Math.min(...truth.map((id) => judge.score(byId[id]))) >=
        Math.max(
          ...candidates.filter((id) => !truth.includes(id)).map((id) => judge.score(byId[id])),
        ),
    )
    assert.ok(!('truth' in input))
  }
})
test('shift changes recent and future choices while holding historical feedback and candidates fixed', () => {
  const steady = fixture(2, 'steady'),
    shift = fixture(2, 'shift')
  assert.deepEqual({ ...steady.input, recentIds: [] }, { ...shift.input, recentIds: [] })
  assert.deepEqual(steady.candidates, shift.candidates)
  assert.notDeepEqual(steady.input.recentIds, shift.input.recentIds)
  assert.notDeepEqual(steady.truth, shift.truth)
})
test('top-ten scoring penalizes late hits, checks aligned sets and rejects duplicate works', () => {
  const works = all.slice(0, 11)
  const ids = works.map((a) => a.id)
  const { scores, top } = assess(works, ids, [ids[1]])
  assert.equal(scores.precision, 0.1)
  assert.equal(scores.hitRate, 1)
  assert.equal(scores.ndcg, 1 / Math.log2(3))
  assert.equal(scores.domains, new Set(works.slice(0, 10).map((a) => a.cat)).size)
  assert.ok(scores.diversity > 0 && scores.diversity <= 2)
  assert.deepEqual(top, ids.slice(0, 10))
  assert.equal(assess(works, ids, [ids[10]]).scores.hitRate, 0)
  assert.throws(() => assess(works.slice(0, 10), ids, [ids[1]]), /Candidate/)
  assert.throws(() => assess([...works.slice(0, 10), works[0]], ids, [ids[1]]), /Candidate/)
  assert.throws(() => assess([...works.slice(0, 10), all[12]], ids, [ids[1]]), /Candidate/)
  assert.throws(() => assess(works, ids, [all[12].id]), /Candidate/)
  assert.throws(() => assess(works, ids, [ids[0], ids[0]]), /Candidate/)
})
test('published report matches live rankers and paired, equal-weight profile summaries', () => {
  assert.ok(report.simulated)
  assert.equal(report.design.profiles, profiles)
  const row = replay(0, 'steady', rankV3)
  assert.throws(() => summarizeV3([row, row], seedBase), /seed/)
  for (const [i, s] of scenarios.entries()) {
    const result = report.scenarios[s]
    assert.equal(result.runs.length, profiles)
    assert.deepEqual(replay(i, s, rankV3), result.runs[i])
    for (const kind of report.design.kinds)
      assert.equal(result.runs.filter((run) => run.kind === kind).length, profiles / 3)
    assert.deepEqual(summarizeV3(result.runs as (typeof row)[], seedBase + i), result)
    assert.equal(result.counts.better + result.counts.tied + result.counts.worse, profiles)
  }
  for (const [i, steady] of report.scenarios.steady.runs.entries()) {
    const shift = report.scenarios.shift.runs[i]
    assert.equal(steady.seed, shift.seed)
    assert.deepEqual(steady.classic.top, shift.classic.top)
  }
})
test('ranking evaluation identifies synthetic data, renders all three differences and defers thumbnails', () => {
  for (const zh of [true, false]) {
    const html = renderToStaticMarkup(createElement(RankEvaluation, { zh }))
    assert.ok(html.includes(zh ? '离线模拟' : 'Offline simulation'))
    assert.ok(
      html.includes(zh ? '不能代表真实用户体验' : 'cannot establish real user satisfaction'),
    )
    assert.ok(html.includes(zh ? '下载模拟结果' : 'Download results'))
    for (const s of scenarios)
      assert.ok(html.includes(report.scenarios[s].ndcgChange.delta.toFixed(4)))
    assert.ok(html.includes(report.scenarios.steady.fusion.ndcg.toFixed(4)))
    assert.doesNotMatch(html, /<img /)
  }
})
