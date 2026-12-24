import assert from 'node:assert/strict'
import test from 'node:test'
import { all } from '../lib/gallery'
import {
  coverPlan,
  coverSizes,
  fitLines,
  editText,
  paperInk,
  placePhoto,
  startCover,
  coverCrop,
  panCover,
  neutral,
  type Format,
} from '../lib/coverArt'

const images = all.slice(0, 4).map((a) => a.id)
const formats = Object.keys(coverSizes) as Format[]
const cases = function* (count = 3) {
  for (const layout of ['album', 'poster', 'spread'] as const)
    for (const format of formats)
      for (const position of ['top', 'bottom'] as const)
        for (const align of ['left', 'center', 'right'] as const)
          yield { ...startCover('冬日画报', images.slice(0, count)), layout, format, position, align }
}

test('cover keeps a mandatory lead and two distinct, replaceable insets without touching the board', () => {
  const source = [images[0], ...images]
  const copy = source.slice()
  const c = startCover('光与影', source)
  assert.deepEqual(source, copy)
  assert.deepEqual(c.ids, images.slice(0, 3))
  assert.throws(() => startCover('Empty', []))
  const cropped = { ...c, focus: { x: 0.1, y: 0.2, zoom: 1.9 } }
  const moved = placePhoto(cropped, 1, images[0])
  assert.deepEqual(moved.ids, [images[1], images[0], images[2]])
  assert.deepEqual(moved.focus, neutral)
  assert.equal(placePhoto(cropped, 2, images[3]).focus, cropped.focus)
  assert.deepEqual(cropped.ids, c.ids)
  const one = startCover('One', [images[0]])
  assert.equal(placePhoto(one, 1, images[0]), one)
  assert.deepEqual(placePhoto(one, 1, images[1]).ids, images.slice(0, 2))
  for (const i of [-1, 2, 3, 0.7, NaN]) assert.equal(placePhoto(one, i, images[1]), one)
})

test('all 162 layout, anchor, shape and count combinations keep text, hero and insets on canvas', () => {
  const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-6 &&
    Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-6
  let tested = 0
  for (const n of [1, 2, 3])
    for (const c of cases(n)) {
      const { w, h, panel, photos, type } = coverPlan(c)
      assert.deepEqual([w, h], coverSizes[c.format])
      assert.equal(photos.length, n)
      assert.ok(Math.min(w, h) >= 1440)
      for (const r of [panel, ...photos, type]) {
        assert.ok(r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0)
        assert.ok(r.x + r.w <= w + 1e-6 && r.y + r.h <= h + 1e-6)
      }
      assert.ok(type.x >= panel.x && type.y >= panel.y)
      assert.ok(
        type.x + type.w <= panel.x + panel.w + 1e-6 && type.y + type.h <= panel.y + panel.h + 1e-6,
      )
      assert.equal(type.y + type.h / 2 <= h / 2 + 1e-6 || c.position === 'bottom', true)
      for (const [i, p] of photos.entries()) {
        if (i === 0 && c.layout === 'poster') continue
        assert.equal(overlap(p, type), false)
        for (const other of photos.slice(i + 1)) assert.equal(overlap(p, other), false)
      }
      tested++
    }
  assert.equal(tested, 162)
})

test('all original photos maintain aspect and bounded source crops at every cover shape and zoom extreme', () => {
  for (const c of cases()) {
    const box = coverPlan(c).photos[0]
    for (const a of all) {
      for (const zoom of [0, 1, 1.6, 3, 8]) {
        const crop = coverCrop(a.w, a.h, box, { x: -1, y: 1.2, zoom })
        assert.ok(crop.x >= 0 && crop.y >= 0 && crop.w > 0 && crop.h > 0)
        assert.ok(crop.x + crop.w <= a.w + 1e-6 && crop.y + crop.h <= a.h + 1e-6)
        assert.ok(Math.abs(crop.w / crop.h - box.w / box.h) < 1e-6)
      }
    }
  }
  assert.throws(() => coverCrop(0, 1, coverPlan(startCover('x', images)).photos[0]))
})

test('panning is continuous in drawn pixels, with unchanged unavailable axes and no empty margins', () => {
  const box = { x: 0, y: 0, w: 100, h: 100 }
  assert.deepEqual(panCover(200, 100, box, neutral, 20, -40), { x: 0.3, y: 0.5, zoom: 1 })
  assert.deepEqual(panCover(200, 100, box, neutral, -800, 100), { x: 1, y: 0.5, zoom: 1 })
  assert.deepEqual(panCover(200, 100, box, { ...neutral, zoom: 2 }, 1500, -200), {
    x: 0,
    y: 1,
    zoom: 2,
  })
})

test('cover copy handles emoji, Chinese titles, English words, blank lines, and user contrast choices', () => {
  const measure = (s: string) => Array.from(s).length * 10
  assert.deepEqual(fitLines('  ', 45, 10, measure), { size: 0, lines: [] })
  assert.deepEqual(fitLines('桃花🌸', 40, 10, measure), { size: 10, lines: ['桃花🌸'] })
  assert.deepEqual(fitLines('blue hour', 48, 10, measure), { size: 10, lines: ['blue', 'hour'] })
  const long = fitLines('东京🌙夜景摄影集', 30, 10, measure)
  assert.equal(long.lines.join(''), '东京🌙夜景摄影集')
  assert.equal(long.size, 7.5)
  assert.equal(editText('风\n景\0'), '风 景')
  assert.equal(paperInk('#b44431'), '#ffffff')
  assert.equal(paperInk('#f8f5ed'), '#000000')
  assert.throws(() => paperInk('aliceblue'))
})
