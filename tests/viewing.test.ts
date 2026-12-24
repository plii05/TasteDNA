import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, tags, path } from '../lib/gallery'
import { edits } from '../lib/edits'
import { screening, filmstrip, boundPan, swipeStep } from '../lib/viewing'
import { eligible } from '../lib/recipes'
require.extensions['.css'] = () => {}
const { default: ViewingRoom } =
  require('../app/ViewingRoom') as typeof import('../app/ViewingRoom')
const { default: FirstPicks } = require('../app/FirstPicks') as typeof import('../app/FirstPicks')
const prints = edits[1].ids.map((id) => byId[id])
const noop = () => {}

test('a viewing queue keeps the original order and selected starting print across saves', () => {
  const input = [...prints, prints[0]]
  const q = screening(input, prints[3], [], [], 'In bloom')
  input.splice(0, 3)
  assert.deepEqual(q.works, prints)
  assert.equal(q.at, 3)
  assert.equal(q.title, 'In bloom')
  assert.equal(screening([], undefined, [], []).works.length, 0)
})
test('both exhibitions and filtered selections respect hidden works and muted styles', () => {
  const hidden = [prints[0].id],
    muted = tags(prints[1]).slice(0, 1)
  const selected = screening(prints, prints[0], hidden, muted)
  assert.deepEqual(selected.works, eligible(prints, hidden, muted))
  assert.equal(selected.at, 0)
  const featured = screening(undefined, undefined, hidden, muted)
  assert.ok(featured.works.length > 6)
  assert.deepEqual(featured.works, eligible(featured.works, hidden, muted))
  assert.equal(new Set(featured.works).size, featured.works.length)
})
test('the strip shows no duplicate previews and keeps any active print in a seven-frame window', () => {
  for (const n of [1, 2, 6, 7, 8, 27, all.length])
    for (let i = 0; i < n; i++) {
      const list = filmstrip(i, n)
      assert.ok(list.includes(i))
      assert.equal(new Set(list).size, Math.min(n, 7))
      assert.ok(list[0] >= 0 && list.at(-1)! < n)
    }
})
test('zoom bounds use the fitted image and swipe ignores vertical or incidental gestures', () => {
  const wide = { ...prints[0], w: 1600, h: 600 }
  const tall = { ...prints[0], w: 600, h: 1600 }
  const box = { width: 800, height: 800 }
  const move = { x: -600, y: 700 }
  assert.deepEqual(boundPan(move, 1, box, wide), { x: 0, y: 0 })
  assert.deepEqual(boundPan(move, 2.5, box, wide), { x: -600, y: 0 })
  assert.deepEqual(boundPan(move, 2.5, box, tall), { x: 0, y: 600 })
  assert.deepEqual(
    [swipeStep(-60, 4), swipeStep(55, 10), swipeStep(60, 68), swipeStep(30, 0)],
    [1, -1, 0, 0],
  )
})
test('bilingual gallery displays the selected print, hides playback for single or empty sets and limits rendered images', () => {
  for (const zh of [true, false]) {
    const render = (works: typeof all) =>
      renderToStaticMarkup(
        createElement(ViewingRoom, {
          show: screening(works, prints[3], [], []),
          visit: noop,
          close: noop,
          tools: { zh, saved: [], toggle: noop, open: noop, pick: noop, shortlist: [] },
        }),
      )
    const show = render(all),
      single = render([prints[3]]),
      empty = render([])
    assert.ok(show.includes(path(prints[3])))
    assert.equal(show.match(/<img /g)?.length, 8)
    assert.equal(single.match(/<img /g)?.length, 1)
    assert.ok(!empty.includes('<img'))
    const play = zh ? '自动播放' : 'Play slideshow'
    assert.ok(show.includes(play) && !single.includes(play) && !empty.includes(play))
    assert.ok(show.includes(zh ? '加入灵感夹' : 'Add to shortlist'))
  }
})
test('new visitors can start their profile directly with three favorites', () => {
  for (const zh of [true, false]) {
    const sheet = renderToStaticMarkup(
      createElement(FirstPicks, {
        zh,
        hidden: [],
        muted: [],
        status: 'Test',
        persona: true,
        start: noop,
        explore: noop,
        evaluate: noop,
        restore: noop,
        apply: noop,
      }),
    )
    assert.ok(sheet.includes(zh ? '收藏并看我的 DNA' : 'Save &amp; see my DNA'))
    assert.ok(sheet.includes(zh ? '三种相近风格' : 'compare three styles'))
  }
})
