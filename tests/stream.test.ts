import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, path, tags } from '../lib/gallery'
import {
  initialScope,
  reviewStream,
  streamBatch,
  streamDay,
  streamPool,
  streamReason,
  streamSkip,
  undoStream,
  type StreamInput,
  type StreamState,
} from '../lib/stream'

require.extensions['.css'] = () => {}
const { default: Stream } = require('../app/Stream') as typeof import('../app/Stream')

const guest: StreamInput = {
  positive: [],
  target: Array(8).fill(0.5),
  opened: [],
  hidden: [],
  muted: [],
  now: new Date(2026, 11, 22, 9).getTime(),
}
const member = { ...guest, positive: [byId.n61021], target: byId.n61021.v }
const ids = (s: StreamState) => s.spread.picks.map((p) => p.art.id)

test('guest curation uses local calendar days and ignores placeholder preferences', () => {
  const first = streamBatch(guest)
  assert.equal(first.spread.basis.kind, 'guest')
  assert.equal(first.spread.basis.source?.id, ids(first)[0])
  const late = new Date(2026, 11, 22, 23, 59).getTime()
  assert.equal(streamDay(late), streamDay(guest.now))
  assert.deepEqual(streamBatch({ ...guest, now: late, target: Array(8).fill(1) }), first)
  const openings = Array.from({ length: 7 }, (_, i) =>
    streamBatch({ ...guest, now: new Date(2026, 11, 22 + i, 8).getTime() }),
  )
  assert.equal(new Set(openings.map((s) => ids(s)[0])).size, 7)
  for (const {
    spread: { picks },
  } of openings) {
    assert.equal(picks.length, 6)
    assert.ok(picks[0].art.title && picks[1].art.title)
    assert.ok(picks[0].art.w > picks[0].art.h)
    assert.ok(picks[1].art.w < picks[1].art.h)
  }
})

test('each direction respects taste, interest scope, hidden styles and prior visits', () => {
  const input = {
    ...member,
    opened: [byId.n61013.id],
    hidden: [byId.r141639.id],
    muted: ['monochrome'],
  }
  for (const familiar of [2, 3, 4] as const) {
    const scope = { cats: ['art', 'nature'] as ('art' | 'nature')[], familiar }
    const a = streamBatch(input, scope)
    assert.deepEqual(a, streamBatch(input, scope))
    assert.equal(a.spread.basis.kind, 'profile')
    assert.equal(a.spread.picks.filter((x) => !x.detour).length, familiar)
    const b = streamBatch(input, scope, a)
    const c = streamBatch(input, initialScope, b)
    assert.equal(new Set([...ids(a), ...ids(b), ...ids(c)]).size, 18)
    for (const art of c.seen.map((id) => byId[id])) {
      assert.ok(!tags(art).includes('monochrome'))
      assert.ok(!['n61013', 'r141639', 'n61021'].includes(art.id))
    }
    for (const id of b.seen) assert.ok(['nature', 'art'].includes(byId[id].cat))
    assert.deepEqual(undoStream(b).spread, a.spread)
  }
})

test('a reference overrides the profile only for the requested route, with evidence from the actual work', () => {
  const first = streamBatch(member)
  const anchor = ids(first)[2]
  const second = streamBatch(member, { ...initialScope, anchor }, first)
  assert.equal(second.spread.basis.kind, 'anchor')
  assert.equal(second.spread.basis.source?.id, anchor)
  assert.deepEqual(second.spread.basis.vector, byId[anchor].v)
  assert.deepEqual(second.spread.basis.styles, tags(byId[anchor]))
  assert.ok(!ids(second).some((id) => ids(first).includes(id)))
  for (const pick of second.spread.picks) {
    for (const zh of [true, false]) {
      const text = streamReason(pick, second.spread.basis, zh)
      assert.ok(text && !text.includes('undefined'))
    }
  }
  const blocked = streamBatch({ ...member, hidden: [anchor] }, { ...initialScope, anchor })
  assert.equal(blocked.spread.basis.kind, 'profile')
  const muted = streamBatch(
    { ...guest, muted: [tags(byId[anchor])[0]] },
    { ...initialScope, anchor },
  )
  assert.notEqual(muted.spread.basis.source?.id, anchor)
  assert.equal(streamBatch(member, initialScope, second).spread.basis.kind, 'profile')
})

