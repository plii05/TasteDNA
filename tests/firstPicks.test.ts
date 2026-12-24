import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { applyPicks, portrait, type AppState } from '../lib/archive'
import { all, byId, categories, tags } from '../lib/gallery'
import { firstRound, rotateFirst, toggleFirst } from '../lib/firstPicks'
import { styleOptions } from '../lib/discovery'

require.extensions['.css'] = () => {}
const { default: FirstPicks } = require('../app/FirstPicks') as typeof import('../app/FirstPicks')

test('first picks open with one work per subject and cover the entire uneven catalogue', () => {
  let round = firstRound([], [])
  assert.equal(categories.length, 8)
  assert.deepEqual(new Set(round.cards.map((id) => byId[id].cat)), new Set(categories))
  const seen = new Set<string>()
  const remaining = new Map(categories.map((cat) => [cat, all.filter((a) => a.cat === cat).length]))
  for (let i = 0; i < all.length; i += 8) {
    assert.equal(round.cards.length, 8)
    const active = categories.filter((cat) => remaining.get(cat)! > 0)
    for (const cat of active) {
      assert(round.cards.some((id) => byId[id].cat === cat))
    }
    for (const id of round.cards) {
      if (seen.size < all.length) assert.equal(seen.has(id), false)
      seen.add(id)
      const cat = byId[id].cat
      remaining.set(cat, remaining.get(cat)! - 1)
    }
    round = rotateFirst(round)
  }
  assert.equal(seen.size, all.length)
  assert.deepEqual(round, firstRound([], []))
})

test('filtering excludes both hidden and muted work before drawing or rotating', () => {
  const hidden = all.filter((a, i) => a.cat === 'architecture' || i % 3 === 0).map((a) => a.id)
  const muted = ['saturated', 'organic']
  const allowed = all
    .filter((a) => !hidden.includes(a.id) && !tags(a).some((tag) => muted.includes(tag)))
    .map((a) => a.id)
  const round = firstRound(hidden, muted)
  assert.equal(round.cards.length, 8)
  assert.deepEqual([...round.cards, ...round.queue].sort(), allowed.sort())
  assert.deepEqual(firstRound([], styleOptions), { cards: [], queue: [], selected: [] })
})

test('selected photos stay in place until deselected, including a short tail', () => {
  const initial = firstRound(
    all.slice(10).map((a) => a.id),
    [],
  )
  const a = initial.cards[0],
    b = initial.cards[5]
  assert.equal(toggleFirst(initial, 'invalid'), initial)
  assert.equal(toggleFirst(initial, initial.queue[0]), initial)
  const saved = toggleFirst(toggleFirst(initial, a), b)
  const next = rotateFirst(saved)
  assert.deepEqual(initial.selected, [])
  assert.equal(next.cards[0], a)
  assert.equal(next.cards[5], b)
  assert.deepEqual(next.selected, [a, b])
  assert.ok(initial.queue.every((id) => next.cards.includes(id)))
  assert.equal(new Set([...next.cards, ...next.queue]).size, 10)
  const full = toggleFirst(next, next.cards[2])
  assert.equal(toggleFirst(full, next.cards[4]), full)
  assert.deepEqual(toggleFirst(full, next.cards[2]), next)
  const tiny = firstRound(
    all.slice(3).map((a) => a.id),
    [],
  )
  assert.equal(rotateFirst(tiny), tiny)
})

test('applying three picks creates recommendation evidence without fabricating a test', () => {
  const old: AppState = {
    zh: true,
    night: false,
    hidden: [],
    history: [],
    draft: { seed: 8, cats: [], votes: [] },
    done: null,
    boards: [{ id: 'main', name: '', ids: [] }],
  }
  const start = firstRound([], [])
  const result = start.cards.slice(0, 3).reduce(toggleFirst, start)
  const current = applyPicks(old, result.selected, [])
  assert.deepEqual(portrait(current).ids, result.selected)
  assert.deepEqual(current.boards[0].ids, result.selected)
  assert.equal(current.draft, old.draft)
  assert.equal(current.history, old.history)
  assert.equal(current.done, null)
  assert.deepEqual(old.boards[0].ids, [])
})

test('first picks defer saves and leave other entry points available in both languages', () => {
  const idle = () => assert.fail('not confirmed')
  const props = {
    zh: true,
    status: '继续测试',
    hidden: [],
    muted: [],
    start: idle,
    explore: idle,
    evaluate: idle,
    restore: idle,
    apply: idle,
  }
  const html = renderToStaticMarkup(createElement(FirstPicks, props))
  assert.equal(html.match(/aria-pressed="false"/g)?.length, 8)
  assert.match(html, /选择三张作品/)
  for (const id of firstRound([], []).cards) assert(html.includes('art/' + id + '.webp'))
  assert.match(html, /fp-apply" disabled/)
  for (const text of ['换一组', '继续测试', '探索图库', '查看推荐评测', '收藏并看推荐']) {
    assert.ok(html.includes(text))
  }
  const empty = renderToStaticMarkup(
    createElement(FirstPicks, { ...props, zh: false, status: 'Resume test', muted: styleOptions }),
  )
  assert.doesNotMatch(empty, /fp-apply/)
  assert.match(empty, /Restore hidden styles/)
  assert.match(empty, /Resume test/)
})

test('new friend matches keep invitations on the quick picker until saved or dismissed', () => {
  const idle = () => assert.fail('no save during render')
  const props = {
    zh: true,
    status: '开始审美测试',
    hidden: [],
    muted: [],
    start: idle,
    explore: idle,
    evaluate: idle,
    restore: idle,
    apply: idle,
  }
  const guest = renderToStaticMarkup(
    createElement(FirstPicks, { ...props, matching: 'guest', dismiss: idle }),
  )
  assert.match(guest, /已收到好友的审美码/)
  assert.match(guest, /取消匹配/)
  assert.match(guest, /收藏并匹配/)
  assert.doesNotMatch(guest, /收藏并看推荐|查看推荐评测/)
  const first = renderToStaticMarkup(
    createElement(FirstPicks, { ...props, matching: 'new', zh: false }),
  )
  assert.match(first, /create a taste code/)
  assert.match(first, /Save &amp; compare/)
  assert.doesNotMatch(first, /Dismiss invitation/)
})
