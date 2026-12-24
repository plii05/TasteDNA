import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, categories, tags } from '../lib/gallery'
import { firstRound, rotateFirst, toggleFirst, type FirstRound } from '../lib/firstPicks'
import { firstDraftKey, guideFirst, packFirst, rankFirst, resumeFirst } from '../lib/firstPreview'

require.extensions['.css'] = () => {}
const { default: FirstPicks } = require('../app/FirstPicks') as typeof import('../app/FirstPicks')
const complete = (round: FirstRound) => [...round.cards, ...round.queue].sort()

test('sample recommendations use the current picks, respect filters and exhaust a small pool safely', () => {
  const { cards } = firstRound([], [])
  assert.deepEqual(rankFirst([], [], []), [])
  assert.deepEqual(rankFirst(['__proto__', cards[0]], [cards[0]], []), [])
  assert.deepEqual(rankFirst([cards[0]], [], tags(byId[cards[0]])), [])
  const one = rankFirst([cards[0]], [], [])
  const two = rankFirst(cards.slice(0, 2), [], [])
  assert.notDeepEqual(one.slice(0, 3), two.slice(0, 3))
  assert.equal(two.length, all.length - 2)
  assert.equal(new Set(two.map((a) => a.id)).size, two.length)
  assert.ok(two.every((a) => !cards.slice(0, 2).includes(a.id)))
  const hidden = one.slice(0, 3).map((a) => a.id)
  const muted = tags(byId[cards[0]]).includes('organic') ? [] : ['organic']
  const filtered = rankFirst([cards[0], cards[0]], hidden, muted)
  assert(
    filtered.length >= 3 &&
      filtered.every((a) => !hidden.includes(a.id) && !tags(a).some((tag) => muted.includes(tag))),
  )
  const few = all.filter((a) => !cards.slice(0, 4).includes(a.id)).map((a) => a.id)
  assert.deepEqual(
    rankFirst(cards.slice(0, 3), few, []).map((a) => a.id),
    [cards[3]],
  )
  assert.deepEqual(rankFirst(cards.slice(0, 3), [...few, cards[3]], []), [])
})

test('guided groups pin picks, follow categories and never duplicate or lose eligible works', () => {
  const start = firstRound([], [])
  const index = 3
  const id = start.cards[index]
  const pick = toggleFirst(start, id)
  const ranked = rankFirst(pick.selected, [], [])
  const near = guideFirst(pick, ranked, 'similar')
  assert(near.cards.every((x) => byId[x].cat === byId[id].cat))
  const across = guideFirst(pick, ranked, 'across')
  assert.equal(new Set(across.cards.map((x) => byId[x].cat)).size, categories.length)
  for (const next of [near, across, guideFirst(near, ranked, 'similar'), rotateFirst(across)]) {
    assert.equal(next.cards[index], id)
    assert.deepEqual(next.selected, [id])
    assert.deepEqual(complete(next), complete(start))
  }
  assert.deepEqual(
    guideFirst(near, ranked, 'similar').cards.filter((x) => near.cards.includes(x)),
    [id],
  )
  const full = pick.cards.slice(0, 2).reduce(toggleFirst, pick)
  assert.equal(guideFirst(full, ranked, 'across'), full)
  assert.equal(guideFirst(start, ranked, 'similar'), start)
  assert.equal(guideFirst(pick, [], 'similar'), pick)
})

test('per-tab drafts restore only valid visible cards and selections, without profile information', () => {
  const start = firstRound([], [])
  assert.equal(packFirst(start), null)
  const shuffled = rotateFirst(toggleFirst(start, start.cards[5]))
  const draft = toggleFirst(shuffled, shuffled.cards[1])
  const raw = packFirst(draft)!
  const { cards, selected } = draft
  assert.deepEqual(JSON.parse(raw), { cards, selected })
  const restored = resumeFirst(raw, [], [])
  assert.deepEqual(restored.cards, cards)
  assert.deepEqual(restored.selected, selected)
  assert.deepEqual(complete(restored), complete(start))
  for (const invalid of [
    null,
    '{',
    ' '.repeat(1500) + raw,
    JSON.stringify({ cards, selected: [selected[0], selected[0]] }),
    JSON.stringify({ cards, selected: [draft.queue[0]] }),
    JSON.stringify({ cards, selected: cards.slice(0, 4) }),
  ]) {
    assert.deepEqual(resumeFirst(invalid, [], []), start)
  }
  assert.deepEqual(resumeFirst(raw, selected, []), firstRound(selected, []))
  const muted = tags(byId[selected[1]])
  assert.deepEqual(resumeFirst(raw, [], muted), firstRound([], muted))
})

test('one pick shows three samples and two routes, three picks still require confirmation, other entry points ignore the draft', (t) => {
  const initial = firstRound([], [])
  let draft = toggleFirst(initial, initial.cards[0])
  const fail = () => assert.fail('rendering the picker must not apply any selection')
  const props = {
    zh: true,
    hidden: [],
    muted: [],
    status: '开始测试',
    start: fail,
    explore: fail,
    evaluate: fail,
    restore: fail,
    apply: fail,
  }
  const existing = Object.getOwnPropertyDescriptor(globalThis, 'window')
  t.after(() => {
    if (existing) Object.defineProperty(globalThis, 'window', existing)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      sessionStorage: {
        getItem: (key: string) => (key === firstDraftKey ? packFirst(draft) : null),
      },
    },
  })
  const render = (overrides: Partial<Parameters<typeof FirstPicks>[0]> = {}) =>
    renderToStaticMarkup(createElement(FirstPicks, { ...props, ...overrides }))
  const first = render()
  assert.equal(first.match(/aria-haspopup="dialog"/g)?.length, 3)
  assert.match(first, /更多同类/)
  assert.match(first, /跨领域/)
  assert.match(first, /fp-apply" disabled/)
  assert.match(render({ zh: false }), /Mix it up/)
  draft = initial.cards.slice(1, 3).reduce(toggleFirst, draft)
  const ready = render()
  assert.equal(ready.match(/aria-pressed="true"/g)?.length, 3)
  assert.equal(ready.match(/aria-haspopup="dialog"/g)?.length, 3)
  assert.doesNotMatch(ready, /fp-apply" disabled|fp-guides/)
  assert.match(ready, /收藏并看推荐/)
  for (const other of [
    render({ persona: true }),
    render({ matching: 'guest' }),
    render({ hidden: draft.selected }),
  ]) {
    assert.doesNotMatch(other, /fp-live|aria-pressed="true"/)
    assert.match(other, /fp-apply" disabled/)
  }
})
