import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  center,
  gesture,
  maxZoom,
  movePhoto,
  photoFrame,
  swipeChoice,
  zoomScale,
} from '../lib/quizStage'
import { all, path } from '../lib/gallery'
import { nextPair, type Vote } from '../lib/engine'
require.extensions['.css'] = () => {}
const { Quiz, Setup, PairViewer } = require('../app/QuizStage') as typeof import('../app/QuizStage')

test('the viewer fits both portrait and landscape images without cropping at 100%', () => {
  const box = { w: 300, h: 400 }
  for (const art of all) {
    const f = photoFrame(art, box, 1, { x: -1, y: 1 })
    assert.ok(f.w <= 300.00001 && f.h <= 400.00001)
    assert.ok(Math.abs(f.w / f.h - art.w / art.h) < 1e-8)
    assert.ok(Math.abs(f.x) < 1e-8 && Math.abs(f.y) < 1e-8)
  }
  assert.equal(zoomScale(-1), 1)
  assert.equal(zoomScale(8), maxZoom)
})
test('panning never creates blank space on the edges or moves a letterboxed axis', () => {
  const box = { w: 200, h: 200 },
    art = { w: 400, h: 100 }
  const frame = photoFrame(art, box, 3, center)
  const move = movePhoto(frame, box, 3, gesture([center]), gesture([{ x: 600, y: -600 }]))
  assert.equal(move.scale, 3)
  assert.deepEqual(photoFrame(art, box, move.scale, move.fraction), {
    x: 200,
    y: 0,
    w: 600,
    h: 150,
  })
  const empty = { w: 0, h: 0 }
  const hidden = photoFrame(art, empty, 3, center)
  assert.deepEqual(
    movePhoto(hidden, empty, 3, gesture([center]), gesture([{ x: 200, y: 20 }])).fraction,
    center,
  )
})
test('a two-finger zoom keeps the initial photo detail beneath the moving midpoint', () => {
  const box = { w: 300, h: 300 },
    art = { w: 600, h: 600 }
  const frame = photoFrame(art, box, 1, center)
  const from = gesture([
    { x: 0, y: 20 },
    { x: 80, y: 20 },
  ])
  const to = gesture([
    { x: -20, y: 15 },
    { x: 140, y: 15 },
  ])
  const move = movePhoto(frame, box, 1, from, to)
  assert.equal(move.scale, 2)
  const changed = photoFrame(art, box, move.scale, move.fraction)
  assert.equal((to.x - changed.x) / changed.w, from.x / frame.w)
  assert.equal((to.y - changed.y) / changed.h, from.y / frame.h)
  const small = photoFrame(art, { w: 120, h: 120 }, 2, move.fraction)
  assert.ok(Math.abs(small.x / small.w - move.fraction.x) < 1e-8)
  assert.deepEqual(photoFrame(art, box, 1, move.fraction), frame)
})
test('taps, vertical scrolling and diagonal drags do not count as a quiz swipe', () => {
  assert.equal(swipeChoice(center, { x: 0, y: 0 }), null)
  assert.equal(swipeChoice(center, { x: -55, y: 2 }), null)
  assert.equal(swipeChoice(center, { x: 70, y: 85 }), null)
  assert.equal(swipeChoice(center, { x: -85, y: 15 }), 'a')
  assert.equal(swipeChoice(center, { x: 65, y: -22 }), 'b')
})
test('the viewer shows both originals and has no voting buttons or preference hints', () => {
  const pair = nextPair(all, [], [], 12)
  for (const zh of [true, false]) {
    const html = renderToStaticMarkup(createElement(PairViewer, { pair, zh, close() {} }))
    assert.match(html, zh ? /放大对照/ : /Compare details/)
    assert.match(html, zh ? /返回答题/ : /Back to test/)
    assert.match(html, zh ? /复位/ : /Reset/)
    for (const art of pair) assert.ok(html.includes('src="' + path(art) + '"'))
    assert.equal((html.match(/<img /g) ?? []).length, 2)
    assert.doesNotMatch(html, /DNA|都喜欢|Neither|aria-keyshortcuts|跳过|Skip/)
  }
})
test('setup and quiz keep all categories and progress, hold both images until ready and allow skip', () => {
  const setup = renderToStaticMarkup(createElement(Setup, { zh: true, start() {}, close() {} }))
  assert.equal((setup.match(/aria-pressed="false"/g) ?? []).length, 8)
  assert.match(setup, /开始综合测试/)
  const votes: Vote[] = Array.from({ length: 19 }, (_, i) => ({
    a: all[i * 2].id,
    b: all[i * 2 + 1].id,
    choice: 'a',
  }))
  for (const [count, label] of [
    [0, '初步探索'],
    [6, '细分偏好'],
    [12, '探索边界'],
    [16, '偏好复核'],
    [19, '偏好复核'],
  ] as const) {
    const input = votes.slice(0, count)
    const html = renderToStaticMarkup(
      createElement(Quiz, {
        zh: true,
        session: { votes: input, cats: [], seed: 12 },
        update() {},
        restart() {},
        exit() {},
      }),
    )
    assert.ok(html.includes(label))
    assert.equal((html.match(/data-state="done"/g) ?? []).length, count)
    assert.equal((html.match(/data-state="now"/g) ?? []).length, 1)
    assert.equal((html.match(/data-state="next"/g) ?? []).length, 19 - count)
    assert.ok(html.includes('aria-valuenow="' + count + '"'))
    assert.match(html, /aria-busy="true"/)
    assert.match(html, /disabled="" aria-label="左图"/)
    assert.match(html, /disabled="" aria-label="右图"/)
    assert.match(html, /class="textBtn">跳过/)
    assert.match(html, /放大对照/)
    for (const art of nextPair(all, input, [], 12))
      assert.ok(html.includes('src="' + path(art) + '"'))
  }
})

test('a category test preselects only the requested subject and makes replacing drafts explicit', () => {
  for (const zh of [true, false]) {
    const view = renderToStaticMarkup(
      createElement(Setup, {
        zh,
        preset: 'art',
        replacing: true,
        hasResult: true,
        start() {
          assert.fail('setup should wait for confirmation')
        },
        close() {},
      }),
    )
    assert.equal(view.match(/aria-pressed="true"/g)?.length, 1)
    assert.match(view, /aria-pressed="true"><img[^>]*><b>(艺术绘画|Fine art)<\/b>/)
    assert.match(view, zh ? /替换当前未完成的测试/ : /replaces your unfinished test/)
    assert.match(view, zh ? /审美轨迹/ : /History/)
  }
})
