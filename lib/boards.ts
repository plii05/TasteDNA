import type { Art } from './engine'

export const templates = {
  editorial: ['杂志拼贴', 'Editorial'],
  grid: ['极简网格', 'Minimal grid'],
  film: ['胶片印样', 'Film strip'],
  waterfall: ['瀑布流', 'Masonry'],
  story: ['色彩故事', 'Color story'],
  free: ['自由画布', 'Free canvas'],
} as const
export type Template = keyof typeof templates
export type Frame = { index: number; x: number; y: number; w: number; h: number }
type Box = [number, number, number, number]

export function cleanBoardText(input: string) {
  return input.replace(/[\0\ud800-\udfff]/gu, '')
}

export function parseBoardTags(input: string) {
  const tags: string[] = []
  const seen = new Set<string>()
  for (const raw of cleanBoardText(input).split(/[,，、;；\n]+/)) {
    const value = raw.trim().replace(/^#+/, '').trim()
    const key = value.toLowerCase()
    if (key && !seen.has(key)) {
      seen.add(key)
      tags.push(value)
    }
  }
  const error = tags.length > 8 ? 'count' : tags.some((tag) => tag.length > 16) ? 'length' : null
  return { tags, error }
}

// In a two-column masonry layout the heights track the source aspect ratios.
// Normalize within each column to keep the last row flush with the palette.
function masonry(items: Art[]): Box[] {
  if (items.length < 2) return [[0, 0, 1, 1]]
  const cells: Box[] = []
  const weights = items.map((a) => Math.max(0.55, Math.min(1.8, a.h / a.w)))
  for (const col of [0, 1]) {
    const total = weights.reduce((s, w, i) => (i % 2 === col ? s + w : s), 0)
    let y = 0
    weights.forEach((w, i) => {
      if (i % 2 !== col) return
      cells[i] = [0.5 * col, y, 0.5, w / total]
      y += w / total
    })
  }
  return cells
}

function grid(n: number): Box[] {
  const top = n <= 2 ? n : Math.ceil(n / 2)
  const bottom = n - top
  return Array.from({ length: n }, (_, i): Box =>
    i < top ? [i / top, 0, 1 / top, bottom ? 0.5 : 1] : [(i - top) / bottom, 0.5, 1 / bottom, 0.5],
  )
}

function editorial(n: number): Box[] {
  if (n === 1) return [[0, 0, 1, 1]]
  if (n === 2)
    return [
      [0, 0, 0.6, 1],
      [0.6, 0, 0.4, 1],
    ]
  if (n === 4)
    return [
      [0, 0, 0.61, 0.59],
      [0.61, 0, 0.39, 0.59],
      [0, 0.59, 0.39, 0.41],
      [0.39, 0.59, 0.61, 0.41],
    ]
  const h = n === 3 ? 1 : 0.62
  const boxes: Box[] = [
    [0, 0, 0.6, h],
    [0.6, 0, 0.4, h / 2],
    [0.6, h / 2, 0.4, h / 2],
  ]
  for (let i = 0; i < n - 3; i++) boxes.push([i / (n - 3), h, 1 / (n - 3), 1 - h])
  return boxes
}

/** Coordinates relative to the poster's 1296 × 1236 photo area. */
export function frames(items: Art[], template: Template): Frame[] {
  const n = items.length
  if (n < 1 || n > 6) throw new Error('Expected one to six images on a page')
  const boxes: Box[] =
    template === 'waterfall'
      ? masonry(items)
      : template === 'editorial'
        ? editorial(n)
        : template === 'grid' && n === 1
          ? [[0.08, 0, 0.84, 1]]
          : grid(n)
  return boxes.map(([x, y, w, h], index) => {
    if (template === 'free') {
      const aspect = (Math.min(1.6, Math.max(0.65, items[index].w / items[index].h)) * 1236) / 1296
      const width = Math.min(w * 0.93, h * 0.93 * aspect)
      const height = width / aspect
      return {
        index,
        x: x + (w - width) / 2,
        y: y + (h - height) * (index % 2 ? 0.74 : 0.26),
        w: width,
        h: height,
      }
    }
    return { index, x, y, w, h }
  })
}

const fit = (value: number, max: number) => Math.min(Math.max(value, 0), max)
export function resizeFrame(box: Frame, width: number): Frame {
  const ratio = box.h / box.w
  const [min, max] = widthRange(box)
  const w = Math.max(min, Math.min(width, max)),
    h = Math.min(1, Math.max(0.16, w * ratio))
  return { ...box, w, h, x: fit(box.x + (box.w - w) / 2, 1 - w), y: fit(box.y + (box.h - h) / 2, 1 - h) }
}
export function moveFrame(box: Frame, dx: number, dy: number): Frame {
  return { ...box, x: fit(box.x + dx, 1 - box.w), y: fit(box.y + dy, 1 - box.h) }
}

// Persist positions by page slot, not image ID. Reordering then changes the
// artwork without changing the composition. Integer basis points survive JSON.
export function pageFrames(items: Art[], page: number, layout?: number[][]): Frame[] {
  const boxes = frames(items, 'free')
  const depth = boxes.map((b) => b.index)
  for (const [slot, x, y, w, h, z] of layout ?? []) {
    const index = slot - 6 * page
    if (index < 0 || index >= items.length) continue
    boxes[index] = { index, x: x / 10000, y: y / 10000, w: w / 10000, h: h / 10000 }
    depth[index] = z
  }
  return boxes.sort((a, b) => depth[a.index] - depth[b.index] || a.index - b.index)
}

export function saveFrames(page: number, boxes: Frame[], layout?: number[][]): number[][] | undefined {
  const rows = (layout ?? []).filter(([slot]) => Math.floor(slot / 6) !== page)
  const size = (d: number) => Math.min(10000, Math.max(1600, Math.round(d * 10000)))
  boxes.forEach(({ index, x, y, w, h }, depth) => {
    const width = size(w),
      height = size(h)
    rows.push([
      page * 6 + index,
      fit(Math.round(x * 10000), 10000 - width),
      fit(Math.round(y * 10000), 10000 - height),
      width,
      height,
      depth,
    ])
  })
  return rows.length ? rows.sort(([a], [b]) => a - b) : undefined
}

export function widthRange(box: Frame): [number, number] {
  const ratio = box.h / box.w
  return [Math.max(0.16, 0.16 / ratio), Math.min(1, 1 / ratio)]
}
