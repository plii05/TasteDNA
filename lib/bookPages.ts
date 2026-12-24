import type { Book } from './book'
import { coverSizes, loadType, paintCover } from './coverArt'
import { attribution, byId, path } from './gallery'
import { boardColors } from './poster'
import { downloadPDF } from './pdf'

const firstPhoto = (book: Book) => (book.intro.trim() ? 2 : 1)
const number = (n: number) => String(n).padStart(2, '0')

export function pageCount(book: Book) {
  return firstPhoto(book) + book.order.length + 1
}

function page(book: Book, index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= pageCount(book))
    throw new RangeError('Page outside this book')
  if (!index) return 'cover'
  if (index < firstPhoto(book)) return 'intro'
  if (index === pageCount(book) - 1) return 'credits'
  return index - firstPhoto(book)
}

export function pageTitle(book: Book, zh: boolean, index: number) {
  const item = page(book, index)
  if (item === 'cover') return zh ? '封面' : 'Cover'
  if (item === 'intro') return zh ? '序言' : 'Introduction'
  if (item === 'credits') return zh ? '作品索引' : 'Credits'
  return (zh ? '作品 ' : 'Work ') + number(item + 1)
}

const papers = {
  paper: { sheet: '#fcfcfa', ink: '#1f2125', muted: '#55575c', hairline: '#c8c8c4' },
  linen: { sheet: '#f2ecdf', ink: '#352b25', muted: '#6a5747', hairline: '#c9baa5' },
  night: { sheet: '#181c1e', ink: '#f8f5f0', muted: '#bfc5c8', hairline: '#505659' },
}
const serif = '"Cormorant Garamond", "Songti SC", "Noto Serif CJK SC", serif'
const sans = '"DM Sans Variable", "PingFang SC", "Noto Sans CJK SC", sans-serif'
type Context = CanvasRenderingContext2D
type Paper = (typeof papers)[Book['theme']]
type Box = { x: number; y: number; w: number; h: number }
type Leaf = { ctx: Context; paper: Paper; w: number; h: number }
const pad = 66

function label(
  ctx: Context,
  text: string,
  x: number,
  y: number,
  width: number,
  size: number,
  ink: string,
  align: CanvasTextAlign = 'left',
) {
  ctx.font = '500 ' + size + 'px ' + sans
  ctx.fillStyle = ink
  ctx.textAlign = align
  ctx.fillText(text, x, y, width)
}

// Keep words and common punctuation together. Fall back to grapheme boundaries
// for a long unbroken name, a run of CJK characters or joined emoji.
function graphemes(text: string) {
  return typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter().segment(text), (v) => v.segment)
    : Array.from(text)
}
function segments(text: string) {
  const result: string[] = []
  const word = /^[\p{Script=Latin}0-9’'-]/u
  let previous = ''
  for (const token of graphemes(text)) {
    if (
      result.length &&
      ((word.test(token) && word.test(previous)) || /^[，。？！：；、”’》）,.?!:;)]$/u.test(token))
    )
      result[result.length - 1] += token
    else result.push(token)
    previous = token
  }
  return result
}

function wrap(ctx: Context, tokens: string[], width: number) {
  const lines: string[] = []
  let line = ''
  const add = (part: string) => {
    if (line && ctx.measureText(line + part).width > width) {
      lines.push(line.trimEnd())
      line = ''
    }
    line += line ? part : part.trimStart()
  }
  for (const token of tokens) {
    if (ctx.measureText(token).width <= width) add(token)
    else for (const glyph of graphemes(token)) add(glyph)
  }
  if (line.trim()) lines.push(line.trim())
  return lines
}

// Measure in the same logical coordinates for the reading view and print.
// Short captions return unused space to the photograph.
function paragraph(ctx: Context, text: string, w: number, h: number, size: number, family = serif) {
  const tokens = segments(text.trim())
  let lines: string[], leading: number, font: string
  do {
    font = '500 ' + size + 'px ' + family
    ctx.font = font
    lines = wrap(ctx, tokens, w)
    leading = size * 1.44
    if (leading * lines.length <= h) break
    size *= 0.94
  } while (size > 1)
  return {
    height: lines.length * leading,
    draw(x: number, y: number, ink: string, align: CanvasTextAlign = 'left') {
      ctx.font = font
      ctx.textAlign = align
      ctx.fillStyle = ink
      lines.forEach((line, i) => ctx.fillText(line, x, y + (i + 0.5) * leading, w))
    },
  }
}

