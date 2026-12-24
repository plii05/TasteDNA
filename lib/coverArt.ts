import { mark } from './mark'
import { cleanBoardText } from './boards'

export const coverSizes = {
  portrait: [1800, 2400],
  square: [2160, 2160],
  landscape: [2560, 1440],
} as const
export type Format = keyof typeof coverSizes
export type Layout = 'album' | 'poster' | 'spread'
export type Position = 'top' | 'bottom'
export type Alignment = 'left' | 'center' | 'right'
export type Focus = { x: number; y: number; zoom: number }
export type Cover = {
  ids: string[]
  format: Format
  layout: Layout
  position: Position
  align: Alignment
  focus: Focus
  paper: string
  title: string
  subtitle: string
  brand: boolean
}
type Rect = { x: number; y: number; w: number; h: number }
export const neutral: Focus = { x: 0.5, y: 0.5, zoom: 1 }

export function editText(s: string) {
  return cleanBoardText(s).replace(/[\r\n\t]/g, ' ')
}

export function startCover(title: string, ids: string[]): Cover {
  const unique = [...new Set(ids)].slice(0, 3)
  if (!unique.length) throw new Error('The cover needs a photo')
  return {
    ids: unique,
    format: 'portrait',
    layout: 'album',
    position: 'bottom',
    align: 'left',
    focus: neutral,
    paper: '#f8f5ed',
    title: editText(title.slice(0, 64)),
    subtitle: '',
    brand: true,
  }
}

// The first image is always the hero. Choosing an existing photo swaps its slot.
export function placePhoto(c: Cover, slot: number, id: string): Cover {
  if (!id || slot < 0 || slot > 2 || slot > c.ids.length || !Number.isInteger(slot)) return c
  const ids = c.ids.slice()
  if (ids[slot] === id) return c
  const old = ids.indexOf(id)
  if (old >= 0) {
    if (slot === ids.length) return c
    ids[old] = ids[slot]
  }
  ids[slot] = id
  return { ...c, ids, focus: ids[0] === c.ids[0] ? c.focus : neutral }
}

export function coverPlan(c: Cover) {
  const [w, h] = coverSizes[c.format]
  const u = Math.min(w, h)
  const main = (x: number, y: number, width: number, height: number): Rect => ({
    x,
    y,
    w: width,
    h: height,
  })
  const photos: Rect[] = []
  const n = c.ids.length - 1
  const top = c.position === 'top',
    wide = w > h
  const gutter = 0.012 * u
  let panel: Rect
  let type: Rect
  if (c.layout === 'album') {
    const pad = 0.048 * u
    const block = wide ? 0.31 * h : 0.235 * h
    panel = main(0, top ? 0 : h - block, w, block)
    type = main(pad, panel.y + block * 0.1, w - 2 * pad, block * 0.8)
    const imageH = h - block - pad,
      start = top ? block : pad
    const width = w - pad * 2
    const heroW = n ? width * (wide ? 0.7 : 0.65) : width
    photos.push(main(pad, start, heroW, imageH))
    for (let i = 0; i < n; i++) {
      const each = (imageH - (n - 1) * gutter) / n
      photos.push(
        main(pad + heroW + gutter, start + (each + gutter) * i, width - heroW - gutter, each),
      )
    }
  } else if (c.layout === 'poster') {
    // Edge-to-edge photograph with a printed label. Insets sit across from the label.
    photos.push(main(0, 0, w, h))
    const pad = u * 0.048
    const block = wide ? h * 0.295 : h * 0.218
    const panelW = wide ? w * 0.63 : w - 2 * pad
    const x = c.align === 'left' ? pad : c.align === 'right' ? w - panelW - pad : (w - panelW) / 2
    panel = main(x, top ? pad : h - block - pad, panelW, block)
    type = main(x + 0.032 * u, panel.y + 0.03 * u, panelW - 0.064 * u, block - 0.06 * u)
    const thumb = u * 0.182
    const total = n * thumb + (n - 1) * gutter
    const x0 = c.align === 'left' ? w - total - pad : c.align === 'right' ? pad : (w - total) / 2
    for (let i = 0; i < n; i++) {
      photos.push(main(x0 + (thumb + gutter) * i, top ? h - thumb - pad : pad, thumb, thumb))
    }
  } else {
    const heroW = w * (wide ? 0.58 : 0.54),
      pad = u * 0.033
    photos.push(main(0, 0, heroW, h))
    panel = main(heroW, 0, w - heroW, h)
    const available = panel.w - 2 * pad
    const block = n ? (wide ? h * 0.45 : h * 0.39) : h - 2 * pad
    type = main(heroW + pad, top ? pad : h - block - pad, available, block)
    const rowH = h - block - 3 * pad
    for (let i = 0; i < n; i++) {
      const width = wide ? (available - (n - 1) * gutter) / n : available
      const height = wide ? rowH : (rowH - (n - 1) * gutter) / n
      photos.push(
        main(
          heroW + pad + (wide ? i * (width + gutter) : 0),
          (top ? block + pad * 2 : pad) + (wide ? 0 : i * (height + gutter)),
          width,
          height,
        ),
      )
    }
  }
  return { w, h, unit: u, panel, photos, type }
}

