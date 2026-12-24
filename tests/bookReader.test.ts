import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { newBook } from '../lib/book'
import { pageCount } from '../lib/bookPages'
import { all, byId, desc } from '../lib/gallery'
import { clampPage, readerPhoto, readerText, swipeTurn, turn } from '../lib/reader'

require.extensions['.css'] = () => {}
const { default: BookReader } = require('../app/BookReader') as typeof import('../app/BookReader')
const ids = all.slice(0, 24).map((photo) => photo.id)
const book = newBook('潮起 · <test>', ids)
book.intro = '沙与海之间'
book.captions[ids[0]] = '潮水漫过沙滩'
const total = pageCount(book)
const start = { index: 0, playing: false }

test('slideshow stops at credits and restarts at the cover only on request', () => {
  let cursor = turn(start, total, 'toggle')
  for (let i = 0; i < total - 1; i++) {
    assert.deepEqual(cursor, { index: i, playing: true })
    cursor = turn(cursor, total, { elapsed: i })
  }
  assert.deepEqual(cursor, { index: total - 1, playing: false })
  assert.deepEqual(turn(cursor, total, 'toggle'), { index: 0, playing: true })
})

test('manual turns and pause cancel playback, even if an expired timer arrives late', () => {
  const active = turn(start, total, 'toggle')
  const advanced = turn(active, total, { elapsed: 0 })
  assert.equal(turn(advanced, total, { elapsed: 0 }), advanced)
  const stopped = turn(advanced, total, 'pause')
  assert.deepEqual(stopped, { index: 1, playing: false })
  assert.equal(turn(stopped, total, { elapsed: 1 }), stopped)
  assert.deepEqual(turn(active, total, { to: 7 }), { index: 7, playing: false })
  assert.deepEqual(turn(active, total, { to: -1 }), start)
  assert.equal(clampPage(Number.NaN, total), 0)
  assert.equal(clampPage(500, total), total - 1)
})

test('horizontal swipes move one page while vertical scroll and fingertip jitter stay put', () => {
  assert.equal(swipeTurn(-60, 3), 1)
  assert.equal(swipeTurn(102, -30), -1)
  assert.equal(swipeTurn(-18, 0), 0)
  assert.equal(swipeTurn(-60, 58), 0)
  assert.equal(swipeTurn(50, 130), 0)
})

test('accessible photo descriptions and thumbnails follow the correct leaf, with or without an introduction', () => {
  for (const intro of [book.intro, '', '  ']) {
    const copy = { ...book, intro }
    const offset = intro.trim() ? 2 : 1
    assert.equal(readerPhoto(copy, 0), undefined)
    assert.equal(readerPhoto(copy, pageCount(copy) - 1), undefined)
    if (offset === 2) assert.equal(readerText(copy, true, 1), book.intro)
    for (const [i, id] of copy.order.entries()) {
      assert.equal(readerPhoto(copy, i + offset), id)
      assert.ok(readerText(copy, false, i + offset).includes(desc(byId[id], false)))
      assert.ok(readerText(copy, true, i + offset).includes(byId[id].credit))
    }
    assert.ok(readerText(copy, true, offset).includes(book.captions[ids[0]]))
  }
})

test('the bilingual reader starts paused, escapes book text and shows the selected page only', () => {
  const render = (initial: number, zh: boolean) =>
    renderToStaticMarkup(createElement(BookReader, { book, zh, initial, close() {} }))
  const first = render(-3, true)
  assert.match(first, /aria-label="阅读画册 · 潮起 · &lt;test&gt;"/)
  assert.match(first, /disabled="" aria-label="上一页"/)
  assert.match(first, /自动播放/)
  assert.match(first, /每页停留时间/)
  assert.match(first, /aria-busy="true"/)
  assert.doesNotMatch(first, /潮水漫过沙滩|<test>|<img /)
  const photo = render(2, true)
  assert.match(photo, /潮水漫过沙滩/)
  assert.match(photo, /第 3 页，共 27 页/)
  const end = render(99, false)
  assert.match(end, /Page 27 of 27/)
  assert.match(end, /Play from start/)
  assert.match(end, /disabled="" aria-label="Next page"/)
  assert.match(end, /aria-label="Thumbnails"/)
  assert.match(end, /aria-label="Close reader"/)
})
