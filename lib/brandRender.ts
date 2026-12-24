import { readable } from './brandEngine'
import {
  bodyFont,
  dimensions,
  margin,
  titleFont,
  type BrandArt,
  type Kit,
  type Scene,
} from './brandTypes'
import { coverCrop } from './coverArt'

type Box = { x: number; y: number; w: number; h: number }
type Context = CanvasRenderingContext2D
type Plan = { photos: Box[]; caption?: Box; column?: boolean }
const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h })

export function primaryCount(scene: Scene, composition: Kit['composition']): number {
  if (scene === 'portfolio') return { split: 2, frame: 3, gallery: 4 }[composition]
  if (composition === 'gallery') return scene === 'wallpaper' ? 2 : 3
  return 1
}

// The shorter edge is always 1000 design units. Only the final draw step
// knows the output resolution. Primary image is first in every layout.
function plan(art: BrandArt, w: number, h: number, n: number): Plan {
  const { kit, scene, copy } = art
  const p = margin(kit) * 10,
    gap = 10 + p * 0.09
  const wall = scene === 'wallpaper',
    wide = w > h
  const captioned = !!(copy.title.trim() || copy.subtitle.trim() || copy.author.trim())
  const multi = (b: Box, count: number): Box[] => {
    if (count === 1) return [b]
    const a = (b.w - gap) * (count === 2 ? 0.57 : 0.61)
    const row = (b.h - (count - 2) * gap) / (count - 1)
    return [
      box(b.x, b.y, a, b.h),
      ...Array.from({ length: count - 1 }, (_, i) =>
        box(b.x + a + gap, b.y + (row + gap) * i, b.w - a - gap, row),
      ),
    ]
  }
  if (kit.composition === 'split') {
    if (!captioned) return { photos: multi(box(0, 0, w, h), n) }
    if (wide) {
      const side = scene === 'portfolio' ? w * 0.46 : w * 0.42
      const photos = [box(side, 0, w - side, h)]
      if (n === 2) photos.push(box(p, 656, side - 2 * p, 344 - p))
      return { photos, caption: box(p, p, side - 2 * p, (n === 2 ? 656 : h) - 2 * p), column: true }
    }
    // Reserve the top of a lock screen for the operating system clock.
    const block = (wall ? 385 : 285) + 1.5 * p
    return wall
      ? {
          photos: [box(0, 0, w, h - block)],
          caption: box(p, h - block + p * 0.55, w - 2 * p, block - p * 0.55 - 145),
        }
      : {
          photos: [box(0, block, w, h - block)],
          caption: box(p, p * 0.78, w - 2 * p, block - 1.5 * p),
        }
  }
  if (kit.composition === 'frame') {
    const band = captioned ? (wall ? 310 : wide ? 216 : 246) : 0
    const top = wall ? 305 : p
    const end = h - (wall ? 160 : p) - band
    return {
      photos: multi(box(p, top, w - 2 * p, end - top), n),
      caption: captioned ? box(p, end + band * 0.15, w - 2 * p, band * 0.85) : undefined,
    }
  }
  // An offset hanging: a large print paired with a row of smaller prints.
  if (wide) {
    const panel = w * (scene === 'portfolio' ? 0.445 : 0.415)
    const photos = [box(panel, p, w - p - panel, h - 2 * p)]
    const column = panel - p - gap
    if (n === 1 && !captioned) return { photos: [box(0, p, w, h - 2 * p)] }
    const size = captioned ? (n === 1 ? 0 : n === 4 ? 245 : n === 3 ? 328 : 368) : h - 2 * p
    if (n > 1) {
      if (!captioned) photos.push(...multi(box(p, p, column, size), n - 1))
      else {
        const small = (column - (n - 2) * gap) / (n - 1)
        for (let i = 0; i < n - 1; i++) photos.push(box(p + (small + gap) * i, p, small, size))
      }
    }
    const y = p + size + (size ? gap * 2 : 0)
    return {
      photos,
      caption: captioned ? box(p, y, column - gap, h - p - y) : undefined,
      column: true,
    }
  }
  const band = captioned ? (wall ? 360 : 260) : gap
  const hero = n > 1 ? (wall ? h * 0.54 : h * 0.49) : h - band - (wall ? 170 : p)
  const photos = [box(0, 0, w, hero)]
  if (n > 1) {
    const smallW = (w - 2 * p - (n - 2) * gap) / (n - 1)
    for (let i = 0; i < n - 1; i++)
      photos.push(box(p + i * (smallW + gap), hero + band, smallW, h - hero - band - p))
  }
  return {
    photos,
    caption: captioned ? box(p, hero + band * 0.1, w - 2 * p, band * 0.8) : undefined,
  }
}

