import test from 'node:test'
import assert from 'node:assert/strict'
import { trial, summarize, tasks } from '../lib/acceptance'
import release from '../lib/release.json'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ReleaseDesk from '../app/ReleaseDesk'
const id = 'a'.repeat(32)
const answer = tasks.map((_, i) => ({
  rating: i + 1,
  duration: i ? 'under2' : 'incomplete',
  name: 'discard me',
}))
test('survey requires consent and complete, bounded, allowlisted answers', () => {
  for (const invalid of [
    answer.slice(1),
    answer.map((a) => ({ ...a, rating: 1.2 })),
    answer.map((a) => ({ ...a, duration: 'never' })),
  ]) {
    assert.throws(() => trial(id, invalid, false, true))
  }
  assert.throws(() => trial(id, answer, false, false))
  assert.throws(() => trial('name', answer, false, true))
  assert(!JSON.stringify(trial(id, answer, false, true)).includes('discard'))
})
test('survey aggregation separates missing evidence, duplicates and conflicting answers', () => {
  assert.equal(summarize([]).tasks[0].averageRating, null)
  const r = trial(id, answer, true, true)
  const summary = summarize([r, r, trial('1'.repeat(32), answer, false, true)])
  assert.equal(summary.samples, 2)
  assert.equal(summary.duplicates, 1)
  assert.equal(summary.reportedReturn, 1)
  assert.equal(summary.tasks[0].completed, 0)
  assert.equal(summary.tasks[1].duration.under2, 2)
  for (const invalid of [
    { ...r, extra: true },
    { ...r, version: 'old' },
    { ...r, returning: false },
    { ...r, tasks: r.tasks.slice().reverse() },
  ])
    assert.throws(() => summarize([r, invalid]))
})
test('release desk renders both languages without browser APIs', () => {
  for (const zh of [true, false]) {
    const html = renderToStaticMarkup(React.createElement(ReleaseDesk, { zh }))
    assert(html.includes(release.version))
    assert(html.includes(zh ? '检查服务' : 'Check service'))
    assert.equal(html.match(/<fieldset/g)?.length, 5)
  }
})
