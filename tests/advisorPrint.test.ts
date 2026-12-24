import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { advisorPNG } from '../lib/advisorPrint'
import { advise } from '../lib/advisor'
import { samplePhotos } from '../lib/photoShelf'
import { byId, workTitle } from '../lib/gallery'
import { axisNames } from '../lib/photoInsights'
import { mark } from '../lib/mark'
import type { PersonalPhoto } from '../lib/photoTypes'

const samples = samplePhotos((x) => x)
const personal = 'data:image/jpeg;base64,UEhPVE8='
const file = {
  ...samples[0],
  id: 'local-private-id',
  label: 'private-file.jpeg',
  album: 'private-album',
  at: 1777788883333,
  src: personal,
}
const input = (photo: PersonalPhoto, zh: boolean) => {
  const advice = advise({
    photo,
    goal: 'balance',
    zh,
    items: [],
    likes: [],
    history: [],
    journal: { version: 1, runs: [] },
    styles: [],
    variant: 0,
  })
  return {
    photo,
    zh,
    advice: {
      ...advice,
      personal: ['private-activity'],
      baseline: [123],
      references: [{ id: 'secret-id', reason: 'private note' }],
    },
  }
}

function stub(t: TestContext, key: string, value: unknown) {
  const old = Object.getOwnPropertyDescriptor(globalThis, key)
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  t.after(() => {
    if (old) Object.defineProperty(globalThis, key, old)
    else Reflect.deleteProperty(globalThis, key)
  })
}
function renderer(t: TestContext, width: number, height: number) {
  const words: string[] = [],
    colors: string[] = [],
    rendered: string[] = []
  const noop = () => {}
  const context = {
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    stroke: noop,
    fillStyle: '',
    font: '',
    textAlign: '',
    measureText(text: string) {
      const size = Number(this.font.match(/(\d+)px/)?.[1] || 25)
      return {
        width: Array.from(text).reduce((s, v) => s + (v.charCodeAt(0) > 255 ? 1 : 0.54) * size, 0),
      }
    },
    drawImage(im: HTMLImageElement, x: number, y: number, w: number, h: number) {
      assert.ok(x >= 59.99 && y >= 253.99 && w > 0 && h > 0 && x + w <= 1140.01 && y + h <= 934.01)
      assert.ok(Math.abs(w / h - width / height) < 1e-6)
      rendered.push(im.src)
    },
    fillRect(x: number, y: number, w: number, h: number) {
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1200 && y + h <= 1680)
      if (h === 22) colors.push(this.fillStyle)
    },
    fillText(s: string, x: number, y: number, w: number) {
      const left = this.textAlign === 'right' ? x - w : x
      assert.ok(left > 0 && left + w < 1200 && y >= 30 && y < 1660)
      words.push(s)
    },
  }
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => context,
    toBlob(cb: BlobCallback, type: string) {
      assert.deepEqual([this.width, this.height], [1200, 1680])
      assert.equal(type, 'image/png')
      cb(new Blob(['output'], { type }))
    },
  }
  stub(t, 'document', {
    createElement: (tag: string) => {
      assert.equal(tag, 'canvas')
      return canvas
    },
  })
  stub(
    t,
    'Image',
    class {
      naturalWidth = width
      naturalHeight = height
      async decode() {}
    },
  )
  stub(
    t,
    'Path2D',
    class {
      constructor(p: string) {
        assert.equal(p, mark.path)
      }
    },
  )
  return { canvas, words, colors, rendered }
}
for (const zh of [true, false]) {
  test(
    'Gallery critique keeps uncropped sample image, credit, measurements and exercise ' +
      (zh ? 'zh' : 'en'),
    async (t) => {
      const photo = samples.find((p) => (zh ? p.w >= 1.27 * p.h : p.w < p.h))!
      const work = byId[photo.id.slice('local-sample-'.length)]
      const { words, canvas, rendered, colors } = renderer(t, photo.w, photo.h)
      const obj = input(photo, zh)
      const png = await advisorPNG(obj)
      assert.equal(png.type, 'image/png')
      assert.deepEqual([canvas.width, canvas.height], [0, 0])
      assert.deepEqual(rendered, [photo.src])
      assert.deepEqual(
        colors,
        photo.visual.palette.map((c) => c.hex),
      )
      const { advice } = obj
      assert.ok(words.includes(workTitle(work, zh)) && words.includes(work.credit))
      for (const s of [
        ...axisNames(zh),
        advice.title,
        advice.adjust,
        advice.strength,
        advice.task.title,
        ...advice.task.steps,
      ]) {
        assert.ok(words.join('').replaceAll(' ', '').includes(s.replaceAll(' ', '')), s)
      }
      assert.doesNotMatch(words.join(' '), /secret|private|undefined|NaN|Infinity/)
    },
  )
}
test('Study keeps the sample attribution and renders the adjusted frame', async (t) => {
  const p = { ...samples[0], src: personal }
  const { words, rendered } = renderer(t, 400, 500)
  await advisorPNG(input(p, true))
  assert.deepEqual(rendered, [personal])
  assert.ok(words.includes(byId[p.id.slice(13)].credit + ' · 裁剪试作'))
})
test('A private photo prints without names, history, notes or private labels, even across a pending decode', async (t) => {
  const { words, rendered } = renderer(t, 1220, 240)
  const args = input({ ...file }, false)
  const pending = advisorPNG(args)
  args.photo.src = 'https://invalid.example/'
  args.advice.task.steps[0] = 'private-late-change'
  await pending
  assert.deepEqual(rendered, [personal])
  assert.ok(words.includes('Personal photograph'))
  assert.doesNotMatch(words.join(' '), /data:image|private|1777788883333|secret|http:/)
})
test('Invalid sources and malformed data fail before loading an image', async () => {
  for (const src of [
    '',
    'file:///a.jpeg',
    'https://invalid.example/a.png',
    'data:image/svg+xml;base64,AA==',
    'javascript:1',
  ]) {
    await assert.rejects(advisorPNG(input({ ...file, src }, true)), /local photo/)
  }
  await assert.rejects(
    advisorPNG(input({ ...file, id: 'local-sample-constructor' }, true)),
    /Unknown sample/,
  )
  const obj = input(file, true)
  obj.advice.values[0] = NaN
  await assert.rejects(advisorPNG(obj), /Invalid critique/)
})
test('Failed decode or encoding cannot leave a stale canvas available for download', async (t) => {
  const { canvas } = renderer(t, 600, 600)
  canvas.toBlob = (cb) => cb(null)
  await assert.rejects(advisorPNG(input(file, true)), /encode/)
  assert.deepEqual([canvas.width, canvas.height], [0, 0])
  stub(
    t,
    'Image',
    class {
      naturalWidth = 0
      naturalHeight = 1
      async decode() {}
    },
  )
  await assert.rejects(advisorPNG(input(file, true)), /Incomplete photo/)
  assert.deepEqual([canvas.width, canvas.height], [0, 0])
})