const clamp = (v: number, lo = 0, hi = 1) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo)

// x and y describe the fraction of spare image width/height on the leading side.
export function coverCrop(sw: number, sh: number, box: Rect, focus: Focus = neutral): Rect {
  if (![sw, sh, box.w, box.h].every((v) => Number.isFinite(v) && v > 0))
    throw new RangeError('Invalid image dimensions')
  const scale = Math.min(sw / box.w, sh / box.h) / clamp(focus.zoom, 1, 3)
  const w = Math.min(sw, box.w * scale),
    h = Math.min(sh, box.h * scale)
  return { x: (sw - w) * clamp(focus.x), y: (sh - h) * clamp(focus.y), w, h }
}

export function panCover(
  sw: number,
  sh: number,
  box: Rect,
  start: Focus,
  dx: number,
  dy: number,
): Focus {
  const crop = coverCrop(sw, sh, box, start)
  const shift = (v: number, d: number, size: number, spare: number) =>
    spare < 1e-6 ? v : clamp(v - (d * size) / spare)
  return {
    x: shift(start.x, dx / box.w, crop.w, sw - crop.w),
    y: shift(start.y, dy / box.h, crop.h, sh - crop.h),
    zoom: start.zoom,
  }
}

export function paperInk(hex: string) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new TypeError('Expected six hex digits')
  const [r, g, b] = [1, 3, 5].map((i) => {
    const x = parseInt(hex.slice(i, i + 2), 16) / 255
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  })
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return y > 0.179 ? '#000000' : '#ffffff'
}

const serif = '"Cormorant Garamond", "Songti SC", "Noto Serif CJK SC", serif'
const sans = '"DM Sans Variable", "PingFang SC", "Noto Sans CJK SC", sans-serif'
export async function loadType() {
  if (document.fonts)
    await Promise.allSettled([
      document.fonts.load('500 120px ' + serif),
      document.fonts.load('500 44px ' + sans),
      document.fonts.load('700 40px ' + sans),
    ])
}

// Try one line at the preferred size, then a balanced break before scaling down.
export function fitLines(
  text: string,
  maxWidth: number,
  maxSize: number,
  measure: (s: string) => number,
) {
  const full = text.trim()
  if (!full) return { lines: [] as string[], size: 0 }
  const chars = Array.from(full)
  const one = measure(full)
  if (one <= maxWidth || chars.length < 2) return { lines: [full], size: maxSize }
  const spaces = chars.flatMap((c, i) => (c === ' ' ? [i] : []))
  const mid = Math.floor(chars.length / 2)
  const cut =
    spaces
      .filter((i) => i > mid * 0.55 && i < mid * 1.45)
      .sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0] ?? mid
  const lines = [chars.slice(0, cut).join('').trim(), chars.slice(cut).join('').trim()]
  const scale = Math.min(1, maxWidth / Math.max(...lines.map(measure)))
  return { lines, size: maxSize * scale }
}

