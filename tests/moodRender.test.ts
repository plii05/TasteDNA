import test from 'node:test'
import assert from 'node:assert/strict'
import { all, path } from '../lib/gallery'
import { size, type Picture, type Note, type Mood } from '../lib/moodTypes'
import {
  drawBoard,
  loadImages,
  exportBoard,
  imageCrop,
  noteLines,
  clippedNotes,
} from '../lib/moodRender'

const photo: Picture = {
  kind: 'image',
  id: all[0].id,
  key: 'a',
  x: 10,
  y: 20,
  w: 250,
  h: 200,
  locked: false,
  zoom: 1,
  fx: 0.5,
  fy: 0.5,
}
const caption: Note = {
  key: 'n',
  kind: 'text',
  locked: false,
  x: 40,
  y: 60,
  w: 80,
  h: 50,
  font: 20,
  bold: true,
  serif: true,
  align: 'center',
  color: '#223344',
  text: 'Salt & Air',
}
const doc: Mood = {
  title: 'Draft',
  paper: 'landscape',
  layout: 'editorial',
  bg: '#fbfbfb',
  layers: [
    photo,
    caption,
    { key: 'c', kind: 'palette', x: 0, y: 250, w: 100, h: 30, locked: true },
  ],
}
const image = { naturalWidth: 1000, naturalHeight: 600 } as HTMLImageElement
const images = new Map([[photo.id, image]])
const colors = ['#010203', '#556677']
function context(width: number, height: number) {
  const calls: unknown[][] = []
  const canvas = { width, height }
  const ctx = {
    canvas,
    save() {},
    restore() {},
    beginPath() {},
    clip() {},
    rect() {},
    fillStyle: '',
    font: '',
    textAlign: '',
    setTransform(...args: number[]) {
      calls.push(['transform', ...args])
    },
    measureText(s: string) {
      return { width: Array.from(s).length * 10 }
    },
    fillText(...args: unknown[]) {
      calls.push(['text', this.font, this.fillStyle, this.textAlign, ...args])
    },
    drawImage(...args: unknown[]) {
      calls.push(['image', ...args])
    },
    fillRect(...args: number[]) {
      calls.push(['fill', this.fillStyle, ...args])
    },
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, canvas }
}

test('all catalogue images cover the box at different zoom and focal positions without stretching or sampling outside', () => {
  for (const { w, h } of all)
    for (const zoom of [1, 1.85, 3])
      for (const fx of [0, 0.5, 1]) {
        const crop = imageCrop({ ...photo, zoom, fx, fy: 1 - fx }, w, h)
        assert.ok(
          crop.x >= 0 && crop.y >= 0 && crop.x + crop.w <= w + 1e-8 && crop.y + crop.h <= h + 1e-8,
        )
        assert.ok(Math.abs(crop.w / crop.h - photo.w / photo.h) < 1e-8)
      }
  assert.deepEqual(imageCrop(photo, 1000, 600), { x: 125, y: 0, w: 750, h: 600 })
  assert.deepEqual(imageCrop({ ...photo, zoom: 2, fx: 1, fy: 0 }, 1000, 600), {
    x: 625,
    y: 0,
    w: 375,
    h: 300,
  })
})

test('Latin, CJK and explicit lines share one wrap policy and overflowing notes show ellipses', () => {
  const { ctx } = context(600, 450)
  assert.deepEqual(noteLines(ctx, caption).lines, ['Salt &', 'Air'])
  assert.deepEqual(noteLines(ctx, { ...caption, w: 40, text: '微风海岸日落' }).lines, [
    '微风海岸',
    '日落',
  ])
  assert.deepEqual(noteLines(ctx, { ...caption, w: 40, text: 'Rain\r\nBlue' }).lines, [
    'Rain',
    'Blue',
  ])
  const long = { ...caption, w: 40, text: 'ABCDEFGHXYZ' }
  assert.deepEqual(noteLines(ctx, long).lines, ['ABCD', 'EFG…'])
  assert.deepEqual(clippedNotes(ctx, { ...doc, layers: [photo, long] }), ['n'])
  assert.deepEqual(clippedNotes(ctx, doc), [])
  assert.deepEqual(noteLines(ctx, { ...caption, w: 30, text: 'A👩‍🎨B', h: 100 }).lines, [
    'A',
    '👩‍🎨',
    'B',
  ])
})

test('high-resolution and preview canvases apply identical native crops, alignment and layer order', () => {
  const preview = context(600, 450),
    full = context(3200, 2400)
  for (const { ctx } of [preview, full]) drawBoard(ctx, doc, images, colors)
  assert.deepEqual(preview.calls.slice(1), full.calls.slice(1))
  assert.deepEqual(preview.calls[0], ['transform', 0.5, 0, 0, 0.5, 0, 0])
  const ops = preview.calls.filter((c) => c[0] !== 'transform')
  assert.deepEqual(ops[0], ['fill', doc.bg, 0, 0, 1200, 900])
  assert.deepEqual(ops[1], ['image', image, 125, 0, 750, 600, 10, 20, 250, 200])
  assert.match(String(ops[2][1]), /^700 20px "Cormorant Garamond"/)
  assert.deepEqual(ops[2].slice(2, 6), [caption.color, 'center', 'Salt &', 80])
  assert.deepEqual(ops.slice(-2), [
    ['fill', colors[0], 0, 250, 100, 30],
    ['fill', colors[1], 50, 250, 50, 30],
  ])
  assert.throws(() => drawBoard(preview.ctx, doc, new Map(), colors), /Missing image/)
})

test('decoding deduplicates photos, honors offline paths and rejects missing works', async () => {
  const decoded: string[] = []
  const old = Object.getOwnPropertyDescriptor(globalThis, 'Image')
  try {
    class MockImage {
      src = ''
      naturalWidth = 80
      naturalHeight = 40
      async decode() {
        decoded.push(this.src)
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: MockImage, configurable: true })
    assert.equal((await loadImages([photo.id, photo.id])).size, 1)
    assert.deepEqual(decoded, [path(all[0])])
    await assert.rejects(loadImages(['constructor']), /Unknown work/)
  } finally {
    if (old) Object.defineProperty(globalThis, 'Image', old)
    else Reflect.deleteProperty(globalThis, 'Image')
  }
})

test('export requests the correct MIME, size and orientation, releases large canvases, and reports encoding failures', async () => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const { ctx, canvas } = context(0, 0)
  let dims: number[] = [],
    fail = false
  try {
    const el = Object.assign(canvas, {
      getContext: () => ctx,
      toBlob(callback: BlobCallback, type: string) {
        dims = [canvas.width, canvas.height]
        callback(fail ? null : new Blob(['mock'], { type }))
      },
    })
    Object.defineProperty(globalThis, 'document', {
      value: { createElement: () => el },
      configurable: true,
    })
    for (const paper of ['square', 'landscape', 'portrait'] as const)
      for (const edge of [1600, 3200] as const)
        for (const format of ['png', 'jpeg'] as const) {
          const blob = await exportBoard({ ...doc, paper }, images, colors, format, edge)
          const { w, h } = size(paper)
          assert.equal(blob.type, 'image/' + format)
          assert.equal(Math.max(...dims), edge)
          assert.equal(dims[0] / dims[1], w / h)
          assert.equal(canvas.width * canvas.height, 0)
        }
    fail = true
    await assert.rejects(exportBoard(doc, images, colors, 'png', 1600), /encode/)
    assert.deepEqual([canvas.width, canvas.height], [0, 0])
  } finally {
    if (old) Object.defineProperty(globalThis, 'document', old)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})
