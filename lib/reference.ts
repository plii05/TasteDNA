/** Image-to-image search runs on pixels only. The browser and index builder share this code. */
type Color = { hex: string; weight: number }
export type Visual = { raw: number[]; palette: Color[]; layout: number[] }
export type Mode = 'balanced' | 'color' | 'layout'
export type PhotoProblem = 'multiple' | 'format' | 'size' | 'dimensions' | 'decode' | 'empty'
export const side = 96
export const maxBytes = 15 * 1024 ** 2

/** Read dimensions before allocating a decoded bitmap. File extensions and MIME can be wrong. */
export function validatePhoto(bytes: ArrayBuffer): PhotoProblem | null {
  if (bytes.byteLength > maxBytes) return 'size'
  if (bytes.byteLength < 12) return 'format'
  const v = new DataView(bytes)
  const u16 = (i: number) => v.getUint16(i, true)
  const u32 = (i: number) => v.getUint32(i)
  let w = 0,
    h = 0
  if (u32(0) === 0x89504e47 && u32(4) === 0x0d0a1a0a) {
    if (v.byteLength < 24 || u32(12) !== 0x49484452) return 'decode'
    w = u32(16)
    h = u32(20)
  } else if (u32(0) === 0x52494646 && u32(8) === 0x57454250) {
    if (v.byteLength < 30) return 'decode'
    const kind = u32(12)
    if (kind === 0x56503820) {
      w = u16(26) & 16383
      h = u16(28) & 16383
    } else if (kind === 0x5650384c) {
      w = 1 + (u16(21) & 16383)
      h = 1 + ((v.getUint32(21, true) >>> 14) & 16383)
    } else if (kind === 0x56503858) {
      w = 1 + u16(24) + 65536 * v.getUint8(26)
      h = 1 + u16(27) + 65536 * v.getUint8(29)
    }
  } else if (v.getUint16(0) === 0xffd8) {
    let cursor = 2
    while (cursor + 8 < v.byteLength && v.getUint8(cursor++) === 0xff) {
      const marker = v.getUint8(cursor)
      if (marker === 0xff) continue
      if ([0xc0, 0xc1, 0xc2].includes(marker)) {
        h = v.getUint16(cursor + 4)
        w = v.getUint16(cursor + 6)
        break
      }
      const length = v.getUint16(cursor + 1)
      if (length < 2 || marker === 0xda) break
      cursor += 1 + length
    }
  } else return 'format'
  if (!w || !h) return 'decode'
  return w * h > 40e6 || Math.max(w, h) > 16384 ? 'dimensions' : null
}

