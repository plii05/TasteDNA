import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { measure, traits, visualRank, maxBytes, side, validatePhoto } from '../lib/reference'
import index from '../lib/reference-index.json'
import gallery from '../lib/art.json'

const raster = (pixel: (x: number, y: number) => number[]) => {
  const data = new Uint8Array(side * side * 4)
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) data.set(pixel(x, y), (y * side + x) * 4)
  return measure(data)
}

test('photo validation reads actual JPEG, PNG and WebP headers, rejects invalid and oversize inputs', async () => {
  const source = sharp({ create: { width: 13, height: 19, channels: 4, background: '#335daa80' } })
  for (const input of [
    source.clone().jpeg(),
    source.clone().jpeg({ progressive: true }),
    source.clone().png(),
    source.clone().removeAlpha().webp(),
    source.clone().webp({ lossless: true }),
    source.clone().webp(),
  ]) {
    const file = await input.toBuffer()
    const bytes = Uint8Array.from(file).buffer
    assert.equal(validatePhoto(bytes), null)
    assert.ok(validatePhoto(bytes.slice(0, 17)))
  }
  assert.equal(validatePhoto(new TextEncoder().encode('<svg>Test</svg>').buffer), 'format')
  assert.equal(validatePhoto(new ArrayBuffer(maxBytes + 1)), 'size')
  const png = Uint8Array.from(await source.png().toBuffer()).buffer
  new DataView(png).setUint32(16, 100000)
  assert.equal(validatePhoto(png), 'dimensions')
})

test('palette is deterministic, uses alpha on white, accepts flat colors and rejects blank input', () => {
  const red = raster(() => [255, 0, 0, 255])
  assert.deepEqual(red.palette, [{ hex: '#ff0000', weight: 1 }])
  assert.deepEqual(red.raw, [1, 1, 0.299, 0, 1])
  const combined = raster((x) => (x < side / 4 ? [0, 0, 255, 0] : [255, 0, 0, 255]))
  assert.deepEqual(combined.palette, [
    { hex: '#ff0000', weight: 0.75 },
    { hex: '#ffffff', weight: 0.25 },
  ])
  assert.ok(combined.raw[4] < red.raw[4])
  assert.ok(combined.raw[3] > 0)
  assert.throws(() => raster(() => [255, 0, 0, 0]), /transparent/)
  assert.throws(() => measure(new Uint8Array(16)), /RGBA/)
})

test('photo ranking separates color and composition, handles repeated percentile values', () => {
  const ref = raster((x) => (x < side / 2 ? [255, 0, 0, 255] : [0, 0, 0, 255]))
  const tone = raster((x) => (x >= side / 2 ? [255, 0, 0, 255] : [0, 0, 0, 255]))
  const layout = raster((x) => (x < side / 2 ? [0, 130, 0, 255] : [0, 0, 0, 255]))
  assert.deepEqual(traits(ref, [tone]), [0.5, 0.5, 0.5, 0.5, 0.5])
  assert.equal(visualRank(ref, { layout, tone }, 'color')[0], 'tone')
  assert.equal(visualRank(ref, { layout, tone }, 'layout')[0], 'layout')
})

test('reference index covers the gallery and retrieves JPEG thumbnails after recompression', async () => {
  assert.deepEqual(
    Object.keys(index),
    gallery.map((a) => a.id),
  )
  for (const data of Object.values(index)) {
    assert.equal(data.raw.length, 5)
    assert.equal(data.layout.length, 16)
    assert.ok(data.palette.length > 0 && data.palette.length <= 5)
    assert.ok(Math.abs(data.palette.reduce((n, c) => n + c.weight, 0) - 1) < 0.0001)
  }
  for (const { id } of gallery) {
    const jpg = await sharp('public/art/' + id + '.webp')
      .resize(320)
      .jpeg({ quality: 78 })
      .toBuffer()
    const pixels = await sharp(jpg).resize(side, side, { fit: 'fill' }).ensureAlpha().raw().toBuffer()
    const q = measure(pixels)
    const ranked = visualRank(q, index, 'balanced')
    assert.equal(ranked[0], id, 'JPEG copy should retrieve ' + id)
    assert.equal(new Set(ranked).size, gallery.length)
  }
})
