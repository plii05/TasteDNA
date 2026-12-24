import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { match } from '../lib/engine'
import { all, path } from '../lib/gallery'
import {
  pickEvidence,
  pickHistory,
  pickSummary,
  pickSwipe,
  startPicks,
  updatePicks,
} from '../lib/quickPicks'

require.extensions['.css'] = () => {}
const { default: QuickPicks, PickPanel } =
  require('../app/QuickPicks') as typeof import('../app/QuickPicks')

const target = all[33].v
const idle = () => assert.fail('must not write to a profile while previewing picks')

test('quick picks snapshot the filtered ranking, rotate reviewed photos and stay unique at the tail', () => {
  const items = all.slice(0, 13)
  const basis = [...target]
  const first = startPicks([items[0], ...items], basis, [])
  assert.deepEqual(first.deck, items.slice(0, 10))
  basis[0] = 100
  items.reverse()
  assert.deepEqual(first.target, target)
  assert.equal(first.deck[0], all[0])
  const completed = first.deck.reduce(
    (state) => updatePicks(state, { type: 'choose', value: 'skip' }),
    first,
  )
  const seen = pickHistory(completed, [])
  assert.equal(completed.review, true)
  assert.deepEqual(pickSummary(completed), { saved: [], hidden: [], skipped: 10 })
  const second = startPicks(items, target, seen)
  assert.deepEqual(second.deck, [...items.slice(0, 3), ...first.deck.slice(0, 7)])
  const visited = pickHistory(updatePicks(second, { type: 'choose', value: 'skip' }), seen)
  assert.deepEqual(visited, [...seen, items[0].id])
  assert.deepEqual(startPicks([items[0], items[0]], target, visited).deck, [items[0]])
  assert.deepEqual(startPicks([], target, visited).deck, [])
})

test('undo, early review, edits and resume never apply unseen cards or conflicting decisions', () => {
  const state = startPicks(all.slice(0, 3), target, [])
  assert.equal(updatePicks(state, { type: 'review' }), state)
  const saved = updatePicks(state, { type: 'choose', value: 'save' })
  assert.deepEqual(updatePicks(saved, { type: 'undo' }), state)
  const early = updatePicks(saved, { type: 'review' })
  assert.equal(early.review, true)
  assert.equal(updatePicks(early, { type: 'choose', value: 'hide' }), early)
  assert.equal(updatePicks(early, { type: 'edit', index: 1, value: 'save' }), early)
  const revised = updatePicks(early, { type: 'edit', index: 0, value: 'hide' })
  assert.deepEqual(pickSummary(early), { saved: [all[0].id], hidden: [], skipped: 0 })
  assert.deepEqual(pickSummary(revised), { saved: [], hidden: [all[0].id], skipped: 0 })
  const resume = updatePicks(revised, { type: 'resume' })
  const skipped = updatePicks(resume, { type: 'choose', value: 'skip' })
  const final = updatePicks(skipped, { type: 'choose', value: 'save' })
  assert.deepEqual(pickSummary(final), { saved: [all[2].id], hidden: [all[0].id], skipped: 1 })
  assert.equal(final.review, true)
  assert.equal(updatePicks(final, { type: 'resume' }), final)
  assert.deepEqual(updatePicks(final, { type: 'undo' }), skipped)
})

test('evidence uses the actual basis and photo on the same scale, and swipes require horizontal intent', () => {
  for (const art of all) {
    const [low, high] = pickEvidence(art, target)
    const gaps = art.v.map((x, i) => Math.abs(Math.round(x * 100) - Math.round(target[i] * 100)))
    assert.equal(low.gap, Math.min(...gaps))
    assert.equal((high ?? low).gap, Math.max(...gaps))
    assert.equal(low.photo, Math.round(art.v[low.i] * 100))
    assert.equal(low.basis, Math.round(target[low.i] * 100))
  }
  assert.equal(pickEvidence(all[0], all[0].v).length, 1)
  assert.equal(pickSwipe(56, 10), 'save')
  assert.equal(pickSwipe(-70, 20), 'hide')
  assert.equal(pickSwipe(20, 0), null)
  assert.equal(pickSwipe(-70, 70), null)
})

test('quick picks hide the empty launch and render both language versions of the deck and editable summary', () => {
  assert.equal(
    renderToStaticMarkup(createElement(QuickPicks, { items: [], target, zh: true, apply: idle })),
    '',
  )
  const start = startPicks(all.slice(0, 1), target, [])
  for (const zh of [true, false]) {
    const view = renderToStaticMarkup(createElement(PickPanel, { initial: start, zh, finish: idle }))
    assert.ok(view.includes(path(all[0])))
    assert.ok(view.includes('>' + match(all[0], target) + '<small>'))
    assert.ok(view.includes(zh ? '快速挑选' : 'Quick picks'))
    assert.equal(view.match(/aria-keyshortcuts=/g)?.length, 3)
    const review = updatePicks(start, { type: 'choose', value: 'save' })
    const html = renderToStaticMarkup(createElement(PickPanel, { initial: review, zh, finish: idle }))
    assert.equal(html.match(/aria-pressed="true"/g)?.length, 1)
    assert.ok(html.includes(zh ? '确认并更新' : 'Apply picks'))
    const skip = updatePicks(review, { type: 'edit', index: 0, value: 'skip' })
    assert.ok(
      renderToStaticMarkup(createElement(PickPanel, { initial: skip, zh, finish: idle })).includes(
        zh ? '结束本轮' : 'Finish round',
      ),
    )
  }
})