const round = (n: number) => Math.round(n * 100000) / 100000
const rgbDist = (a: number[], b: number[]) =>
  (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

/** Deterministic weighted k-means over a compact 4-bit RGB histogram. */
function palette(histogram: Map<number, number[]>) {
  const bins = [...histogram.values()]
    .map(([r, g, b, n]) => [r / n, g / n, b / n, n])
    .sort((a, b) => b[3] - a[3])
  const centers = [bins[0].slice()]
  while (centers.length < 5) {
    let best = 0,
      next: number[] | null = null
    for (const bin of bins) {
      const distance = Math.min(...centers.map((c) => rgbDist(bin, c)))
      const quality = distance * Math.sqrt(bin[3])
      if (distance > 15 ** 2 && quality > best) {
        next = bin
        best = quality
      }
    }
    if (!next) break
    centers.push(next.slice())
  }
  for (let step = 0; step < 10; step++) {
    const groups = centers.map(() => [0, 0, 0, 0])
    for (const bin of bins) {
      let idx = 0,
        min = Infinity
      for (let i = 0; i < centers.length; i++) {
        const d = rgbDist(bin, centers[i])
        if (d < min) {
          idx = i
          min = d
        }
      }
      const group = groups[idx]
      for (let i = 0; i < 3; i++) group[i] += bin[i] * bin[3]
      group[3] += bin[3]
    }
    let changed = false
    groups.forEach(([r, g, b, n], i) => {
      if (!n) {
        centers[i][3] = 0
        return
      }
      const updated = [r / n, g / n, b / n, n]
      if (rgbDist(updated, centers[i]) > 0.01) changed = true
      centers[i] = updated
    })
    if (!changed) break
  }
  return centers
    .filter((c) => c[3])
    .sort((a, b) => b[3] - a[3])
    .map((c) => ({
      hex:
        '#' +
        c
          .slice(0, 3)
          .map((n) => Math.round(n).toString(16).padStart(2, '0'))
          .join(''),
      weight: round(c[3] / (side * side)),
    }))
}

export function measure(pixels: Uint8Array | Uint8ClampedArray): Visual {
  const size = side * side
  if (pixels.length !== size * 4) throw new RangeError('Expected a 96×96 RGBA buffer')
  const bins = new Map<number, number[]>()
  const gray = new Float32Array(size),
    layout: number[] = Array(16).fill(0)
  let sat = 0,
    warmth = 0,
    bright = 0,
    complexity = 0,
    asymmetry = 0,
    visible = false
  for (let i = 0; i < size; i++) {
    const p = i * 4
    const a = pixels[p + 3] / 255
    if (a) visible = true
    const channel = (k: number) => Math.round(pixels[p + k] * a + 255 * (1 - a))
    const r = channel(0),
      g = channel(1),
      b = channel(2)
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const bin = bins.get(key)
    if (bin) {
      bin[0] += r
      bin[1] += g
      bin[2] += b
      bin[3]++
    } else bins.set(key, [r, g, b, 1])
    const high = Math.max(r, g, b)
    sat += high ? (high - Math.min(r, g, b)) / high : 0
    warmth += (r - b) / 255
    gray[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255
    bright += gray[i]
    layout[Math.floor(i / ((side * side) / 4)) * 4 + Math.floor((i % side) / (side / 4))] += gray[i]
  }
  if (!visible) throw new RangeError('Image is fully transparent')
  for (let i = 0; i < size; i++) {
    const x = i % side
    const dx = gray[x === side - 1 ? i : i + 1] - gray[x === 0 ? i : i - 1]
    const dy = gray[i >= size - side ? i : i + side] - gray[i < side ? i : i - side]
    complexity += Math.hypot(dx / 2, dy / 2)
    asymmetry += Math.abs(gray[i] - gray[i + side - 1 - 2 * x])
  }
  return {
    raw: [sat / size, warmth / size, bright / size, complexity / size, 1 - asymmetry / size].map(round),
    palette: palette(bins),
    layout: layout.map((v) => round((16 * v - bright) / size)),
  }
}

export function traits(image: Visual, library: Visual[]) {
  return image.raw.map(
    (x, i) =>
      library.reduce((n, y) => n + (x > y.raw[i] ? 1 : x === y.raw[i] ? 0.5 : 0), 0) / library.length,
  )
}

function rgb(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
}
function paletteGap(a: Color[], b: Color[]) {
  const target = b.map((c) => rgb(c.hex))
  return a.reduce((d, c) => {
    const source = rgb(c.hex)
    return d + c.weight * Math.sqrt(Math.min(...target.map((t) => rgbDist(t, source))) / 3)
  }, 0)
}
const rms = (a: number[], b: number[]) =>
  Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0) / a.length)

export function visualRank(ref: Visual, index: Record<string, Visual>, mode: Mode) {
  const library = Object.values(index),
    v = traits(ref, library)
  const weight = { balanced: 0.55, color: 0.9, layout: 0.1 }[mode]
  return Object.entries(index)
    .map(([id, y]) => {
      const u = traits(y, library)
      const colors = paletteGap(ref.palette, y.palette) + paletteGap(y.palette, ref.palette)
      const tone = 0.6 * colors + 0.4 * rms(v.slice(0, 3), u.slice(0, 3))
      const structure = 0.65 * 1.6 * rms(ref.layout, y.layout) + 0.35 * rms(v.slice(3), u.slice(3))
      return { id, loss: weight * tone + (1 - weight) * structure }
    })
    .sort((a, b) => a.loss - b.loss)
    .map((item) => item.id)
}
