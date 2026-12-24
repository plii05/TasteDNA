import { mark } from './mark'
import type { Art } from './engine'
import { path } from './gallery'
import { frames, type Frame, type Template } from './boards'
export type { Template } from './boards'
type Box = [number, number, number, number]

/** Use the actual palette medoids, weighted by area rank, never fabricated swatches. */
export function boardColors(arts: Art[]) {
  const distinct = new Map<string, number>()
  for (const a of arts) a.palette.forEach((c, i) => distinct.set(c, (distinct.get(c) || 0) + 1 / (i + 1)))
  const keys = [...distinct.keys()]
  const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
  const points = keys.map(rgb)
  const scores = keys.map((k) => distinct.get(k)!)
  const distances = points.map(() => 255)
  const selected: number[] = []
  for (let i = 0; i < Math.min(5, keys.length); i++) {
    const values = scores.map((s, j) => (selected.includes(j) ? -1 : s ** 0.4 * distances[j] ** 0.9))
    const k = values.indexOf(Math.max(...values))
    selected.push(k)
    points.forEach(([r, g, b], j) => {
      const [x, y, z] = points[k]
      distances[j] = Math.min(distances[j], Math.hypot(0.8 * (r - x), g - y, 0.7 * (b - z)))
    })
  }
  return selected
    .sort((a, b) => points[a].reduce((s, v, i) => s + [0.3, 0.59, 0.11][i] * (v - points[b][i]), 0))
    .map((i) => keys[i])
}

function drawCover(c: CanvasRenderingContext2D, im: HTMLImageElement, [x, y, w, h]: Box, anchor = 0.5) {
  const k = Math.min(im.naturalWidth / w, im.naturalHeight / h)
  c.drawImage(
    im,
    (im.naturalWidth - w * k) / 2,
    (im.naturalHeight - h * k) * anchor,
    w * k,
    h * k,
    x,
    y,
    w,
    h,
  )
}