const glyphs =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null

// Wrap Latin words and CJK text without truncating the artwork. Optimize
// line breaks in design units so switching between preview and export
// doesn't reflow the words. Keep emoji clusters together.
function lettering(
  ctx: Context,
  text: string,
  family: string,
  weight: number,
  width: number,
  height: number,
  preferred: number,
) {
  const raw = text.trim().replace(/\s+/gu, ' ')
  if (!raw) return { lines: [] as string[], size: 0, h: 0, family, weight }
  const chars = glyphs ? Array.from(glyphs.segment(raw), (r) => r.segment) : Array.from(raw)
  ctx.save()
  try {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.font = weight + ' 100px ' + family
    const tokens: string[] = []
    for (const c of chars) {
      const i = tokens.length - 1
      if (
        i >= 0 &&
        (/^[.,!?:;、，。！？」）]/u.test(c) ||
          (/^[\p{Script=Latin}\p{N}’'_-]/u.test(c) &&
            /[\p{Script=Latin}\p{N}’'_-]$/u.test(tokens[i])))
      )
        tokens[i] += c
      else tokens.push(c)
    }
    const length = (s: string) => ctx.measureText(s).width / 100
    const advance = tokens.map(length)
    const total = advance.reduce((sum, w) => sum + w, 0)
    let best: string[] = [raw],
      size = Math.min(preferred, width / Math.max(0.01, total), height / 1.24)
    // For a short name prefer one prominent line to an avoidable break.
    if (size < preferred * 0.76) {
      for (let k = 2; k <= Math.min(6, tokens.length); k++) {
        const lines: string[] = []
        let row = '',
          used = 0,
          left = total
        for (let i = 0; i < tokens.length; i++) {
          const t = tokens[i],
            d = advance[i]
          if (row && lines.length < k - 1 && used + d * 0.5 > left / (k - lines.length)) {
            lines.push(row.trimEnd())
            row = ''
            left -= used
            used = 0
          }
          if (!row && !t.trim()) {
            left -= d
            continue
          }
          row += t
          used += d
        }
        if (row) lines.push(row.trimEnd())
        const candidate = Math.min(
          preferred,
          width / Math.max(0.01, ...lines.map(length)),
          height / (1.24 * lines.length),
        )
        if (candidate > size * 1.05) {
          best = lines
          size = candidate
        }
      }
    }
    return { lines: best, size, h: 1.24 * size * best.length, family, weight }
  } finally {
    ctx.restore()
  }
}

function paintText(
  ctx: Context,
  block: ReturnType<typeof lettering>,
  r: Box,
  mid: number,
  ink: string,
  align: Kit['align'],
) {
  if (!block.size) return
  ctx.font = block.weight + ' ' + block.size + 'px ' + block.family
  ctx.textAlign = align
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = ink
  const x = align === 'left' ? r.x : r.x + r.w / 2
  const metrics = ctx.measureText(block.lines.join(''))
  const offset = (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2
  const rise = Number.isFinite(offset) ? offset : block.size * 0.34
  block.lines.forEach((line, i) => {
    const baseline = mid + rise + (i - (block.lines.length - 1) / 2) * block.size * 1.24
    ctx.fillText(line, x, baseline, r.w)
  })
}

// Three overlapping cut-paper leaves act as a compact color signature.
function signature(ctx: Context, k: Kit, x: number, y: number, d: number) {
  for (let i = 0; i < 3; i++) {
    const a = x + d * i * 0.51
    ctx.fillStyle = k.colors[i + 2]
    ctx.beginPath()
    ctx.moveTo(a, y + d)
    ctx.bezierCurveTo(a, y + d * 0.36, a + d * 0.36, y, a + d, y)
    ctx.bezierCurveTo(a + d, y + d * 0.64, a + d * 0.64, y + d, a, y + d)
    ctx.fill()
  }
}

function caption(ctx: Context, art: BrandArt, r: Box, column: boolean) {
  const { kit, copy, scene } = art
  const [paper, ink, primary] = kit.colors
  const centered = kit.align === 'center'
  const long = column && r.h > 620
  const hasAuthor = !!copy.author.trim()
  const byline = hasAuthor && (column || centered)
  const d = column ? Math.min(77, r.h * 0.105) : Math.min(70, r.h * 0.265)
  const stampWidth = 2.02 * d
  const reserve = column ? 0 : hasAuthor && !centered ? r.w * 0.27 : stampWidth + 34
  const textBox = box(r.x + (centered ? reserve : 0), r.y, r.w - reserve * (centered ? 2 : 1), r.h)
  const available = r.h - (column ? 2 * d + 22 : 0)
  const subSpace = copy.subtitle.trim() ? (copy.title.trim() ? 0.26 : 0.58) * available : 0
  const creditSpace = byline
    ? (copy.title.trim() || copy.subtitle.trim() ? 0.18 : 0.6) * available
    : 0
  const gap = subSpace && copy.title.trim() ? Math.min(28, available * 0.07) : 0
  const headSpace = available - subSpace - creditSpace - gap
  const title = lettering(
    ctx,
    copy.title,
    titleFont(kit),
    kit.face === 'sans' ? 700 : 600,
    textBox.w,
    headSpace,
    column ? 154 : scene === 'poster' ? 152 : 136,
  )
  const subtitle = lettering(
    ctx,
    copy.subtitle,
    bodyFont(kit),
    500,
    textBox.w,
    subSpace,
    column ? 41 : 37,
  )
  const blockH = title.h + gap + subtitle.h
  const y = r.y + (r.h - blockH - creditSpace) / 2
  const textInk = readable(ink, paper)
  paintText(ctx, title, textBox, y + title.h / 2, textInk, kit.align)
  paintText(
    ctx,
    subtitle,
    textBox,
    y + title.h + gap + subtitle.h / 2,
    readable(primary, paper),
    kit.align,
  )
  const sx = column ? r.x + (centered ? (r.w - stampWidth) / 2 : 0) : r.x + r.w - stampWidth
  const sy = column ? r.y : r.y + r.h * (hasAuthor && !centered ? 0.26 : 0.5) - d / 2
  signature(ctx, kit, sx, sy, d)
  if (hasAuthor) {
    const authorBox = byline ? textBox : box(r.x + r.w - reserve * 0.89, r.y, reserve * 0.89, r.h)
    const author = lettering(
      ctx,
      copy.author,
      bodyFont(kit),
      500,
      authorBox.w,
      byline ? creditSpace : r.h * 0.36,
      32,
    )
    const pos = byline ? r.y + r.h - creditSpace / 2 : r.y + r.h * 0.76
    paintText(ctx, author, authorBox, pos, textInk, byline ? kit.align : 'center')
  }
  if (column && (long || !byline)) {
    const ruleY = r.y + r.h - (byline ? creditSpace : 0) - d * 0.54
    ctx.fillStyle = primary
    ctx.fillRect(r.x, ruleY, r.w, 2)
    ctx.fillStyle = kit.colors[4]
    ctx.fillRect(r.x + (centered ? 0.43 : 0) * r.w, ruleY - 2, r.w * 0.14, 6)
  }
}

export function drawBrand(
  ctx: Context,
  art: BrandArt,
  images: Map<string, HTMLImageElement>,
): void {
  const [width, height] = dimensions[art.scene]
  const scale = Math.min(width, height) / 1000
  const w = width / scale,
    h = height / scale
  const ids = art.ids.slice(0, primaryCount(art.scene, art.kit.composition))
  if (!ids.length) throw new Error('Choose at least one image')
  const geometry = plan(art, w, h, ids.length)
  ctx.save()
  try {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    const factor = Math.min(ctx.canvas.width / w, ctx.canvas.height / h)
    const dx = (ctx.canvas.width - w * factor) / 2,
      dy = (ctx.canvas.height - h * factor) / 2
    ctx.fillStyle = art.kit.colors[0]
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    ctx.setTransform(factor, 0, 0, factor, dx, dy)
    if (geometry.caption) caption(ctx, art, geometry.caption, !!geometry.column)
    geometry.photos.forEach((target, i) => {
      const image = images.get(ids[i])
      if (!image) throw new Error('Image unavailable')
      const { x, y, zoom } = art.focus
      const crop = coverCrop(
        image.naturalWidth,
        image.naturalHeight,
        target,
        i ? undefined : { x: x / 100, y: y / 100, zoom },
      )
      ctx.drawImage(image, crop.x, crop.y, crop.w, crop.h, target.x, target.y, target.w, target.h)
    })
  } finally {
    ctx.restore()
  }
}
