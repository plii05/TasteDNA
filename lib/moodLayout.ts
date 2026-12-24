import { size, type Layer, type Layout, type Paper, type Rect } from './moodTypes'

// Layout coordinates are the same native paper units used by the export canvas.
// Split at rounded boundaries so adjacent cells share a consistent gutter.
const gap = 14
function columns(box: Rect, left: number, gutter = gap): [Rect, Rect] {
  const w = Math.round(left)
  return [
    { ...box, w },
    { ...box, x: box.x + w + gutter, w: box.w - w - gutter },
  ]
}
function rows(box: Rect, top: number, gutter = gap): [Rect, Rect] {
  const h = Math.round(top)
  return [
    { ...box, h },
    { ...box, y: box.y + h + gutter, h: box.h - h - gutter },
  ]
}

// Distribute short rows across the full width instead of leaving a vacant cell.
function sheet(
  box: Rect,
  n: number,
  gutter = gap,
  rowCount = Math.min(n, Math.max(1, Math.round(Math.sqrt((n * box.h) / box.w)))),
): Rect[] {
  const result: Rect[] = []
  for (let r = 0; r < rowCount; r++) {
    const count = Math.floor(n / rowCount) + Number(r < n % rowCount)
    const dx = (box.w + gutter) / count,
      dy = (box.h + gutter) / rowCount
    const y = Math.round(r * dy)
    for (let c = 0; c < count; c++) {
      const x = Math.round(c * dx)
      result.push({
        x: box.x + x,
        y: box.y + y,
        w: Math.round((c + 1) * dx) - x - gutter,
        h: Math.round((r + 1) * dy) - y - gutter,
      })
    }
  }
  return result
}

function feature(area: Rect, n: number, portrait: boolean): Rect[] {
  if (n <= 1) return n ? [area] : []
  // A full-height lead on the left, with a smaller contact sheet to its right.
  if (!portrait) {
    const [hero, rest] = columns(area, area.w * (n > 6 ? 0.4 : 0.54))
    return [hero, ...sheet(rest, n - 1)]
  }
  const [top, below] = rows(area, area.h * (n > 7 ? 0.5 : n > 3 ? 0.655 : 0.56))
  if (n <= 3) return [top, ...sheet(below, n - 1)]
  const side = n === 4 ? 1 : 2
  const [hero, rail] = columns(top, top.w * 0.635)
  return [hero, ...sheet(rail, side), ...sheet(below, n - side - 1)]
}

function collage(box: Rect, n: number): Rect[] {
  function place(x: number, y: number, w: number, h: number): Rect {
    return {
      x: box.x + Math.round(box.w * x),
      y: box.y + Math.round(box.h * y),
      w: Math.round(box.w * w),
      h: Math.round(box.h * h),
    }
  }
  if (n === 1) return [place(0.04, 0.025, 0.92, 0.94)]
  // Asymmetric pinboard. Only photos overlap; captions keep their own space.
  if (n === 5 && box.h > box.w)
    return [
      place(0.025, 0.04, 0.59, 0.58),
      place(0.589, 0.005, 0.39, 0.36),
      place(0.616, 0.34, 0.355, 0.35),
      place(0.07, 0.58, 0.405, 0.385),
      place(0.444, 0.664, 0.46, 0.33),
    ]
  if (n === 5)
    return [
      place(0.015, 0.035, 0.435, 0.87),
      place(0.426, 0.115, 0.262, 0.445),
      place(0.677, 0.01, 0.306, 0.48),
      place(0.375, 0.535, 0.264, 0.445),
      place(0.656, 0.473, 0.295, 0.425),
    ]
  return sheet(box, n, 0).map((cell, i) => {
    const shiftX = Math.round(cell.w * 0.043),
      shiftY = Math.round(cell.h * 0.048)
    const x = cell.x + (i % 2 ? -shiftX : shiftX)
    const y = cell.y + [1, -1, 2, -1][i % 4] * shiftY
    const w = cell.w - (i % 3 === 1 ? 0 : shiftX)
    const h = cell.h - (i % 3 ? shiftY : 0)
    return {
      x: Math.min(Math.max(x, box.x), box.x + box.w - w),
      y: Math.min(Math.max(y, box.y), box.y + box.h - h),
      w,
      h,
    }
  })
}

