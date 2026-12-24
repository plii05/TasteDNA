import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { campPNG, type CampCard } from '../lib/campPrint'
import { all, byId, path } from '../lib/gallery'
import { islandOf } from '../lib/islands'
import { mark } from '../lib/mark'

const ids = ['r136510', 's16554', 'f3992', 'n61183', 'r149658', 'g9171126', 'n61000']
const initial: CampCard = { ids, correct: 4, days: 1, zh: true }

function stub(t: TestContext, key: string, value: unknown) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, key)
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else Reflect.deleteProperty(globalThis, key)
  })
}

function renderer(t: TestContext, sequence: string[]) {
  const art = sequence.map((id) => byId[id])
  let index = 0
  const noop = () => {}
  const words: string[] = []
  const colors: string[] = []
  const frames: { src: string; x: number; y: number; w: number; h: number }[] = []
  const context = {
    fillStyle: '',
    textAlign: 'left',
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    beginPath: noop,
    arc: noop,
    stroke: noop,
    lineTo: noop,
    moveTo: noop,
    fillRect(x: number, y: number, w: number, h: number) {
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1200 && y + h <= 1680)
      if (h === 14) colors.push(this.fillStyle)
    },
    drawImage(im: HTMLImageElement, x: number, y: number, w: number, h: number) {
      assert.ok(
        w > 0 &&
          h > 0 &&
          x >= 60 - 1e-6 &&
          y >= 266 - 1e-6 &&
          x + w <= 1140 + 1e-6 &&
          y + h <= 1410 + 1e-6,
      )
      assert.ok(Math.abs(w / h - im.naturalWidth / im.naturalHeight) < 1e-6)
      for (const f of frames) assert.ok(x >= f.x + f.w || y >= f.y + f.h + 100)
      frames.push({ src: im.src, x, y, w, h })
    },
    measureText(s: string) {
      return { width: Array.from(s).length * 19 }
    },
    fillText(s: string, x: number, y: number, w: number) {
      const start = x - (this.textAlign === 'center' ? w / 2 : this.textAlign === 'right' ? w : 0)
      assert.ok(start > 0 && w > 0 && start + w < 1200 && y > 0 && y < 1680)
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
      cb(new Blob(['camp'], { type }))
    },
  }
  stub(t, 'document', {
    createElement(tag: string) {
      assert.equal(tag, 'canvas')
      return canvas
    },
  })
  stub(
    t,
    'Image',
    class {
      art = art[index++]
      naturalWidth = this.art.w
      naturalHeight = this.art.h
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
  return { words, colors, frames, canvas }
}

for (const zh of [true, false]) {
  test(
    'Completion card prints all seven picks, credits and palettes in lesson order ' +
      (zh ? 'zh' : 'en'),
    async (t) => {
      const { frames, colors, words, canvas } = renderer(t, ids)
      const file = await campPNG({ ...initial, zh })
      const art = ids.map((id) => byId[id])
      assert.deepEqual(
        frames.map((f) => f.src),
        art.map(path),
      )
      assert.deepEqual(
        colors,
        art.flatMap((a) => a.palette),
      )
      const credits = art.map((a) => a.credit)
      assert.deepEqual(
        words.filter((s) => credits.includes(s)),
        credits,
      )
      assert.deepEqual(
        words.filter((s) => /^0[1-7]$/.test(s)),
        ['01', '02', '03', '04', '05', '06', '07'],
      )
      assert.deepEqual(words.slice(-6), [
        zh ? '实际练习天数' : 'Practice days',
        '1',
        zh ? '选中的风格区' : 'Regions in my picks',
        String(new Set(art.map(islandOf)).size),
        zh ? '辨析题答对数' : 'Correct quiz answers',
        '4 / 7',
      ])
      assert.ok(words.includes(zh ? '我的七次选择' : 'My seven picks'))
      assert.doesNotMatch(
        words.join(' '),
        /https?:|file:|data:image|private|NaN|undefined|Infinity/,
      )
      assert.equal(file.type, 'image/png')
      assert.deepEqual([canvas.width, canvas.height], [0, 0])
    },
  )
}
test('Small pools preserve repeated choices and embedded art, including a zero quiz score', async (t) => {
  const seq = Array(7).fill(ids[0])
  const embedded = 'data:image/webp;base64,asset'
  stub(t, 'tasteImages', { [seq[0]]: embedded })
  const { frames, words } = renderer(t, seq)
  const pending = campPNG({ ids: seq, zh: true, days: 7, correct: 0 })
  seq[0] = ids[1]
  await pending
  assert.deepEqual(
    frames.map((f) => f.src),
    Array(7).fill(embedded),
  )
  assert.deepEqual(words.slice(-6), [
    '实际练习天数',
    '7',
    '选中的风格区',
    '1',
    '辨析题答对数',
    '0 / 7',
  ])
})
test('Print rejects private IDs and invalid totals before fetching any images', async () => {
  for (const invalid of [
    [],
    ids.slice(1),
    [...ids, ids[0]],
    ...['local-note', '__proto__', 'constructor', 'file:///personal', ''].map((x) => [
      x,
      ...ids.slice(1),
    ]),
  ])
    await assert.rejects(
      campPNG({ ...initial, ids: invalid }),
      /Unknown catalogue|Invalid completion/,
    )
  for (const n of [-1, 1.5, 8, Infinity, NaN]) {
    await assert.rejects(campPNG({ ...initial, correct: n }), /Invalid completion/)
    await assert.rejects(campPNG({ ...initial, days: n }), /Invalid completion/)
  }
  await assert.rejects(campPNG({ ...initial, days: 0 }), /Invalid completion/)
})
test('Incomplete images or an empty encoder cannot leave a partial download', async (t) => {
  const { canvas } = renderer(t, ids)
  canvas.toBlob = (cb) => cb(null)
  await assert.rejects(campPNG(initial), /encode/)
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
  await assert.rejects(campPNG(initial), /Incomplete/)
  assert.deepEqual([canvas.width, canvas.height], [0, 0])
})
test('Panoramas and narrow vertical posters fit together without cropping', async (t) => {
  const sorted = all.slice().sort((a, b) => a.w / a.h - b.w / b.h)
  const seq = [0, -1, -2, 1, 2, -3, 3].map((i) => sorted.at(i)!.id)
  const { frames } = renderer(t, seq)
  await campPNG({ ...initial, ids: seq, correct: 7 })
  assert.equal(frames.length, 7)
})
