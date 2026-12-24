import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { type PracticeCard, practicePNG } from '../lib/practicePrint'
import { samplePhotos } from '../lib/photoShelf'
import { visualAxes } from '../lib/insightSignals'
import { byId } from '../lib/gallery'
import { axisNames } from '../lib/photoInsights'
import { emptyJournal } from '../lib/campJournal'
import { brief, grade, type Attempt } from '../lib/practice'

const [first, second] = samplePhotos((ids) => ids)
function sample(zh: boolean) {
  const attempt = {
    day: 4,
    level: 3,
    at: 1777111222333,
    before: visualAxes([first.visual]),
    after: visualAxes([second.visual]),
  }
  return {
    zh,
    rows: [],
    journal: emptyJournal(),
    pair: { a: { ...first }, b: { ...second }, attempt, demo: true },
  }
}

function mock(t: TestContext, name: string, value: unknown) {
  const old = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { configurable: true, value })
  t.after(() => {
    if (old) Object.defineProperty(globalThis, name, old)
    else Reflect.deleteProperty(globalThis, name)
  })
}
function render(t: TestContext) {
  const words: string[] = [],
    photos: string[] = []
  const noop = () => {}
  const context = {
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    stroke: noop,
    textAlign: '',
    measureText: (s: string) => ({ width: s.length * 23 }),
    fillText(s: string, x: number, y: number, w: number) {
      const left = this.textAlign === 'right' ? x - w : x
      assert.ok(left > 0 && left + w < 1200 && y > 0 && y < 1660)
      words.push(s)
    },
    fillRect(x: number, y: number, w: number, h: number) {
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1200.01 && y + h <= 1680.01)
    },
    drawImage(im: HTMLImageElement, x: number, y: number, w: number, h: number) {
      const left = 60 + 552 * photos.length
      assert.ok(x >= left - 0.01 && x + w <= left + 528.01 && y >= 319.99 && y + h <= 812.01)
      assert.ok(w > 0 && h > 0 && Math.abs(w / h - im.naturalWidth / im.naturalHeight) < 1e-6)
      photos.push(im.src)
    },
  }
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => context,
    toBlob(callback: BlobCallback, type: string) {
      assert.equal(type, 'image/png')
      assert.deepEqual([this.width, this.height], [1200, 1680])
      callback(new Blob(['card'], { type }))
    },
  }
  let sequence = 0
  mock(
    t,
    'Image',
    class {
      naturalWidth = ++sequence % 2 ? 640 : 1280
      naturalHeight = 960
      async decode() {}
    },
  )
  mock(t, 'document', { createElement: () => canvas })
  mock(t, 'Path2D', class {})
  return { words, photos, canvas }
}

for (const zh of [true, false]) {
  test(
    'Practice sample exports credited uncropped images and the original target, changes and next step ' +
      (zh ? 'zh' : 'en'),
    async (t) => {
      const { words, photos, canvas } = render(t)
      const card = sample(zh)
      const { attempt } = card.pair
      const result = grade(attempt, zh)
      const file = await practicePNG(card)
      assert.equal(file.type, 'image/png')
      assert.deepEqual([canvas.width, canvas.height], [0, 0])
      assert.deepEqual(photos, [first.src, second.src])
      for (const label of [
        zh ? '样片演示' : 'SAMPLE DEMO',
        byId[first.id.slice(13)].credit,
        byId[second.id.slice(13)].credit,
        ...axisNames(zh),
        result.headline,
      ])
        assert.ok(words.includes(label), label)
      for (const expected of [brief(attempt.day, attempt.level, zh).goal, result.next]) {
        assert.ok(
          words.join('').replaceAll(' ', '').includes(expected.replaceAll(' ', '')),
          expected,
        )
      }
      attempt.after.forEach((v, i) => {
        const change = v - attempt.before[i]
        assert.ok(words.includes(String(attempt.before[i])) && words.includes(String(v)))
        assert.ok(words.includes((change > 0 ? '+' : '') + change))
      })
    },
  )
  test(
    'Growth card counts the latest attempt per lesson, includes actual difficulty, and never decodes photos ' +
      (zh ? 'zh' : 'en'),
    async (t) => {
      const { words, photos } = render(t)
      const make = (day: number, level: number, at: number, change: number): Attempt => ({
        day,
        level,
        at,
        before: [10, 10, 40, 10, 10],
        after: [10, 10 + change, 40 + change, 10, 10],
      })
      const rows = [make(0, 2, 300, 11), make(1, 1, 200, -8), make(0, 1, 100, 15)]
      await practicePNG({ zh, rows, journal: emptyJournal() })
      assert.deepEqual(photos, [])
      for (const label of [
        '3',
        '2 / 7',
        '1 / 7',
        zh ? 'L1  达标' : 'L1  Met',
        zh ? 'L2  再练' : 'L2  Retry',
      ])
        assert.ok(words.includes(label), label)
      assert.equal(words.filter((s) => s === brief(0, 1, zh).title).length, 2)
      assert.ok(
        words
          .join('')
          .replaceAll(' ', '')
          .includes(brief(0, 1, zh).goal.replaceAll(' ', '')),
      )
    },
  )
}
test('Private labels, dates and other attempts never appear on a single assignment card', async (t) => {
  const { words, photos } = render(t)
  const card = sample(false)
  card.pair.demo = false
  const sources = ['data:image/jpeg;base64,QQ==', 'data:image/jpeg;base64,Qg==']
  ;[card.pair.a, card.pair.b].forEach((p, i) => {
    Object.assign(p, {
      id: 'private-' + i,
      album: 'private-album',
      label: 'private-name',
      src: sources[i],
    })
  })
  const file = practicePNG({ ...card, rows: [{ ...card.pair.attempt, day: 0 }] })
  card.pair.a.src = 'https://example.invalid/'
  card.pair.attempt.before[0] = 999
  await file
  assert.deepEqual(photos, sources)
  assert.doesNotMatch(
    words.join(' '),
    /private|data:image|1777111222333|Borrow warm light|SAMPLE DEMO|999/,
  )
})
test('Reject empty histories, inconsistent measurements, misattributed samples and nonlocal photo sources before decoding', async () => {
  const card: PracticeCard = sample(true)
  await assert.rejects(practicePNG({ ...card, pair: undefined }), /No practice history/)
  const pair = card.pair!
  await assert.rejects(practicePNG({ ...card, pair: { ...pair, demo: false } }), /sample label/)
  await assert.rejects(
    practicePNG({ ...card, pair: { ...pair, a: { ...pair.a, src: pair.b.src } } }),
    /Unknown sample/,
  )
  for (const src of [
    'https://example.invalid/a.jpg',
    'data:image/svg+xml;base64,XA==',
    'file://photo.png',
  ]) {
    await assert.rejects(
      practicePNG({
        ...card,
        pair: { ...pair, demo: false, a: { ...pair.a, id: 'local-one', src } },
      }),
      /local photo/,
    )
  }
  pair.attempt.before[0] = (pair.attempt.before[0] + 1) % 101
  await assert.rejects(practicePNG(card), /Stale assessment/)
})
test('Encoding failure releases the canvas', async (t) => {
  const { canvas } = render(t)
  canvas.toBlob = (cb) => cb(null)
  await assert.rejects(practicePNG(sample(true)), /encode/)
  assert.deepEqual([canvas.width, canvas.height], [0, 0])
})