function swatches(ctx: Context, colors: string[], rect: Box, printHex?: string) {
  const step = rect.w / colors.length
  colors.forEach((color, i) => {
    const x = rect.x + i * step
    ctx.fillStyle = color
    ctx.fillRect(x, rect.y, step + (i === colors.length - 1 ? 0 : 0.5), rect.h)
    if (printHex)
      label(
        ctx,
        color.toUpperCase(),
        x + step / 2,
        rect.y + rect.h + 28,
        step - 10,
        24,
        printHex,
        'center',
      )
  })
}

function palette(book: Book) {
  return boardColors([...new Set([...book.cover.ids, ...book.order])].map((id) => byId[id]))
}

function introduction({ ctx, paper, w, h }: Leaf, book: Book, zh: boolean) {
  const wide = w > h
  const width = w - 2 * pad
  const band = {
    x: pad,
    y: pad,
    w: wide ? width * 0.43 : width,
    h: wide ? h - 2 * pad - 46 : h * 0.265,
  }
  swatches(ctx, palette(book), band, paper.muted)
  const x = wide ? band.x + band.w + 92 : pad
  const y = wide ? pad : band.y + band.h + 124
  const measure = w - pad - x
  const available = h - pad - y
  const head = paragraph(ctx, book.cover.title, measure, available * 0.28, 86)
  const gap = head.height ? 40 : 0
  const body = paragraph(ctx, book.intro, measure, available - 90 - head.height - gap, 46, sans)
  const start = y + (available - 90 - head.height - gap - body.height) * 0.5
  label(ctx, zh ? '序言' : 'INTRODUCTION', x, start + 16, measure, 26, paper.muted)
  ctx.fillStyle = paper.hairline
  ctx.fillRect(x, start + 56, measure, 1.6)
  head.draw(x, start + 90, paper.ink)
  body.draw(x, start + 90 + head.height + gap, paper.ink)
}

async function image(id: string) {
  const im = new Image()
  im.src = path(byId[id])
  await im.decode()
  return im
}

async function photograph({ ctx, paper, w, h }: Leaf, book: Book, i: number) {
  const id = book.order[i]
  const art = byId[id]
  const im = await image(id)
  const caption = book.captions[id] ?? ''
  const credit = attribution(art)
  const index = number(i + 1) + ' / ' + number(book.order.length)
  const width = w - pad * 2,
    height = h - pad * 2
  const aspect = im.naturalWidth / im.naturalHeight
  const fitted = height * aspect
  const gutter = 70
  const side = width - fitted - gutter

  // A portrait on a broad spread has room for a facing text column.
  if (side >= 430 && caption.trim()) {
    const reverse = i % 2 === 1
    const x = reverse ? pad : pad + fitted + gutter
    ctx.drawImage(im, reverse ? w - pad - fitted : pad, pad, fitted, height)
    const body = paragraph(ctx, caption, side, height - 248, 53)
    label(ctx, index, x, pad + 24, side, 30, paper.muted)
    swatches(ctx, art.palette, { x, y: pad + 82, w: Math.min(side, 240), h: 30 })
    body.draw(x, pad + (height - body.height) / 2, paper.ink)
    ctx.fillStyle = paper.hairline
    ctx.fillRect(x, h - pad - 70, side, 1.6)
    const source = paragraph(ctx, credit, side, 62, 29, sans)
    source.draw(x, h - pad - 30 - source.height / 2, paper.muted)
    return
  }

  const body = paragraph(ctx, caption, width, 0.25 * h, 45)
  const reserve = 92 + (body.height ? body.height + 34 : 0)
  const drawW = Math.min(width, (height - reserve) * aspect)
  const drawH = drawW / aspect
  const top = pad + (height - reserve - drawH) / 2
  ctx.drawImage(im, (w - drawW) / 2, top, drawW, drawH)
  body.draw(pad, top + drawH + 34, paper.ink)
  ctx.fillStyle = paper.hairline
  ctx.fillRect(pad, h - pad - 62, width, 1.6)
  label(ctx, index, pad, h - pad - 14, 170, 28, paper.muted)
  swatches(ctx, art.palette, { x: pad + 177, y: h - pad - 26, w: 175, h: 24 })
  const source = paragraph(ctx, credit, width - 400, 64, 28, sans)
  source.draw(w - pad, h - pad - 14 - source.height / 2, paper.muted, 'right')
}

