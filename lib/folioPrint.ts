import { titleFont, bodyFont, type Kit } from './brandTypes'
import { folioTheme } from './brandStore'
import { coverCrop, loadType } from './coverArt'
import type { Art } from './engine'
import type { Folio } from './folio'
import { frameOf } from './composition'
import { byId, path } from './gallery'
import { encodedPNG } from './shareCard'

// The public catalogue never receives private entries. Local images exist only
// in a caller-supplied, render-scoped map and never resolve via art/<id>.webp.
export type PrivatePlates = ReadonlyMap<string, Art>
export function folioArt(id: string, privateArt?: PrivatePlates) {
  if (Object.hasOwn(byId, id)) return byId[id]
  const item = privateArt?.get(id)
  if (!id.startsWith('local-') || !item || item.id !== id) throw new Error('Unknown portfolio work')
  return item
}
export function folioPath(art: Art) {
  if (Object.hasOwn(byId, art.id)) return path(byId[art.id])
  if (art.id.startsWith('local-sample-')) {
    const key = art.id.slice('local-sample-'.length)
    if (Object.hasOwn(byId, key) && art.url === path(byId[key])) return art.url
  } else if (art.id.startsWith('local-') && art.url.startsWith('data:image/jpeg;base64,'))
    return art.url
  throw new Error('Invalid local image')
}

export const folioPaper = {
  white: { paper: '#fffefa', ink: '#1b201e', muted: '#5e625d', line: '#d8d9d2' },
  sand: { paper: '#f0e4ce', ink: '#402d22', muted: '#735540', line: '#ccbaa1' },
  ink: { paper: '#191b1b', ink: '#fff7e9', muted: '#c2bfb6', line: '#474944' },
} as const

const defaultSerif = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'
const defaultSans = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC",sans-serif'
const width = 1200,
  margin = 64,
  area = width - 2 * margin
type Frame = { art: Art; crop: boolean; x: number; y: number; w: number; h: number }

export const coverRatios = { inset: 1.08, bleed: 1.76, type: 2.05 }
export function customEdition(folio: Folio) {
  return Boolean(
    folio.cover ||
    folio.coverStyle ||
    Object.keys(folio.frames ?? {}).length ||
    ['cover', 'spread', 'mosaic'].includes(folio.layout),
  )
}

type Tile = { id: string; x: number; y: number; w: number; h: number }
type Plate = { tiles: Tile[]; w: number; h: number }

// Use one set of photo rectangles for the cropper, reader and canvas. Wide
// photos split a run rather than jumping ahead of the remaining framed works.
export function folioPlates(folio: Folio, ids: string[]) {
  const plates: Plate[] = []
  const { layout } = folio
  const wide = (id: string) => folio.frames?.[id]?.span === 2
  const row = (keys: string[], ratios: number[], gap: number) => {
    const h = (area - (keys.length - 1) * gap) / ratios.reduce((a, b) => a + b, 0)
    let x = 0
    const tiles = keys.map((id, i) => {
      const tile = { id, x, y: 0, w: h * ratios[i], h }
      x += tile.w + gap
      return tile
    })
    plates.push({ tiles, w: area, h })
  }
  const panorama = (id: string) => row([id], [16 / 9], 0)
  const mosaic = (keys: string[], reverse: boolean) => {
    const gap = 12,
      h = area * 0.67,
      w = (area - gap) * 0.59,
      small = area - w - gap,
      short = (h - gap) / 2
    const x = reverse ? 0 : w + gap
    plates.push({
      w: area,
      h,
      tiles: keys.map((id, index) => {
        const big = reverse ? 2 : 0
        if (index === big) return { id, x: reverse ? small + gap : 0, y: 0, w, h }
        return { id, x, y: index === (reverse ? 0 : 1) ? 0 : short + gap, w: small, h: short }
      }),
    })
  }
  let cursor = 0
  while (cursor < ids.length) {
    if (wide(ids[cursor])) {
      panorama(ids[cursor++])
      continue
    }
    const run: string[] = []
    while (cursor < ids.length && !wide(ids[cursor])) run.push(ids[cursor++])
    if (layout === 'cover' && !plates.length) panorama(run.shift()!)
    while (run.length) {
      const reverse = plates.length % 2 === 1
      if (layout === 'mosaic' && run.length >= 3) {
        mosaic(run.splice(0, 3), reverse)
      } else if (layout === 'grid') {
        const keys = run.splice(0, run.length === 4 ? 2 : 3)
        row(
          keys,
          keys.map(() => 1),
          20,
        )
      } else if (run.length === 1) {
        if (layout === 'film') row([run.shift()!], [1.5], 0)
        else panorama(run.shift()!)
      } else if (layout === 'cover') {
        const count = run.length === 3 ? 3 : 2
        row(run.splice(0, count), Array(count).fill(count === 3 ? 0.78 : 1.28), 24)
      } else if (layout === 'spread') row(run.splice(0, 2), [0.8, 0.8], 5)
      else if (layout === 'film') row(run.splice(0, 2), [1.5, 1.5], 14)
      else if (layout === 'mosaic') row(run.splice(0, 2), reverse ? [0.78, 1.52] : [1.52, 0.78], 12)
      else row(run.splice(0, 2), reverse ? [0.92, 1.32] : [1.32, 0.92], 54)
    }
  }
  return plates
}

