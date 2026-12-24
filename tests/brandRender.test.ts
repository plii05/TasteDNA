import assert from 'node:assert/strict'
import test from 'node:test'
import { drawBrand, primaryCount } from '../lib/brandRender'
import { center, scenes, dimensions, compositions, spaces, type BrandArt } from '../lib/brandTypes'
import { contrast } from '../lib/brandEngine'

const art: BrandArt = {
  kit: {
    name: '潮汐手记',
    colors: ['#f8f6ed', '#153438', '#0b5f77', '#9bc6c1', '#e87147'],
    face: 'editorial',
    composition: 'split',
    space: 'regular',
    align: 'left',
  },
  copy: { title: '潮汐手记', subtitle: '光影与日常', author: '' },
  scene: 'social',
  focus: center,
  ids: ['a', 'b', 'c', 'd'],
  zh: true,
}
const images = new Map(
  art.ids.map((id, i) => [
    id,
    { naturalWidth: i === 0 ? 800 : 510, naturalHeight: i === 0 ? 534 : 712 } as HTMLImageElement,
  ]),
)
type Rect = { x: number; y: number; w: number; h: number }

// Record print-space geometry with deterministic font metrics, independent
// of locally installed fonts or a browser canvas implementation.
function render(value: BrandArt, scale = 1) {
  const [W, H] = dimensions[value.scene]
  const photos: { rect: Rect; crop: Rect }[] = []
  const labels: { text: string; rect: Rect; color: string }[] = []
  const fills: string[] = []
  let stack = 0
  const canvas = { width: W * scale, height: H * scale }
  const ctx = {
    canvas,
    font: '',
    textAlign: '',
    fillStyle: '',
    save() {
      stack++
    },
    restore() {
      stack--
    },
    setTransform() {},
    beginPath() {},
    moveTo() {},
    bezierCurveTo() {},
    fill() {
      fills.push(this.fillStyle)
    },
    fillRect() {
      fills.push(this.fillStyle)
    },
    measureText(str: string) {
      const size = parseFloat(this.font.split(' ')[1])
      const width = Array.from(str).reduce(
        (n, g) => n + (g.codePointAt(0)! > 255 ? 1 : 0.6) * size,
        0,
      )
      return { width, actualBoundingBoxAscent: size * 0.8, actualBoundingBoxDescent: size * 0.2 }
    },
    fillText(text: string, x: number, y: number, limit: number) {
      const {
        width,
        actualBoundingBoxAscent: a,
        actualBoundingBoxDescent: b,
      } = this.measureText(text)
      const w = Math.min(limit, width)
      const rect = { x: this.textAlign === 'left' ? x : x - w / 2, y: y - a, w, h: a + b }
      labels.push({ text, rect, color: this.fillStyle })
    },
    drawImage(
      img: HTMLImageElement,
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      x: number,
      y: number,
      w: number,
      h: number,
    ) {
      assert.ok(
        sx >= 0 &&
          sy >= 0 &&
          sw > 0 &&
          sh > 0 &&
          sx + sw <= img.naturalWidth + 1e-6 &&
          sy + sh <= img.naturalHeight + 1e-6,
      )
      assert.ok(Math.abs(sw / sh - w / h) < 1e-6)
      photos.push({ rect: { x, y, w, h }, crop: { x: sx, y: sy, w: sw, h: sh } })
    },
  }
  drawBrand(ctx as unknown as CanvasRenderingContext2D, value, images)
  assert.equal(stack, 0)
  const factor = Math.min(W, H) / 1000
  const boxes = [...photos, ...labels].map((s) => s.rect)
  for (const [i, r] of boxes.entries()) {
    assert.ok(
      r.w > 0 &&
        r.h > 0 &&
        r.x >= -1e-6 &&
        r.y >= -1e-6 &&
        r.x + r.w <= W / factor + 1e-6 &&
        r.y + r.h <= H / factor + 1e-6,
    )
    for (const b of boxes.slice(i + 1))
      assert.ok(
        r.x + r.w <= b.x + 1e-6 ||
          r.y + r.h <= b.y + 1e-6 ||
          b.x + b.w <= r.x + 1e-6 ||
          b.y + b.h <= r.y + 1e-6,
      )
  }
  return { photos, labels, fills }
}

test('All applications preserve gallery order and render fitted bilingual copy in independent frames', () => {
  const long = {
    title: '月下看潮'.repeat(12),
    subtitle: 'A morning on the shore with a little light. '.repeat(2).slice(0, 80),
    author: '旅人'.repeat(16),
  }
  for (const scene of scenes)
    for (const composition of compositions)
      for (const space of spaces)
        for (const align of ['left', 'center'] as const)
          for (const ids of [art.ids, art.ids.slice(0, 1)])
            for (const copy of [art.copy, long, { title: '', subtitle: '', author: '' }]) {
              const value = {
                ...art,
                copy,
                scene,
                ids,
                kit: { ...art.kit, composition, space, align },
              }
              const { photos, labels, fills } = render(value)
              assert.equal(photos.length, Math.min(primaryCount(scene, composition), ids.length))
              assert.equal(
                labels
                  .map((l) => l.text)
                  .join('')
                  .replace(/\s/g, ''),
                Object.values(copy).join('').replace(/\s/g, ''),
              )
              for (const label of labels)
                assert.ok(contrast(label.color, value.kit.colors[0]) >= 4.5)
              if (copy.title)
                for (const color of value.kit.colors.slice(2)) assert.ok(fills.includes(color))
            }
})

test('Preview and export use identical crops and typography. Zoom and positioning only affect the hero.', () => {
  const portfolio = {
    ...art,
    scene: 'portfolio' as const,
    kit: { ...art.kit, composition: 'gallery' as const },
  }
  const first = render(portfolio)
  assert.deepEqual(first, render(portfolio, 0.25))
  const shifted = render({ ...portfolio, focus: { x: 0, y: 100, zoom: 2 } })
  assert.equal(shifted.photos[0].crop.x, 0)
  assert.equal(shifted.photos[0].crop.w, first.photos[0].crop.w / 2)
  assert.equal(shifted.photos[0].crop.y + shifted.photos[0].crop.h, 534)
  assert.deepEqual(shifted.photos.slice(1), first.photos.slice(1))
  assert.deepEqual(shifted.labels, first.labels)
})
test('Invalid images are never silently replaced with an unrelated gallery work', () => {
  assert.throws(() => render({ ...art, ids: [] }))
  assert.throws(() => render({ ...art, ids: ['missing'] }))
})
