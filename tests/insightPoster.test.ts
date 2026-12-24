import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { insightPoster, type PosterData } from '../lib/insightPoster'
import { mark } from '../lib/mark'

const history = {
  a: '2026-02',
  b: '2026-04',
  n1: 5,
  n2: 7,
  first: [70, 32, 36, 41, 83],
  second: [68, 63, 52, 85, 81],
  manual: false,
}
const sample: PosterData = {
  zh: true,
  guest: false,
  count: 12,
  scope: '单个相册',
  colors: [
    { hex: '#e2472a', name: '橙红', share: 45 },
    { hex: '#fffdfb', name: '白色', share: 25 },
    { hex: '#162527', name: '深青', share: 16 },
    { hex: '#7193ab', name: '蓝色', share: 8 },
    { hex: '#f9b9e0', name: '粉色', share: 6 },
  ],
  formats: [6, 5, 1],
  light: Array.from({ length: 16 }, (_, i) => i / 15 - 0.5),
  symmetry: 5,
  detail: 3,
  axes: [0, 50, 47, 100, 85],
  target: { name: '测试选择', count: 16, axes: [2, 50, 66, 98, 60] },
  days: 2,
  history,
}

function renderer(t: TestContext, failure?: 'context' | 'encode') {
  const text: { word: string; x: number; y: number; limit: number }[] = []
  const rects: { x: number; y: number; w: number; h: number; color: string }[] = []
  const arcs: number[][] = []
  const logos: string[] = []
  const size: number[] = []
  const noop = () => {}
  const ctx = {
    fillStyle: '',
    save: noop,
    restore: noop,
    rotate: noop,
    scale: noop,
    translate: noop,
    beginPath: noop,
    closePath: noop,
    lineTo: noop,
    moveTo: noop,
    clip: noop,
    rect: noop,
    strokeRect: noop,
    fill: noop,
    stroke: noop,
    arc(...args: number[]) {
      arcs.push(args)
    },
    fillText(word: string, x: number, y: number, limit: number) {
      text.push({ word, x, y, limit })
    },
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, color: this.fillStyle })
    },
    drawImage() {
      assert.fail('No photos should enter this poster.')
    },
  }
  const canvas = {
    width: 0,
    height: 0,
    getContext(kind: string) {
      assert.equal(kind, '2d')
      return failure === 'context' ? null : ctx
    },
    toBlob(done: (file: Blob | null) => void, type: string) {
      assert.equal(type, 'image/png')
      size.push(this.width, this.height)
      done(failure === 'encode' ? null : new Blob(['fixture'], { type }))
    },
  }
  const original = { document: globalThis.document, Path2D: globalThis.Path2D }
  Object.assign(globalThis, {
    Path2D: class {
      constructor(path: string) {
        logos.push(path)
      }
    },
    document: {
      createElement: (name: string) => {
        assert.equal(name, 'canvas')
        return canvas
      },
      fonts: { load: () => Promise.reject(new Error('system fonts only')) },
    },
  })
  t.after(() => Object.assign(globalThis, original))
  return { canvas, text, rects, arcs, size, logos }
}

test('aggregate PNG uses measured colors, exposure grid, exact counts and aligned percentile data', async (t) => {
  const rec = renderer(t)
  const inputs = {
    ...sample,
    album: 'private-album',
    src: 'data:image/jpeg;base64,private',
    label: 'private-label',
    photos: ['private-id'],
  }
  const before = structuredClone(inputs)
  const result = await insightPoster(inputs)
  assert.deepEqual(inputs, before)
  assert.equal(result.type, 'image/png')
  assert.deepEqual(rec.size, [1200, 2346])
  assert.deepEqual(rec.logos, [mark.path])
  assert.deepEqual([rec.canvas.width, rec.canvas.height], [0, 0])
  const copy = rec.text.map((x) => x.word).join(' ')
  assert.doesNotMatch(copy, /private|jpeg|base64|NaN|undefined|Infinity/)
  assert.match(copy, /单个相册.+12 张/)
  assert.match(copy, /2026-02.+2026-04/)
  assert.match(copy, /与拍摄时间无关/)
  assert.match(copy, /测试选择.+16/)
  assert.match(copy, /5 \/ 12.+3 \/ 12/)
  for (const chip of inputs.colors) {
    assert.ok(rec.rects.some((b) => b.color === chip.hex))
    assert.ok(copy.includes(chip.hex.toUpperCase()) && copy.includes(chip.share + '%'))
  }
  for (const line of rec.text) {
    assert.ok(line.x > 0 && line.x < 1200 && line.y > 0 && line.y < rec.size[1] && line.limit > 0)
  }
  for (const arc of rec.arcs) assert.ok(arc.every(Number.isFinite))
  const tiles = rec.rects.filter((r) => r.color.startsWith('rgb('))
  assert.equal(tiles.length, 16)
  assert.equal(tiles[0].color, 'rgb(24,24,24)')
  assert.equal(tiles.at(-1)!.color, 'rgb(232,232,232)')
  const column = (x: number) =>
    rec.text.filter((w) => w.x === x && w.y > 1502 && w.y < 1850).map((w) => Number(w.word))
  assert.deepEqual(column(979), inputs.axes)
  assert.deepEqual(column(1090), inputs.target.axes)
  for (const values of [history.first, history.second]) assert.ok(copy.includes(values.join(' ')))
})

test('manual sample groups are clearly labelled with no invented dates, hidden scope or comparison', async (t) => {
  const rec = renderer(t)
  await insightPoster({
    ...sample,
    zh: false,
    guest: true,
    scope: 'unused-scope',
    target: { name: 'Test picks', count: 0, axes: [] },
    colors: [{ hex: '#ffffff', name: 'White', share: 100 }],
    history: { ...history, manual: true, a: 'A', b: 'B' },
  })
  const copy = rec.text.map((x) => x.word).join(' ')
  assert.match(copy, /Sample insights/)
  assert.match(copy, /No works to compare/)
  assert.match(copy, /Group comparison/)
  assert.match(copy, /100% #FFFFFF/)
  assert.doesNotMatch(copy, /2026|import day|unused-scope|NaN|undefined/)
  assert.equal(rec.text.filter((x) => x.x === 1090).length, 0)
})

test('one photo has an abbreviated layout and a small-sample note', async (t) => {
  const rec = renderer(t)
  await insightPoster({
    ...sample,
    zh: false,
    count: 1,
    days: 1,
    scope: 'One album',
    formats: [0, 0, 1],
    detail: 0,
    symmetry: 1,
    history: null,
  })
  const copy = rec.text.map((x) => x.word).join(' ')
  assert.deepEqual(rec.size, [1200, 2028])
  assert.match(copy, /1 photo My visual taste 1 import day/)
  assert.match(copy, /Small sample/)
  assert.doesNotMatch(copy, /2026|Import comparison|NaN|undefined/)
})

test('a missing palette fails before a canvas is allocated', async () => {
  await assert.rejects(insightPoster({ ...sample, colors: [] }), /palette/)
  await assert.rejects(insightPoster({ ...sample, count: 0 }), /palette/)
})

for (const failure of ['context', 'encode'] as const)
  test('releases allocated canvas on ' + failure + ' failure', async (t) => {
    const rec = renderer(t, failure)
    await assert.rejects(insightPoster(sample), failure === 'context' ? /Canvas/ : /PNG/)
    assert.deepEqual([rec.canvas.width, rec.canvas.height], [0, 0])
  })