export function folioRatios(folio: Folio, id: string) {
  const cover = coverRatios[folio.coverStyle ?? 'inset']
  const ids = folio.sections.find((s) => s.ids.includes(id))?.ids ?? []
  const tile = folioPlates(folio, ids)
    .flatMap((p) => p.tiles)
    .find((tile) => tile.id === id)
  const solo = folio.sections.reduce((n, s) => n + s.ids.length, 0) <= 1
  return { cover, chapter: tile && !solo ? tile.w / tile.h : cover }
}

// Keep prose at word boundaries when possible, including English inside Chinese text.
function lines(text: string, ctx: CanvasRenderingContext2D, limit = area) {
  const result: string[] = []
  const characters =
    typeof Intl.Segmenter === 'function'
      ? Array.from(
          new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text),
          (s) => s.segment,
        )
      : Array.from(text)
  let current = ''
  for (const character of characters) {
    if (current && ctx.measureText(current + character).width > limit) {
      const split = current.lastIndexOf(' ')
      if (split > current.length / 2 && /[a-z]$/i.test(current) && /^[a-z]/i.test(character)) {
        result.push(current.slice(0, split))
        current = current.slice(split + 1)
      } else {
        result.push(current.trimEnd())
        current = ''
      }
    }
    current = (current + character).trimStart()
  }
  if (current) result.push(current)
  return result
}