/** The board preview and download are identical canvases. Font loads can be skipped offline. */
export async function collage(
  arts: Art[],
  title: string,
  colors: string[],
  subtitle: string,
  template: Template = 'editorial',
  profile = false,
  free?: Frame[] | 'blank',
) {
  if (!arts.length) throw new Error('No artwork to render')
  const serif = '"Cormorant Garamond", "Noto Serif CJK SC", serif'
  const sans = '"DM Sans Variable","Noto Sans CJK SC", sans-serif'
  const images = await Promise.all(
    (template === 'free' && free === 'blank' ? [] : arts.slice(0, 6)).map(async (a) => {
      const image = new Image()
      image.src = path(a)
      await image.decode()
      return image
    }),
  )
  await Promise.allSettled([
    document.fonts.load('500 130px ' + serif),
    document.fonts.load('700 48px ' + sans),
  ])
  const cv = document.createElement('canvas')
  cv.width = 1440
  cv.height = 1920
  const c = cv.getContext('2d')
  if (!c) throw new Error('Canvas unavailable')
  const dark = '#1d1d1b',
    paper = '#faf9f6'
  c.fillStyle = paper
  c.fillRect(0, 0, 1440, 1920)
  c.save()
  c.translate(103, 98)
  c.rotate((mark.angle * Math.PI) / 180)
  c.scale(64 / 48, 64 / 48)
  c.translate(-24, -24)
  c.strokeStyle = mark.red
  c.lineWidth = mark.weight
  c.lineCap = 'round'
  c.stroke(new Path2D(mark.path))
  c.restore()
  c.fillStyle = dark
  c.font = '700 48px ' + sans
  c.letterSpacing = '-2px'
  c.fillText('TasteDNA', 150, 115)
  c.textAlign = 'right'
  c.font = '500 26px ' + sans
  c.letterSpacing = '5px'
  c.fillText(profile ? 'TASTE PROFILE' : 'MOODBOARD', 1368, 108)
  c.fillRect(72, 156, 1296, 2)
  c.textAlign = 'left'
  c.letterSpacing = '-2px'
  let size = /[\u3400-\u9fff]/.test(title) ? 105 : 136
  c.font = '500 ' + size + 'px ' + serif
  while (size > 40 && c.measureText(title).width > 1296) {
    size -= 2
    c.font = '500 ' + size + 'px ' + serif
  }
  c.fillText(title, 72, 290, 1296)
  c.letterSpacing = '1px'
  c.font = '400 32px ' + sans
  c.fillText(subtitle, 74, 362, 1294)
  const film = template === 'film'
  const story = template === 'story'
  const gap = film ? 14 : 16
  if (film) {
    c.fillStyle = '#20201e'
    c.fillRect(72, 420, 1296, 1236)
  }
  const boxes =
    template === 'free' && free ? (free === 'blank' ? [] : free) : frames(arts.slice(0, 6), template)
  for (const { index, x, y, w, h } of boxes) {
    if (template === 'free') {
      drawCover(c, images[index], [72 + x * 1296, 420 + y * 1236, w * 1296, h * 1236])
      continue
    }
    // When fitting tall fashion portraits to short rows, keep more of the upper frame.
    const anchor = arts[index].cat === 'fashion' ? 0.17 : 0.5
    // All rectangular frames share their inner gutter and the same outer margin.
    const inset = film ? 22 : 0
    const left = Math.round(72 + inset + x * (1296 - 2 * inset + gap))
    const wide = Math.round(w * (1296 - 2 * inset + gap)) - gap
    const top = Math.round(420 + y * (1236 + gap))
    const high = Math.round(h * (1236 + gap)) - gap
    if (film) {
      const stops = Math.floor(wide / 49)
      c.fillStyle = paper
      for (let i = 0; i < stops; i++) {
        const pos = Math.round(left + ((i + 0.5) * wide) / stops - 12)
        c.fillRect(pos, top + 17, 24, 18)
        c.fillRect(pos, top + high - 35, 24, 18)
      }
      drawCover(c, images[index], [left, top + 52, wide, high - 150], anchor)
      c.font = '500 25px ' + sans
      c.letterSpacing = '3px'
      c.fillStyle = '#f3bc73'
      c.fillText(
        String(index + 1).padStart(2, '0') + '  /  ' + arts[index].id.toUpperCase(),
        left + 3,
        top + high - 61,
      )
    } else if (story) {
      drawCover(c, images[index], [left, top, wide, high - 85], anchor)
      const swatches = arts[index].palette
      swatches.forEach((color, i) => {
        c.fillStyle = color
        c.fillRect(
          Math.round(left + (i * wide) / swatches.length),
          top + high - 77,
          Math.ceil(wide / swatches.length),
          77,
        )
      })
    } else {
      drawCover(c, images[index], [left, top, wide, high], anchor)
    }
  }
  c.letterSpacing = '1px'
  const palette = colors.length ? colors.slice(0, 5) : boardColors(arts)
  const width = 1296 / palette.length
  c.font = '500 25px ' + sans
  c.textAlign = 'center'
  palette.forEach((color, i) => {
    c.fillStyle = color
    c.fillRect(Math.round(72 + i * width), 1700, Math.ceil(width), 102)
    c.fillStyle = dark
    c.fillText(color.toUpperCase(), 72 + (i + 0.5) * width, 1851)
  })
  return cv
}

export async function downloadPNG(canvas: HTMLCanvasElement, title: string) {
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Export failed'))), 'image/png'),
  )
  const a = document.createElement('a')
  a.download = 'TasteDNA-' + title.replace(/[^\p{L}\p{N} -]/gu, '').trim() + '.png'
  a.href = URL.createObjectURL(blob)
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}

export async function poster(
  arts: Art[],
  title: string,
  colors: string[],
  subtitle: string,
): Promise<void> {
  await downloadPNG(await collage(arts, title, colors, subtitle, 'editorial', true), title)
}
