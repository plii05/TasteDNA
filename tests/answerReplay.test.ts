import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { replayAnswers, replayModels, replayPrefixes } from '../lib/answerReplay'
import type { Vote } from '../lib/engine'
import { rankModels } from '../lib/evalRanking'
import { all, path } from '../lib/gallery'

require.extensions['.css'] = () => {}
const { default: AnswerReplay } =
  require('../app/AnswerReplay') as typeof import('../app/AnswerReplay')

function answers(): Vote[] {
  return Array.from({ length: 20 }, (_, i) => ({
    a: all[2 * i].id,
    b: all[2 * i + 1].id,
    choice: i % 2 ? 'b' : 'a',
  }))
}

test('all four methods rank the entire unseen pool from the chosen prefix alone', () => {
  const votes = answers()
  votes[0].choice = 'skip'
  votes[1].choice = 'none'
  votes[2].choice = 'both'
  const initial = structuredClone(votes)
  for (const prefix of replayPrefixes) {
    const { rows, order, poolSize, scores, positiveCount, seed } = replayAnswers(votes, prefix)
    const pool = all.slice(2 * prefix)
    const expected = rankModels(pool, votes.slice(0, prefix), seed)
    assert.equal(poolSize, pool.length)
    assert.equal(positiveCount, prefix - 1)
    assert.equal(rows.length, 20 - prefix)
    for (const key of replayModels) {
      const ranked = expected[key].map((art) => art.id)
      assert.deepEqual(order[key], ranked)
      assert.deepEqual(new Set(ranked), new Set(pool.map((art) => art.id)))
      let hits = 0
      for (const row of rows) {
        const a = ranked.indexOf(row.a) + 1
        const b = ranked.indexOf(row.b) + 1
        const pick = a < b ? 'a' : 'b'
        const hit = votes[row.round - 1].choice === pick
        if (hit) hits++
        assert.deepEqual(row.predictions[key], { a, b, pick, hit })
      }
      assert.deepEqual(scores[key], { hits, total: rows.length, accuracy: hits / rows.length })
    }
  }
  assert.deepEqual(votes, initial)
})

test('reversing every held-out answer changes hits but leaves predictions frozen', () => {
  const votes = answers()
  const before = replayAnswers(votes)
  assert.equal(before.prefix, 10)
  for (const vote of votes.slice(10)) vote.choice = vote.choice === 'a' ? 'b' : 'a'
  const after = replayAnswers(votes)
  assert.deepEqual(before.order, after.order)
  assert.notDeepEqual(before.votes, votes)
  for (const key of replayModels) {
    assert.equal(before.scores[key].hits + after.scores[key].hits, 10)
  }
})

test('rejects overlap with any training photo and repeat exposures, even after skipped rounds', () => {
  const votes = answers()
  votes[0].choice = 'skip'
  votes[10].a = votes[1].b
  votes[11].choice = 'both'
  votes[12].b = votes[11].a
  votes[14].a = votes[13].b
  votes[15].choice = 'none'
  votes[16].choice = 'skip'
  votes[17].b = votes[0].a
  votes[18].a = votes[16].a
  const report = replayAnswers(votes)
  assert.deepEqual(report.excluded, [
    { round: 11, reason: 'training_overlap' },
    { round: 12, reason: 'non_decisive' },
    { round: 13, reason: 'repeated' },
    { round: 15, reason: 'repeated' },
    { round: 16, reason: 'non_decisive' },
    { round: 17, reason: 'non_decisive' },
    { round: 18, reason: 'training_overlap' },
    { round: 19, reason: 'repeated' },
  ])
  assert.deepEqual(
    report.rows.map((row) => row.round),
    [14, 20],
  )
  for (const key of replayModels) assert.equal(report.scores[key].total, 2)
})

test('no positive training pick and no eligible pair have separate unscored states', () => {
  const votes = answers()
  for (const vote of votes.slice(0, 10)) vote.choice = 'none'
  const empty = replayAnswers(votes)
  assert.equal(empty.status, 'no_training')
  votes[2].choice = 'both'
  assert.equal(replayAnswers(votes).positiveCount, 2)
  for (const vote of votes.slice(10)) vote.choice = 'both'
  const unscored = replayAnswers(votes)
  assert.equal(unscored.status, 'no_pairs')
  for (const report of [empty, unscored]) {
    assert.deepEqual(report.rows, [])
    for (const key of replayModels) {
      assert.deepEqual(report.scores[key], { hits: 0, total: 0, accuracy: null })
      assert.deepEqual(report.order[key], [])
    }
  }
})

test('export can reproduce every score and drops unrelated fields, invalid tests are rejected', () => {
  const votes = answers()
  const report = replayAnswers(
    votes.map((vote) => ({ ...vote, nickname: 'private' })),
    5,
  )
  const saved = JSON.parse(JSON.stringify(report))
  assert.deepEqual(saved.votes, votes)
  assert.deepEqual(replayAnswers(saved.votes, saved.prefix), saved)
  assert.throws(() => replayAnswers(votes.slice(0, 19)), RangeError)
  assert.throws(() => replayAnswers(votes, 8 as 10), RangeError)
  for (const invalid of [{ a: 'constructor' }, { a: votes[0].b }, { choice: 'left' }]) {
    assert.throws(
      () => replayAnswers([{ ...votes[0], ...invalid } as Vote, ...votes.slice(1)]),
      RangeError,
    )
  }
})

test('bilingual replay shows the actual pair, prediction marks, filter and local export only for complete tests', () => {
  const votes = answers()
  const render = (v: Vote[], zh = true, hidden: string[] = []) =>
    renderToStaticMarkup(createElement(AnswerReplay, { votes: v, zh, hidden }))
  assert.equal(render(votes.slice(0, 19)), '')
  const zh = render(votes)
  assert.match(zh, /前 10 题/)
  assert.match(zh, /第 11 题/)
  assert.match(zh, /你的选择/)
  assert.match(zh, /筛选失误题目/)
  assert.match(zh, /导出答题与排名/)
  assert.equal(zh.match(/aria-label="查看第 /g)?.length, 10)
  assert.equal(zh.match(/aria-label="预测(失误|命中)"/g)?.length, 4)
  assert.ok(zh.includes(path(all[20])) && zh.includes(path(all[21])))
  const en = render(votes, false, [votes[10].a])
  assert.match(en, /Round 11/)
  assert.match(en, /Your pick/)
  assert.match(en, /Hidden/)
  assert.match(en, /10 of 10 rounds scored/)
  assert.ok(!en.includes(path(all[20])) && en.includes(path(all[21])))
  for (const vote of votes.slice(10)) vote.choice = 'skip'
  assert.match(render(votes, false), /No eligible single picks/)
  for (const vote of votes.slice(0, 10)) vote.choice = 'none'
  assert.match(render(votes), /无法建立偏好/)
})