function drawType(ctx: CanvasRenderingContext2D, c: Cover, box: Rect, u: number, palette: string[]) {
  const ink = paperInk(c.paper)
  const x = c.align === 'center' ? box.x + box.w / 2 : c.align === 'right' ? box.x + box.w : box.x
  const h = box.h
  const markH = c.brand ? Math.min(h * 0.15, u * 0.036, box.w * 0.09) : 0
  const headerH = markH * 1.6
  if (c.brand) {
    ctx.save()
    ctx.translate(box.x + markH / 2, box.y + markH / 2)
    ctx.scale(markH / 48, markH / 48)
    ctx.rotate((mark.angle * Math.PI) / 180)
    ctx.translate(-24, -24)
    ctx.strokeStyle = ink
    ctx.lineWidth = mark.weight
    ctx.lineCap = 'round'
    ctx.stroke(new Path2D(mark.path))
    ctx.restore()
    ctx.textAlign = 'left'
    ctx.fillStyle = ink
    ctx.textBaseline = 'middle'
    ctx.letterSpacing = '0px'
    ctx.font = '700 ' + markH * 0.7 + 'px ' + sans
    ctx.fillText('TasteDNA', box.x + markH * 1.34, box.y + markH * 0.55, box.w * 0.49)
    const cw = markH * 0.7
    palette.slice(0, 5).forEach((color, i) => {
      ctx.fillStyle = color
      ctx.fillRect(box.x + box.w - cw * (5 - i), box.y + markH * 0.24, cw + 1, markH * 0.57)
    })
  }
  const title = c.title.trim(),
    subtitle = c.subtitle.trim()
  const space = h - headerH
  const mainH = space * (subtitle ? 0.7 : 1)
  const available = title ? mainH : 0
  const gap = title && subtitle ? space * 0.04 : 0
  const textBlock = (s: string, height: number, maxSize: number, family: string) => {
    const firstSize = Math.min(maxSize, height * 0.77)
    ctx.font = '500 ' + firstSize + 'px ' + family
    const block = fitLines(s, box.w, firstSize, (str) => ctx.measureText(str).width)
    const size = Math.min(block.size, height / (1.24 * block.lines.length || 1))
    return { lines: block.lines, size, used: block.lines.length * 1.24 * size, family }
  }
  ctx.letterSpacing = '0px'
  const head = textBlock(title, available, u * 0.136, serif)
  const sub = textBlock(subtitle, space - available - gap, u * 0.04, sans)
  ctx.fillStyle = ink
  ctx.textAlign = c.align
  ctx.textBaseline = 'middle'
  const surplus = Math.max(0, space - head.used - sub.used - gap)
  const anchor = c.layout === 'spread' ? (c.position === 'top' ? 0 : 1) : 0.5
  let y = box.y + headerH + surplus * anchor
  for (const block of [head, sub]) {
    if (!block.lines.length) continue
    ctx.font = '500 ' + block.size + 'px ' + block.family
    for (const line of block.lines) {
      ctx.fillText(line, x, y + block.size * 0.66, box.w)
      y += block.size * 1.24
    }
    y += gap
  }
}

export function paintCover(
  canvas: HTMLCanvasElement,
  c: Cover,
  images: HTMLImageElement[],
  palette: string[],
) {
  const ctx = canvas.getContext('2d')
  if (!ctx || images.length !== c.ids.length) throw new Error('Cover images unavailable')
  const { w, h, unit, photos, type, panel } = coverPlan(c)
  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h
  ctx.save()
  try {
    ctx.fillStyle = c.paper
    ctx.fillRect(0, 0, w, h)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    photos.forEach((box, i) => {
      const im = images[i]
      const crop = coverCrop(im.naturalWidth, im.naturalHeight, box, i === 0 ? c.focus : neutral)
      const { x, y, w, h } = box
      if (i && c.layout === 'poster') {
        const border = unit * 0.006
        ctx.fillStyle = c.paper
        ctx.fillRect(x - border, y - border, w + 2 * border, h + 2 * border)
      }
      ctx.drawImage(im, crop.x, crop.y, crop.w, crop.h, x, y, w, h)
    })
    ctx.fillStyle = c.paper
    if (c.layout === 'poster') ctx.fillRect(panel.x, panel.y, panel.w, panel.h)
    drawType(ctx, c, type, unit, palette)
  } finally {
    ctx.restore()
  }
}