type Caption = { notes: Rect[]; strip?: Rect; remaining: Rect }

// A wide masthead leaves room for two lines of copy even on portrait paper.
// Extra annotations move to a balanced set of rows below the heading.
function masthead(area: Rect, count: number, palette: boolean, hasPhotos: boolean): Caption {
  if (!count) {
    if (!palette) return { notes: [], remaining: area }
    const [remaining, strip] = rows(area, area.h - 68, 20)
    if (!hasPhotos) strip.y = area.y + Math.round((area.h - strip.h) / 2)
    return { notes: [], strip, remaining }
  }
  const extra = count > 2 ? count - 1 : 0
  const lines = Math.ceil(extra / (area.w > 950 ? 3 : 2))
  const headH = count === 2 ? 160 : 92
  const bodyH = lines * 66
  const [header, remaining] = rows(area, headH + bodyH, 22)
  if (!hasPhotos) header.y += Math.round((area.h - header.h) / 2)
  const head = { ...header, h: headH }
  const [copy, swatch] = palette ? columns(head, Math.round(head.w * 0.59), 30) : [head, undefined]
  const strip = swatch ? { ...swatch, y: head.y + Math.round((head.h - 56) / 2), h: 56 } : undefined
  const notes = [{ ...copy, h: 86 }]
  if (count === 2) notes.push({ ...copy, y: copy.y + 86, h: 74 })
  if (extra) notes.push(...sheet({ ...header, y: header.y + headH, h: bodyH }, extra, 10, lines))
  return { notes, strip, remaining }
}

function magazine(area: Rect, n: number, t: number, palette: boolean) {
  const [hero, rail] = columns(area, area.w * (n === 1 ? 0.565 : n > 7 ? 0.49 : 0.53), 26)
  const height = 12 + (t > 0 ? 90 : 0) + (t > 1 ? 82 : 0) + (palette ? 64 : 0)
  let y = rail.y + (n === 1 ? Math.round((area.h - height) / 2) : 12)
  const notes: Rect[] = []
  if (t) {
    notes.push({ ...rail, y, h: 90 })
    y += 90
  }
  if (t > 1) {
    notes.push({ ...rail, y, h: 82 })
    y += 82
  }
  const strip = palette ? { ...rail, y: y + 14, h: 50 } : undefined
  const photos = [hero, ...sheet(rows(rail, height, 24)[1], n - 1, gap, n === 5 ? 2 : undefined)]
  return { photos, notes, strip }
}

export function arrange(layers: Layer[], paper: Paper, layout: Layout): Layer[] {
  const { w, h } = size(paper)
  const margin = Math.round(Math.min(w, h) * 0.042)
  const area = { x: margin, y: margin, w: w - 2 * margin, h: h - 2 * margin }
  const n = layers.filter((layer) => layer.kind === 'image').length
  const t = layers.filter((layer) => layer.kind === 'text').length
  const palette = layers.some((layer) => layer.kind === 'palette')
  let plan: { photos: Rect[]; notes: Rect[]; strip?: Rect }
  if (layout === 'editorial' && paper !== 'portrait' && n && t && t <= 2) {
    plan = magazine(area, n, t, palette)
  } else {
    const header = masthead(area, t, palette, n > 0)
    const box = header.remaining
    const photos =
      layout === 'collage'
        ? collage(box, n)
        : layout === 'editorial'
          ? feature(box, n, paper === 'portrait')
          : sheet(box, n)
    plan = { ...header, photos }
  }
  // Keep draw order, locks, crop and all object IDs, even after re-layering.
  let picture = 0,
    note = 0
  return layers.map((layer) => {
    const rect =
      layer.kind === 'text'
        ? plan.notes[note++]
        : layer.kind === 'palette'
          ? plan.strip
          : plan.photos[picture++]
    return { ...layer, ...rect }
  })
}