function compose(
  ctx: CanvasRenderingContext2D,
  folio: Folio,
  zh: boolean,
  privateArt?: PrivatePlates,
  brand?: Kit,
) {
  const serif = brand ? titleFont(brand) : defaultSerif,
    sans = brand ? bodyFont(brand) : defaultSans
  const resolve = (id: string) => folioArt(id, privateArt)
  const { ink, muted, line, paper } = brand ? folioTheme(brand) : folioPaper[folio.paper]
  const frames: Frame[] = []
  // Measure first. Resizing the canvas resets all its drawing state.
  const draw: (() => void)[] = []
  const above: (() => void)[] = []
  function rect(x: number, top: number, w: number, h: number, color: string) {
    draw.push(() => {
      ctx.fillStyle = color
      ctx.fillRect(x, top, w, h)
    })
  }
  function label(
    copy: string,
    x: number,
    baseline: number,
    font: string,
    color: string = ink,
    limit = area,
  ) {
    draw.push(() => {
      ctx.font = font
      ctx.fillStyle = color
      ctx.fillText(copy, x, baseline, limit)
    })
  }
  let y = 60
  function paragraph(
    text: string,
    size: number,
    family: string,
    color: string,
    limit = area,
    centered = false,
  ) {
    const font = '500 ' + size + 'px ' + family
    ctx.font = font
    for (const row of lines(text, ctx, limit)) {
      const x = margin + (centered ? Math.max(0, (limit - ctx.measureText(row).width) / 2) : 0)
      label(row, x, y + size, font, color, limit)
      y += Math.round(size * (family === serif ? 1.16 : 1.52))
    }
  }

  label('TasteDNA', margin, y + 27, '700 36px ' + sans)
  label(zh ? '视觉作品集' : 'VISUAL PORTFOLIO', margin + 225, y + 26, '500 26px ' + sans, muted)
  const lead = resolve(folio.cover ?? folio.sections[0].ids[0])
  const palette = lead.palette
  palette.forEach((color, j) =>
    rect(width - margin - (palette.length - j) * 52, y + 2, 52, 24, color),
  )
  rect(margin, y + 56, area, 2, ink)
  y += 92
  if (customEdition(folio)) {
    const style = folio.coverStyle ?? 'inset'
    const inset = style === 'inset',
      bleed = style === 'bleed',
      centered = style === 'type'
    const solo = folio.sections.length === 1 && folio.sections[0].ids.length === 1
    const top = y
    const pictureWidth = inset ? Math.round(area * 0.52) : bleed ? width : area
    const pictureHeight = pictureWidth / coverRatios[style]
    const limit = inset ? area - pictureWidth - 42 : area
    const size = inset ? (folio.title.length > 15 ? 56 : 72) : folio.title.length > 20 ? 74 : 94
    if (bleed) {
      frames.push({ art: lead, crop: true, x: 0, y: top, w: width, h: pictureHeight })
      above.push(() => {
        ctx.fillStyle = 'rgba(10,13,15,0.58)'
        ctx.fillRect(0, top, width, pictureHeight)
      })
      // Keep the hero fixed when the byline or description is long; the
      // title sits on the photo and the rest of the text flows below it.
      const mark = draw.length
      ctx.font = '500 ' + size + 'px ' + serif
      const titleRows = lines(folio.title, ctx, area)
      const step = Math.round(size * 1.16)
      y = top + pictureHeight
      titleRows.forEach((row, i) =>
        label(row, margin, y - 62 - (titleRows.length - 1 - i) * step, ctx.font, '#fff'),
      )
      above.push(...draw.splice(mark))
      label(lead.credit, margin, y + 36, '500 26px ' + sans, muted)
      y += 42
    } else {
      paragraph(folio.title, size, serif, ink, limit, centered)
    }
    if (folio.name) {
      y += 18
      paragraph((zh ? '策展 · ' : 'Curated by ') + folio.name, 30, sans, ink, limit, centered)
    }
    if (folio.bio) {
      y += 12
      paragraph(folio.bio, 28, sans, muted, limit, centered)
    }
    if (solo) {
      y += 18
      paragraph(folio.sections[0].title, 32, serif, ink, limit, centered)
    }
    if (!bleed) {
      const x = inset ? width - margin - pictureWidth : margin
      const at = inset ? top : y + 38
      frames.push({ art: lead, crop: true, x, y: at, w: pictureWidth, h: pictureHeight })
      label(lead.credit, x, at + pictureHeight + 36, '500 26px ' + sans, muted, pictureWidth)
      y = Math.max(y, at + pictureHeight + 42)
    }
    if (solo) return { frames, draw, above, height: Math.max(width, y + margin), paper }
    for (const section of folio.sections) {
      y += 54
      rect(margin, y, area, 2, line)
      const poster = folio.layout === 'cover'
      const spread = folio.layout === 'spread'
      y += 22
      paragraph(section.title, poster ? 68 : 48, serif, ink, area, spread)
      if (poster) {
        y += 28
        const chips = resolve(section.ids[0]).palette
        chips.forEach((color, i) =>
          rect(margin + (area * i) / chips.length, y, area / chips.length + 0.25, 9, color),
        )
      }
      y += 32
      const film = folio.layout === 'film'
      for (const [index, plate] of folioPlates(folio, section.ids).entries()) {
        if (index) y += folio.layout === 'mosaic' ? 24 : 44
        if (film) rect(margin - 14, y - 14, area + 28, plate.h + 28, '#101212')
        const column = area / plate.tiles.length
        for (const [i, tile] of plate.tiles.entries()) {
          const art = resolve(tile.id)
          frames.push({
            art,
            crop: true,
            x: margin + tile.x,
            y: y + tile.y,
            w: tile.w,
            h: tile.h,
          })
          label(
            art.credit,
            margin + column * i,
            y + plate.h + (film ? 50 : 36),
            '500 25px ' + sans,
            muted,
            column - 12,
          )
        }
        y += plate.h + (film ? 58 : 44)
      }
    }
    return { frames, draw, above, height: Math.max(width, y + margin), paper }
  }

  paragraph(folio.title, folio.title.length > 20 ? 80 : 96, serif, ink)
  if (folio.name) {
    y += 24
    paragraph((zh ? '策展 · ' : 'Curated by ') + folio.name, 34, sans, ink)
  }
  if (folio.bio) {
    y += 14
    paragraph(folio.bio, 32, sans, muted)
  }
  const film = folio.layout === 'film'
  const grid = folio.layout === 'grid'
  for (const section of folio.sections) {
    y += 52
    rect(margin, y, area, 2, line)
    y += 22
    paragraph(section.title, section.title.length > 18 ? 44 : 54, serif, ink)
    y += 32
    const works = section.ids.map(resolve)
    // Stack short diptychs so that even the smallest portfolios print vertically.
    const stacked = folio.sections.length === 1 && works.length <= 2
    const columns = stacked ? 1 : grid && works.length >= 5 ? 3 : 2
    const gap = film ? 10 : 24
    const available = area - (film ? 32 : 0)
    for (let start = 0; start < works.length;) {
      // An unpaired work opens the story like a full-width plate.
      const single = columns === 2 && start === 0 && works.length % 2 === 1
      const row = works.slice(start, start + (single ? 1 : columns))
      const ratios = row.map((a) => (grid || film ? 1 : Math.max(0.72, Math.min(1.6, a.w / a.h))))
      const slots = grid && !single ? columns : row.length
      const units = grid ? slots : ratios.reduce((a, b) => a + b)
      const unit = (available - gap * (slots - 1)) / units
      const height = Math.round(film ? unit * 0.72 : Math.min(stacked ? 1120 : 860, unit))
      if (film) {
        rect(margin, y, area, height + 48, '#101212')
        y += 24
      }
      let x = margin + (film ? 16 : 0)
      row.forEach((art, i) => {
        const w = ratios[i] * unit
        const crop = grid && works.length > 1
        frames.push({ art, crop, x, y, w, h: height })
        const inset = crop ? 0 : Math.max(0, (w - (height * art.w) / art.h) / 2)
        label(
          art.credit,
          x + inset,
          y + height + (film ? 61 : 36),
          '500 26px ' + sans,
          muted,
          w - inset,
        )
        x += w + gap
      })
      start += row.length
      y += height + (film ? 64 : 40)
      if (start < works.length) y += 36
    }
  }
  return { frames, draw, above, height: y + margin, paper }
}

