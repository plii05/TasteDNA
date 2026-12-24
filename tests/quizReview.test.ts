import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all } from '../lib/gallery'
import { nextPair, profile, type Vote } from '../lib/engine'
import { changeAnswer, previewAnswers, reviewRounds } from '../lib/quizReview'

require.extensions['.css'] = () => {}
const { default: QuizReview } = require('../app/QuizReview') as typeof import('../app/QuizReview')
const { Quiz } = require('../app/QuizStage') as typeof import('../app/QuizStage')
const mix: Vote['choice'][] = ['skip', 'a', 'b', 'both', 'none']
const votes: Vote[] = Array.from({ length: 20 }, (_, i) => ({
  a: all[2 * i].id,
  b: all[2 * i + 1].id,
  choice: mix[i % mix.length],
}))
const prior = { likes: [all[10].id, all[44].id], hidden: [all[9].id, all[18].id] }

test('changing a past choice keeps the original pair order, source answers and progress', () => {
  const before = structuredClone(votes)
  const first = changeAnswer(votes, 0, 'b')
  const revised = changeAnswer(first, 16, 'both')
  assert.deepEqual(votes, before)
  assert.deepEqual(
    revised.map(({ a, b }) => [a, b]),
    before.map(({ a, b }) => [a, b]),
  )
  assert.equal(revised[16].choice, 'both')
  assert.equal(first[16].choice, 'a')
  assert.equal(revised[0].choice, 'b')
  assert.equal(changeAnswer(revised, 0, 'b'), revised)
  assert.deepEqual(reviewRounds(votes, revised, 'skip'), [0, 5, 10, 15])
  assert.deepEqual(reviewRounds(votes, revised, 'edited'), [0, 16])
  assert.deepEqual(reviewRounds(votes, changeAnswer(revised, 0, 'skip'), 'edited'), [16])
  for (const choice of mix) assert.equal(reviewRounds(votes, revised, choice).length, 4)
})

test('profile preview includes the same board and hidden inputs as the main profile, draft preview does not', () => {
  const after = changeAnswer(changeAnswer(votes, 0, 'both'), 3, 'none')
  for (const context of [prior, undefined]) {
    const preview = previewAnswers(votes, after, context)
    assert.equal(preview.edits, 2)
    const scores = (items: Vote[]) =>
      profile(all, items, context?.likes ?? [], context?.hidden ?? []).map((x) =>
        Math.round(x * 100),
      )
    assert.deepEqual(
      preview.scores.map((row) => row.start),
      scores(votes),
    )
    assert.deepEqual(
      preview.scores.map((row) => row.end),
      scores(after),
    )
    assert.ok(preview.scores.some((row) => row.start !== row.end))
  }
  assert.equal(previewAnswers(votes, votes, prior).edits, 0)
})

test('completed reviews require at least one visible pick, but drafts may contain only skipped pairs', () => {
  const empty = votes.map((v): Vote => ({ ...v, choice: 'skip' }))
  assert.equal(previewAnswers(votes, empty).valid, true)
  assert.equal(previewAnswers(votes, empty, prior).valid, false)
  const dismissed = changeAnswer(empty, 4, 'b')
  assert.equal(previewAnswers(votes, dismissed, prior).valid, false)
  assert.equal(previewAnswers(votes, changeAnswer(dismissed, 4, 'both'), prior).valid, true)
  assert.equal(previewAnswers(votes, changeAnswer(empty, 0, 'none'), prior).valid, false)
})

test('resuming a revised adaptive test can change the next pair without reusing shown images', () => {
  const earlier = votes.slice(0, 9)
  const revised = earlier.map((_, i) => changeAnswer(earlier, i, 'both'))
  const shown = new Set(earlier.flatMap(({ a, b }) => [a, b]))
  const pick = (v: Vote[]) => nextPair(all, v, [], 85).map((a) => a.id)
  const next = pick(earlier)
  const results = revised.map(pick)
  assert.ok(results.every((pair) => pair.every((id) => !shown.has(id))))
  assert.ok(results.some((pair) => pair.join() !== next.join()))
})

test('review shows all pairs, all eight axes and the correct action in each mode', () => {
  const render = (zh: boolean, done: boolean) =>
    renderToStaticMarkup(
      createElement(QuizReview, {
        zh,
        prior: done ? prior : undefined,
        votes: done ? votes : votes.slice(0, 7),
        apply() {},
        close() {},
      }),
    )
  for (const done of [true, false]) {
    const html = render(true, done)
    assert.match(html, /回看与改选/)
    assert.equal((html.match(/aria-current=/g) ?? []).length, done ? 20 : 7)
    assert.equal((html.match(/data-changed=/g) ?? []).length, 8)
    assert.match(html, done ? /更新画像/ : /保存并继续/)
    assert.match(render(false, done), done ? /Update DNA/ : /Save and resume/)
    assert.match(html, /<button class="primary" disabled=""/)
  }
  const quiz = (count: number) =>
    renderToStaticMarkup(
      createElement(Quiz, {
        zh: true,
        session: { seed: 85, cats: [], votes: votes.slice(0, count) },
        exit() {},
        update() {},
        restart() {},
      }),
    )
  assert.doesNotMatch(quiz(0), /回看与改选/)
  assert.match(quiz(1), /回看与改选/)
  assert.match(quiz(19), /回看与改选/)
})