function credits({ ctx, paper, w, h }: Leaf, book: Book, zh: boolean) {
  const list = [
    ...book.cover.ids.map((id, i) => ({ id, ref: (zh ? '封' : 'C') + (i + 1) })),
    ...book.order.map((id, i) => ({ id, ref: number(i + 1) })),
  ]
  const width = w - 2 * pad
  const cols = list.length > 13 || (w > h && list.length > 7) ? 2 : 1
  const rows = Math.ceil(list.length / cols)
  const colW = (width - 78 * (cols - 1)) / cols
  const step = Math.min(88, (h - pad * 2 - 288) / rows)
  const font = Math.min(step * 0.55, colW < 600 ? 26 : 32)
  const title = paragraph(ctx, zh ? '作品索引' : 'Credits', width / 2, 140, 82)
  title.draw(pad, pad, paper.ink)
  label(
    ctx,
    zh ? '作者 · 来源 · 许可' : 'Creator · Source · License',
    w - pad,
    pad + title.height / 2,
    width / 2,
    28,
    paper.muted,
    'right',
  )
  for (const [j, entry] of list.entries()) {
    const x = pad + Math.floor(j / rows) * (colW + 78)
    const y = pad + 152 + (j % rows) * step
    const a = byId[entry.id]
    ctx.fillStyle = paper.hairline
    ctx.fillRect(x, y, colW, 1.3)
    label(ctx, entry.ref, x, y + step / 2, 65, font * 0.85, paper.muted)
    const bar = colW < 600 ? 64 : 102
    const source = paragraph(ctx, attribution(a), colW - 92 - bar, step - 6, font, sans)
    source.draw(x + 74, y + (step - source.height) / 2, paper.ink)
    swatches(ctx, a.palette, { x: x + colW - bar, y: y + step / 2 - 8, w: bar, h: 16 })
  }
  swatches(ctx, palette(book), { x: pad, y: h - pad - 104, w: width, h: 58 }, paper.muted)
}

export async function renderPage(
  book: Book,
  zh: boolean,
  index: number,
  maxSide = 1800,
): Promise<HTMLCanvasElement> {
  const item = page(book, index)
  if (!Number.isFinite(maxSide) || maxSide < 1) throw new RangeError('Invalid page size')
  const [nativeW, nativeH] = coverSizes[book.cover.format]
  const scale = Math.min(1, maxSide / Math.max(nativeW, nativeH))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(nativeW * scale)
  canvas.height = Math.round(nativeH * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  await loadType()
  if (item === 'cover') {
    const photos = await Promise.all(book.cover.ids.map(image))
    const native = scale === 1 ? canvas : document.createElement('canvas')
    try {
      paintCover(native, book.cover, photos, boardColors(book.cover.ids.map((id) => byId[id])))
      if (native !== canvas) ctx.drawImage(native, 0, 0, canvas.width, canvas.height)
    } finally {
      if (native !== canvas) native.width = native.height = 0
    }
    return canvas
  }
  const factor = 1200 / Math.min(nativeW, nativeH)
  const sheet = { ctx, paper: papers[book.theme], w: nativeW * factor, h: nativeH * factor }
  ctx.scale(canvas.width / sheet.w, canvas.height / sheet.h)
  ctx.fillStyle = sheet.paper.sheet
  ctx.fillRect(0, 0, sheet.w, sheet.h)
  ctx.textBaseline = 'middle'
  if (item === 'intro') introduction(sheet, book, zh)
  else if (item === 'credits') credits(sheet, book, zh)
  else await photograph(sheet, book, item)
  return canvas
}

export async function saveBookPDF(
  book: Book,
  zh: boolean,
  onProgress?: (page: number, total: number) => void,
): Promise<void> {
  async function* pages() {
    const total = pageCount(book)
    for (let i = 0; i < total; i++) {
      onProgress?.(i + 1, total)
      const canvas = await renderPage(book, zh, i)
      try {
        yield canvas
      } finally {
        // The PDF writer has already compressed it. Avoid retaining a full
        // stack of backing surfaces in browsers with tight canvas quotas.
        canvas.width = canvas.height = 0
      }
    }
  }
  await downloadPDF(pages(), book.cover.title)
}
