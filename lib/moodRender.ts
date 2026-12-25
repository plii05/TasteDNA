import { byId, path } from './studioGallery'
import { size, type Mood, type Note, type Picture } from './moodTypes'

type Ctx = CanvasRenderingContext2D
type Images = Map<string, HTMLImageElement>
const serif = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'
const sans = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif'

// The offline edition returns embedded data URLs from the same catalogue.
export async function loadImages(ids: string[]): Promise<Images> {
  const images = [...new Set(ids)].map(async (id) => {
    if (!Object.hasOwn(byId, id)) throw new Error('Unknown work')
    const image = new Image()
    image.src = path(byId[id])
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty image')
    return [id, image] as const
  })
  const fonts = typeof document !== 'undefined' && document.fonts
  const [entries] = await Promise.all([
    Promise.all(images),
    fonts &&
      Promise.allSettled(
        [serif, sans].flatMap((f) => [500, 700].map((w) => fonts.load(w + ' 24px ' + f, 'Aa'))),
      ),
  ])
  return new Map(entries)
}

const segmenter =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null
const characters = (s: string) =>
  segmenter ? Array.from(segmenter.segment(s), (g) => g.segment) : Array.from(s)

// Keep Latin words together, allow breaks at CJK character boundaries, and
// split oversized words by grapheme without separating emoji sequences.
function tokens(s: string) {
  const parts: string[] = []
  let word = ''
  for (const c of characters(s)) {
    if (/^[\p{Script=Latin}\p{N}'’_-]/u.test(c)) word += c
    else {
      if (word) parts.push(word)
      word = ''
      if (/^[，。！？、：；）】」.,!?;:]/u.test(c) && parts.length) parts[parts.length - 1] += c
      else parts.push(c)
    }
  }
  if (word) parts.push(word)
  return parts
}

export function noteLines(ctx: Ctx, note: Note) {
  const fontSize = Math.min(note.font, note.h / 1.14)
  const font = (note.bold ? 700 : 500) + ' ' + fontSize + 'px ' + (note.serif ? serif : sans)
  const lineHeight = fontSize * 1.24
  const limit = Math.max(1, Math.floor((note.h - fontSize * 1.08) / lineHeight) + 1)
  const lines: string[] = []
  // All wrapping is measured in design units. Neither preview DPR nor a
  // different export resolution can change the location of a line break.
  ctx.save()
  try {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.font = font
    const fits = (s: string) => ctx.measureText(s).width <= note.w
    for (const paragraph of note.text.replace(/\r\n?/g, '\n').split('\n')) {
      let row = ''
      for (const token of tokens(paragraph)) {
        if (!row && !token.trim()) continue
        if (fits(row + token)) {
          row += token
          continue
        }
        if (row) lines.push(row.trimEnd())
        row = ''
        if (!token.trim()) continue
        if (fits(token)) {
          row = token
          continue
        }
        for (const char of characters(token)) {
          if (row && !fits(row + char)) {
            lines.push(row)
            row = ''
          }
          row += char
        }
      }
      lines.push(row.trimEnd())
      if (lines.length > limit) break
    }
    const clipped = lines.length > limit
    if (clipped) {
      lines.length = limit
      const tail = characters(lines[limit - 1])
      while (tail.length && !fits(tail.join('') + '…')) tail.pop()
      lines[limit - 1] = tail.join('').trimEnd() + '…'
    }
    return { font, fontSize, lineHeight, lines, clipped }
  } finally {
    ctx.restore()
  }
}

export function clippedNotes(ctx: Ctx, doc: Mood): string[] {
  return doc.layers
    .filter((layer) => layer.kind === 'text' && noteLines(ctx, layer).clipped)
    .map((layer) => layer.key)
}

function paintNote(ctx: Ctx, note: Note) {
  const { font, fontSize, lineHeight, lines } = noteLines(ctx, note)
  const x = note.x + note.w * (note.align === 'left' ? 0 : note.align === 'center' ? 0.5 : 1)
  const center = note.y + note.h / 2
  ctx.save()
  ctx.beginPath()
  ctx.rect(note.x, note.y, note.w, note.h)
  ctx.clip()
  ctx.fillStyle = note.color
  ctx.font = font
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = note.align
  // Match the center of the visible ink, including CJK font fallbacks.
  const sample = ctx.measureText(lines.join('') || 'Ag')
  const rise = Number.isFinite(sample.actualBoundingBoxAscent)
    ? (sample.actualBoundingBoxAscent - sample.actualBoundingBoxDescent) / 2
    : fontSize * 0.34
  lines.forEach((line, i) => {
    const y = center + rise + (i - (lines.length - 1) / 2) * lineHeight
    ctx.fillText(line, x, y, note.w)
  })
  ctx.restore()
}

export function imageCrop(layer: Picture, width: number, height: number) {
  const scale = Math.min(width / layer.w, height / layer.h) / layer.zoom
  const w = Math.min(width, layer.w * scale),
    h = Math.min(height, layer.h * scale)
  return { x: (width - w) * layer.fx, y: (height - h) * layer.fy, w, h }
}

export function drawBoard(ctx: Ctx, doc: Mood, images: Images, colors: string[]): void {
  const page = size(doc.paper)
  ctx.save()
  try {
    ctx.setTransform(ctx.canvas.width / page.w, 0, 0, ctx.canvas.height / page.h, 0, 0)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.fillStyle = doc.bg
    ctx.fillRect(0, 0, page.w, page.h)
    for (const layer of doc.layers) {
      const { x, y, w, h } = layer
      if (layer.kind === 'image') {
        const image = images.get(layer.id)
        if (!image?.naturalWidth || !image.naturalHeight) throw new Error('Missing image')
        const crop = imageCrop(layer, image.naturalWidth, image.naturalHeight)
        ctx.drawImage(image, crop.x, crop.y, crop.w, crop.h, x, y, w, h)
      } else if (layer.kind === 'text') paintNote(ctx, layer)
      else {
        // Overpaint the remaining strip to avoid thin seams at fractional pixels.
        const paint = doc.swatches ?? colors
        paint.forEach((color, i) => {
          const offset = (i * w) / paint.length
          ctx.fillStyle = color
          ctx.fillRect(x + offset, y, w - offset, h)
        })
      }
    }
  } finally {
    ctx.restore()
  }
}

export async function exportBoard(
  doc: Mood,
  images: Images,
  colors: string[],
  format: 'png' | 'jpeg',
  edge: 1600 | 3200,
): Promise<Blob> {
  const page = size(doc.paper),
    scale = edge / Math.max(page.w, page.h)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(page.w * scale)
  canvas.height = Math.round(page.h * scale)
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    drawBoard(ctx, doc, images, colors)
    const mime = 'image/' + format
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob?.size && blob.type === mime
            ? resolve(blob)
            : reject(new Error('Could not encode image')),
        mime,
        0.96,
      ),
    )
  } finally {
    // A 3200-pixel square can hold almost 40 MiB of temporary pixels.
    canvas.width = canvas.height = 0
  }
}