test('skip replaces one slot, undo preserves visit history and no input is mutated', () => {
  const first = streamBatch(member)
  const old = ids(first)
  const skip = streamSkip(member, first, old[1])
  assert.deepEqual(ids(first), old)
  assert.deepEqual(skip.skipped, [old[1]])
  assert.deepEqual(
    ids(skip).filter((_, i) => i !== 1),
    old.filter((_, i) => i !== 1),
  )
  assert.equal(skip.spread.picks[1].detour, first.spread.picks[1].detour)
  assert.ok(!old.includes(ids(skip)[1]))
  assert.equal(streamSkip(member, first, 'missing'), first)
  const restored = undoStream(skip)
  assert.deepEqual(restored.spread, first.spread)
  assert.deepEqual(restored.skipped, [])
  const batch = streamBatch(member, initialScope, restored)
  assert.ok(!ids(batch).some((id) => skip.seen.includes(id)))
  assert.deepEqual(member.hidden, [])
  assert.deepEqual(member.opened, [])
})

test('a sparse pool ends without repetition and only explicit review brings seen art back', () => {
  const input = { ...guest, hidden: all.slice(9).map((a) => a.id), opened: [all[0].id] }
  const first = streamBatch(input)
  const second = streamBatch(input, initialScope, first)
  assert.equal(ids(second).length, 2)
  assert.equal(new Set(second.seen).size, 8)
  assert.equal(streamPool(input, initialScope, second).length, 0)
  const skip = streamSkip(input, second, ids(second)[0])
  assert.equal(ids(skip).length, 1)
  assert.equal(ids(streamBatch(input, initialScope, skip)).length, 0)
  const review = reviewStream(input, skip)
  assert.equal(ids(review).length, 6)
  assert.ok(!ids(review).includes(skip.replaced!))
  assert.ok(!ids(review).some((id) => input.hidden.includes(id)))
})

test('revisiting one interest does not reopen seen items from other interests', () => {
  const input = { ...guest, opened: all.map((a) => a.id) }
  const exhausted = streamBatch(input, { cats: ['nature'], familiar: 3 })
  assert.equal(exhausted.spread.picks.length, 0)
  const review = reviewStream(input, exhausted)
  assert.equal(review.spread.picks.length, 6)
  assert.ok(streamPool(input, initialScope, review).every((a) => a.cat === 'nature'))
  assert.equal(review.spread.basis.editorial, false)
})

test('bilingual SSR uses the site theme, real bylines, colors, controls and empty states', () => {
  function idle() {
    assert.fail('rendering should never edit a profile')
  }
  for (const zh of [true, false]) {
    const render = (input: StreamInput) =>
      renderToStaticMarkup(
        createElement(Stream, {
          ...input,
          tools: { zh, open: idle, toggle: idle, saved: [], colors: idle },
          pair: idle,
          start: idle,
          portfolio: idle,
        }),
      )
    const page = render(guest)
    assert.ok(page.includes(zh ? '发现' : 'Discover'))
    assert.ok(page.includes(zh ? '编辑精选' : 'Editor’s picks'))
    assert.ok(page.includes(zh ? '测测我的偏好' : 'Take the taste test'))
    const opening = streamBatch(guest).spread.picks[0].art
    assert.ok(page.includes(path(opening)))
    assert.ok(page.includes(opening.credit))
    assert.ok(opening.palette.every((hex) => page.includes(hex)))
    assert.equal(page.match(/<article/g)?.length, 6)
    assert.equal(page.match(/class="stream-colors"/g)?.length, 6)
    assert.ok(page.includes(zh ? '选入作品集' : 'Select for portfolio'))
    assert.ok(page.includes(zh ? '智能搭配' : 'Pair with this work'))
    const profile = render(member)
    assert.ok(profile.includes(zh ? '根据你的选择与收藏推荐' : 'Based on your choices and saves'))
    assert.ok(!profile.includes(zh ? '编辑精选' : 'Editor’s picks'))
    const empty = render({ ...guest, hidden: all.map((a) => a.id) })
    assert.ok(!empty.includes('<article'))
    assert.ok(empty.includes('role="status"'))
  }
})
