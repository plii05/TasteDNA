import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, tags, path, workTitle } from '../lib/gallery'
import { learnFeed } from '../lib/feedbackRank'
import { availableFeedback, comparePicks, withoutRatedViews } from '../lib/feedbackView'
import type { FeedbackMemory } from '../lib/feedbackMemory'
import type { FeedbackActions } from '../app/Feedback'
import { rankV3 } from '../lib/rankV3'
require.extensions['.css'] = () => {}
const { default: FeedbackPage, FeedbackEditor } =
  require('../app/Feedback') as typeof import('../app/Feedback')
const { Feed } = require('../app/Browse') as typeof import('../app/Browse')
const { default: FeedbackBenchmark } =
  require('../app/FeedbackBenchmark') as typeof import('../app/FeedbackBenchmark')
const noop = () => {}
const a = byId.l11986,
  b = byId.f3992
const memory: FeedbackMemory = {
  enabled: true,
  entries: [{ id: a.id, at: Date.now(), marks: { subject: 1, layout: -1 } }],
}
const actions: FeedbackActions = {
  store: {
    memory,
    writable: true,
    update: () => true,
    undo: () => true,
    clear: () => true,
    canUndo: true,
  },
  available: memory.entries,
  edit: noop,
  notify: noop,
  manage: noop,
}
const shared = {
  positive: [b],
  target: b.v,
  history: [],
  seen: [],
  hidden: [],
  muted: [],
  recentIds: [],
}
test('removing, muting or expiring a source removes its influence and private image', () => {
  const now = Date.now()
  assert.deepEqual(availableFeedback(memory, [a.id], [], now), [])
  assert.deepEqual(availableFeedback(memory, [], tags(a), now), [])
  assert.deepEqual(availableFeedback(memory, [], [], now + 181 * 86400000), [])
  assert.deepEqual(withoutRatedViews([a.id, b.id], memory.entries), [b.id])
  const html = renderToStaticMarkup(
    createElement(FeedbackPage, {
      ...shared,
      zh: true,
      actions: { ...actions, available: [] },
      hidden: [a.id],
      feed: noop,
      inspect: noop,
      evaluate: noop,
    }),
  )
  assert.ok(!html.includes(path(a)))
  assert.match(html, /已隐藏的作品/)
})
test('both comparison columns exclude rated originals and show exact newcomer and position counts', () => {
  const input = all.slice(0, 50)
  const result = learnFeed(input, [{ id: input[0].id, at: Date.now(), marks: { color: 1 } }])
  const { before, after, changed, moved } = comparePicks(input, result)
  assert.deepEqual(before, input.slice(1, 11))
  assert.deepEqual(after, result.items.slice(0, 10))
  assert.equal(changed, after.filter((item) => !before.includes(item)).length)
  assert.equal(moved, after.filter((item, i) => item !== before[i]).length)
})
test('feedback feed uses measured learned order and reverts exactly on pause', () => {
  const base = rankV3({
    pool: all,
    positive: [b],
    target: b.v,
    exclude: [b.id],
    diversity: 0.35,
  }).items
  const adjusted = learnFeed(base, memory.entries).items
  for (const enabled of [true, false]) {
    const html = renderToStaticMarkup(
      createElement(Feed, {
        ...shared,
        tools: { zh: false, saved: [], toggle: noop, open: noop },
        feedback: { ...actions, store: { ...actions.store, memory: { ...memory, enabled } } },
        apply: noop,
        manage: noop,
      }),
    )
    const expected = enabled ? adjusted : base
    const names = [...html.matchAll(/aria-label="Rate · ([^"]+)"/g)]
    assert.equal(names.length, expected.length)
    assert.equal(
      names[0][1],
      workTitle(expected[0], false).replaceAll('&', '&amp;').replaceAll("'", '&#x27;'),
    )
    assert.equal(html.includes('Learning paused'), !enabled)
    assert.doesNotMatch(html, /data-pulse-id/)
  }
})
test('mixed marks, bilingual editor, export and feedback benchmark are distinct from live metrics', () => {
  for (const zh of [true, false]) {
    const form = renderToStaticMarkup(
      createElement(FeedbackEditor, { art: a, actions, zh, close: noop }),
    )
    assert.equal((form.match(/aria-pressed="true"/g) ?? []).length, 2)
    assert.equal((form.match(/aria-pressed="/g) ?? []).length, 12)
    assert.ok(form.includes(zh ? '更新反馈' : 'Update feedback'))
    const page = renderToStaticMarkup(
      createElement(FeedbackPage, {
        ...shared,
        zh,
        actions,
        feed: noop,
        inspect: noop,
        evaluate: noop,
      }),
    )
    for (const label of zh
      ? ['学习前', '学习后', '导出反馈', '暂停学习']
      : ['Before', 'After', 'Export JSON', 'Pause learning'])
      assert.ok(page.includes(label))
    const bench = renderToStaticMarkup(createElement(FeedbackBenchmark, { zh, download: noop }))
    assert.ok(bench.includes(zh ? '离线模拟' : 'Simulation'))
    assert.ok(bench.includes('NDCG@10'))
  }
})