export async function folioPNG(
  folio: Folio,
  zh: boolean,
  signal?: AbortSignal,
  privateArt?: PrivatePlates,
  brand?: Kit,
) {
  await loadType()
  signal?.throwIfAborted()
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('No canvas')
  try {
    const { frames, draw, above, height, paper } = compose(ctx, folio, zh, privateArt, brand)
    // Keep the long side within 4096 and the whole bitmap under five megapixels.
    const scale = Math.min(1, 4096 / height)
    canvas.width = Math.ceil(width * scale)
    canvas.height = Math.min(4096, Math.ceil(height * scale))
    ctx.fillStyle = paper
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.scale(scale, scale)
    ctx.imageSmoothingQuality = 'high'
    draw.forEach((paint) => paint())
    // Only retain the decoded original for the current placement.
    for (const frame of frames) {
      signal?.throwIfAborted()
      const { art, x, y, w, h } = frame
      const img = new Image()
      img.src = folioPath(art)
      await img.decode()
      signal?.throwIfAborted()
      const sw = img.naturalWidth,
        sh = img.naturalHeight
      if (!sw || !sh) throw Error('No image')
      if (frame.crop) {
        const focus = frameOf(folio, art.id)
        const crop = coverCrop(sw, sh, frame, {
          x: focus.x / 100,
          y: focus.y / 100,
          zoom: focus.zoom / 100,
        })
        ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, x, y, w, h)
      } else {
        const fit = Math.min(w / sw, h / sh)
        const dw = sw * fit,
          dh = sh * fit
        ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
      }
    }
    above.forEach((paint) => paint())
    const png = await encodedPNG(canvas)
    if (!png) throw Error('No output')
    return png
  } finally {
    canvas.width = canvas.height = 0
  }
}
