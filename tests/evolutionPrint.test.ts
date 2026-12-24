import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { drawPair } from '../lib/evolutionPrint'
import { styleIdentity } from '../lib/styleIdentity'
import { signals, shares } from '../lib/insightSignals'
import { samplePhotos } from '../lib/photoShelf'
import { scoped, axisNames } from '../lib/photoInsights'
import { mark } from '../lib/mark'

const samples = samplePhotos((ids) => ids)
const cool = signals(scoped(samples, 'cooler', [], ''))
const warm = signals(scoped(samples, 'warmer', [], ''))

// Record the print surface separately from the generated art. No image or
// network loader is provided to the renderer, even for real photo groups.
function record(t: TestContext) {
  const noop = () => {}
  const logos: string[] = []
  const text: { word: string; x: number; y: number }[] = []
  const colors: string[] = []
  const artBoxes: number[][] = []
  const original = globalThis.Path2D
  Object.assign(globalThis, {
    Path2D: class {
      constructor(path: string) {
        logos.push(path)
      }
    },
  })
  t.after(() => Object.assign(globalThis, { Path2D: original }))
  const surface = {
    width: 0,
    height: 0,
    getContext: () => ({
      canvas: surface,
      save: noop,
      restore: noop,
      translate: noop,
      scale: noop,
      beginPath: noop,
      clip: noop,
      moveTo: noop,
      lineTo: noop,
      quadraticCurveTo: noop,
      arc: noop,
      stroke: noop,
      fill: noop,
      fillRect: noop,
      closePath: noop,
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      putImageData: noop,
    }),
  }
  const drawing = {
    textAlign: 'left',
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    stroke: noop,
    scale: noop,
    beginPath: noop,
    arc: noop,
    fill: noop,
    strokeRect: noop,
    fillStyle: '',
    fillRect() {
      colors.push(this.fillStyle)
    },
    drawImage(source: unknown, ...box: number[]) {
      assert.equal(source, surface)
      artBoxes.push(box)
    },
    measureText(word: string) {
      return { width: word.length * 50 }
    },
    fillText(word: string, x: number, y: number, width: number) {
      const start =
        x - (this.textAlign === 'left' ? 0 : this.textAlign === 'right' ? width : width / 2)
      assert.ok(width > 0 && start >= 0 && start + width <= 1200 && y > 0 && y < 1680)
      text.push({ word, x, y })
    },
  }
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => drawing,
    ownerDocument: {
      createElement(kind: string) {
        assert.equal(kind, 'canvas')
        return surface
      },
    },
  } as unknown as HTMLCanvasElement
  return { canvas, surface, logos, text, colors, artBoxes }
}

for (const zh of [true, false])
  test('Pair print matches selected profiles and signed differences ' + (zh ? 'zh' : 'en'), (t) => {
    const { canvas, surface, logos, text, colors, artBoxes } = record(t)
    const a = zh ? cool : warm,
      b = zh ? warm : cool
    const input = {
      a,
      b,
      zh,
      guest: zh,
      title: 'private-title',
      photos: ['data:image/jpeg,private'],
      date: '2026-12-02',
    }
    const before = structuredClone(input)
    drawPair(canvas, input)
    assert.deepEqual(input, before)
    assert.deepEqual([canvas.width, canvas.height], [1200, 1680])
    assert.deepEqual([surface.width, surface.height], [0, 0])
    assert.deepEqual(logos, [mark.path])
    assert.equal(artBoxes.length, 2)
    assert.ok(artBoxes[0][0] + artBoxes[0][2] < artBoxes[1][0])
    const copy = text.map((r) => r.word).join(' ')
    assert.match(copy, zh ? /公开样片示例/ : /MY SELECTIONS/)
    assert.match(copy, zh ? /不评价照片好坏/ : /do not rate quality/)
    assert.doesNotMatch(copy, /local-|private|jpeg|2026|NaN|Infinity|undefined/)
    for (const group of [a, b]) {
      assert.ok(copy.includes(styleIdentity(group, zh)!.name))
      assert.ok(copy.includes(group.count + (zh ? ' 张' : ' photos')))
      for (const color of group.palette) assert.ok(colors.includes(color.hex))
      for (const n of shares(group.palette)) assert.ok(copy.includes(n + '%'))
    }
    axisNames(zh).forEach((axis, i) => {
      const baseline = text.find((r) => r.word === axis)!.y
      const delta = b.axes[i] - a.axes[i]
      assert.deepEqual(
        text.filter((r) => r.y === baseline).map((r) => r.word),
        [axis, String(a.axes[i]), String(b.axes[i]), (delta > 0 ? '+' : '') + delta],
      )
    })
  })

test('Equal ranks and a single color produce a valid comparison with a small-sample note', (t) => {
  const { canvas, text } = record(t)
  const a = signals([samples[0]])
  a.palette = [{ hex: '#777777', share: 1, ids: ['private'] }]
  drawPair(canvas, { a, b: a, guest: false, zh: false })
  const copy = text.map((r) => r.word).join(' ')
  assert.match(copy, /All five average percentiles match/)
  assert.match(copy, /1 photo 100%/)
  assert.match(copy, /Small sample/)
  assert.doesNotMatch(copy, /private|1 photos|\+0 /)
})

test('Both groups are required before allocating a print', () => {
  const canvas = {} as HTMLCanvasElement
  assert.throws(
    () => drawPair(canvas, { a: cool, b: signals([]), guest: true, zh: true }),
    /profiles/,
  )
  assert.equal(canvas.width, undefined)
  assert.throws(
    () =>
      drawPair({ getContext: () => null } as unknown as HTMLCanvasElement, {
        a: cool,
        b: warm,
        guest: true,
        zh: true,
      }),
    /Canvas/,
  )
})
