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
test('older exports keep their own version even if keys arrive in another order', () => {
  const r = trial(id, answer, true, true)
  const v = '5.0.0-rc.1'
  const old = { ...r, version: v }
  const reordered = {
    tasks: r.tasks.map(({ duration, task, rating }) => ({ duration, task, rating })),
    returning: true,
    id,
    version: v,
  }
  const result = summarize([old, reordered])
  assert.equal(result.version, v)
  assert.equal(result.analyzerVersion, release.version)
  assert.equal(result.byVersion[v].samples, 1)
  assert.equal(result.byVersion[v].duplicates, 1)
  assert.deepEqual(result.tasks, result.byVersion[v].tasks)
  assert.equal(old.version, v)
})
test('cross-version reports count unique version/ID pairs and surface ID reuse without disclosing IDs', () => {
  const versions = [1, 2, 3, 4].map((i) => '5.0.0-rc.' + i)
  const rows = versions.map((version, i) => ({
    ...trial(
      id,
      answer.map((a) => ({ ...a, rating: 5 - i })),
      i === 0,
      true,
    ),
    version,
  }))
  const extra = { ...rows[0], id: 'e'.repeat(32) }
  const records = [...rows, rows[3], extra]
  const result = summarize(records)
  assert.deepEqual(result, summarize(records.reverse()))
  assert.equal(result.version, 'mixed')
  assert.deepEqual(Object.keys(result.byVersion), versions)
  assert.equal(result.samples, 5)
  assert.equal(result.duplicates, 1)
  assert.equal(result.crossVersionIds, 1)
  assert.equal(result.reportedReturn, 2)
  assert.equal(result.byVersion[versions[3]].duplicates, 1)
  assert.equal(result.byVersion[versions[3]].tasks[3].averageRating, 2)
  assert.equal(result.tasks[3].averageRating, 3.8)
  assert.equal(result.tasks[3].completionPercent, 100)
  assert.equal(result.tasks[3].satisfactionPercent, 60)
  assert.equal(result.tasks[0].satisfactionPercent, 0)
  assert.equal(result.tasks[0].duration.incomplete, 5)
  assert.equal(summarize([]).tasks[0].completionPercent, null)
  assert.ok(!JSON.stringify(result).includes(id))
  assert.ok(!JSON.stringify(result).includes(extra.id))
  assert.throws(() => summarize([...records, { ...rows[0], returning: false }]), /Conflicting/)
})
test('strict import rejects malformed old or unknown records without including private content in errors', () => {
  const r = { ...trial(id, answer, true, true), version: '5.0.0-rc.1' }
  for (const record of [
    null,
    [],
    {},
    { ...r, version: '5.0.0-rc.99' },
    { ...r, version: '4.9.0' },
    { ...r, version: [r.version] },
    { ...r, returning: 1 },
    { ...r, id: [id] },
    { ...r, tasks: null },
    { ...r, tasks: [...r.tasks, null] },
    { ...r, tasks: r.tasks.map((x) => ({ ...x, photo: 'private-field' })) },
    { ...r, tasks: r.tasks.map((x) => ({ ...x, rating: 0 })) },
    { ...r, tasks: r.tasks.map((x) => ({ ...x, task: 'profile' })) },
    { ...r, tasks: r.tasks.map((x) => ({ ...x, duration: 'custom' })) },
    { ...r, tasks: r.tasks.map(() => null) },
    summarize([r]),
  ]) {
    assert.throws(
      () => summarize([record]),
      (error: any) => !String(error).includes('private-field'),
    )
  }
})
