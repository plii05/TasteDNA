import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, path, byId, tags } from '../lib/gallery'
import {
  exploreFeed,
  visibleIds,
  suggested,
  standard,
  readHorizon,
  exploring,
} from '../lib/horizonSettings'
import { learnFeed } from '../lib/feedbackRank'
import { rankV3 } from '../lib/rankV3'
import type { FeedbackActions } from '../app/Feedback'
require.extensions['.css'] = () => {}
const { Feed } = require('../app/Browse') as typeof import('../app/Browse')
const { default: Horizon } = require('../app/Horizon') as typeof import('../app/Horizon')
const noop = () => {}
const a = byId.l11986,
  b = byId.f3992,
  c = byId.p7523
const actions: FeedbackActions = {
  store: {
    memory: { entries: [], enabled: true },
    writable: true,
    update: () => true,
    undo: () => true,
    clear: () => true,
    canUndo: false,
  },
  available: [{ id: a.id, at: Date.now(), marks: { subject: 1, layout: -1 } }],
  edit: noop,
  manage: noop,
  notify: noop,
}
const shared = {
  positive: [b],
  target: b.v,
  history: [],
  hidden: [c.id],
  muted: [],
  seen: [all[0].id],
  recentIds: [],
}
const base = rankV3({
  ...shared,
  pool: all,
  exclude: [...shared.hidden, ...shared.seen, b.id],
  diversity: 0.35,
}).items
const learned = learnFeed(base, actions.available).items
const visits = [learned[0].id, learned[1].id, c.id]
const page = {
  ...shared,
  visits,
  actions,
  feed: noop,
  evaluate: noop,
  inspect: noop,
  settings: { prefs: suggested, temporary: false, apply: () => true },
}
test('exploration requires opt-in and persists only recognized options', () => {
  for (const s of [
    null,
    '[',
    'false',
    '{"ratio":"3","suppress":true}',
    '{"ratio":4,"suppress":false}',
    '{"ratio":"auto","suppress":0}',
  ])
    assert.deepEqual(readHorizon(s), standard)
  assert.deepEqual(readHorizon('{"ratio":0,"focus":"photo","suppress":false}'), standard)
  assert.equal(exploring(standard), false)
  assert.equal(exploring({ ratio: 0, suppress: true }), true)
  assert.deepEqual(
    readHorizon('{"ratio":"auto","suppress":true,"unknown":"x","focus":"gallery"}'),
    suggested,
  )
  assert.deepEqual(readHorizon('{"ratio":1,"suppress":false,"focus":"photo"}'), {
    ratio: 1,
    suppress: false,
    focus: 'photo',
  })
})
test('footprints drop hidden and muted works, preserve last-open order and cap ranking history only', () => {
  assert.deepEqual(visibleIds([b.id, 'nope', '__proto__', a.id, c.id, b.id], [c.id], []), [
    a.id,
    b.id,
  ])
  assert.deepEqual(visibleIds([b.id], [], tags(b)), [])
  const { ranking, viewed } = exploreFeed(
    learned,
    [b],
    learned.slice(0, 49).map((a) => a.id),
    [learned[0].id],
    [],
    [],
    suggested,
  )
  assert.equal(viewed.length, 49)
  assert.equal(ranking.evidence.get(learned[0].id)?.repeat, true)
  assert.equal(ranking.evidence.get(learned[1].id)?.repeat, false)
  assert.equal([...ranking.evidence.values()].filter((e) => e.repeat).length, 40)
})
test('the preview and local feed use the same ten, ratings and filters; opt-out restores v3.1 exactly', () => {
  const expanded = exploreFeed(learned, [b], visits, [], shared.hidden, [], suggested).ranking
  assert.ok(expanded.inserted > 0)
  const preview = renderToStaticMarkup(createElement(Horizon, { ...page, zh: true }))
  const strip = preview.split('class="hz32-images"')[1].split('class="hz32-metrics"')[0]
  const order = (part: string) =>
    [...part.matchAll(/<img [^>]*?src="art\/([^.]+)\.webp"/g)].map((m) => m[1])
  assert.deepEqual(
    order(strip),
    expanded.items.slice(0, 10).map((a) => a.id),
  )
  for (const item of [a, c]) assert.ok(!preview.includes(path(item)))
  for (const prefs of [standard, suggested]) {
    const html = renderToStaticMarkup(
      createElement(Feed, {
        ...shared,
        feedback: actions,
        tools: { zh: false, saved: [], toggle: noop, open: noop },
        manage: noop,
        apply: noop,
        exploration: { prefs, visits, manage: noop },
      }),
    )
    const grid = html.split('class="masonry')[1]
    assert.deepEqual(
      order(grid),
      (prefs === standard ? learned : expanded.items).map((a) => a.id),
    )
    assert.equal(
      (grid.match(/hz32-stamp/g) ?? []).length,
      prefs === standard ? 0 : expanded.inserted,
    )
    assert.ok(!html.includes('data-pulse-id'))
  }
})
test('new visitors can preview without changing their feed, with a useful empty state in either language', () => {
  for (const zh of [true, false]) {
    const raw = {
      ...page,
      zh,
      actions: { ...actions, available: [] },
      positive: [],
      visits: [],
      seen: [],
      settings: { ...page.settings, prefs: standard },
    }
    const html = renderToStaticMarkup(createElement(Horizon, raw))
    assert.ok(html.includes(zh ? '选 3 张看推荐' : 'Pick 3 images'))
    assert.ok(html.includes(zh ? '应用到精选' : 'Apply to For you'))
    assert.ok(!html.includes('NaN'))
    const empty = renderToStaticMarkup(
      createElement(Horizon, { ...raw, hidden: all.map((a) => a.id) }),
    )
    assert.ok(empty.includes(zh ? '暂无可推荐作品' : 'No eligible works'))
    assert.ok(!empty.includes('src="art/'))
  }
})
