import { loadType } from './coverArt'
import type { Art } from './engine'
import { byId, path, workTitle } from './gallery'
import { islandOf, islandTitle } from './islands'
import { mark } from './mark'
import { encodedPNG } from './shareCard'

const ink = '#1b1c1b'
const paper = '#faf7ee'
const accent = '#b5371c'
const muted = '#5b5953'
const sans = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif'
const serif = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'
const left = 64
const right = 1136
const span = right - left

// The export boundary accepts only public catalogue IDs. Resolve the titles,
// image paths, palette and credits again so no caller-provided notes survive.
export function routeWorks(ids: string[]) {
  if (!ids.length || ids.length > 4 || new Set(ids).size !== ids.length)
    throw new RangeError('A route needs one to four distinct works')
  return ids.map((id) => {
    if (!Object.hasOwn(byId, id)) throw new Error('Unknown catalogue work')
    return byId[id]
  })
}

// Short routes adapt to the first stop rather than stretching a panorama
// inside a portrait slot. Stops keep their reading order in either layout.
function plate(i: number, count: number, wide: boolean) {
  if (wide && (count === 2 || count === 3)) {
    const full = count === 2 || i === 0
    return {
      x: i === 2 ? 618 : left,
      y: i === 0 ? 270 : 919,
      width: full ? span : 518,
      height: 443,
    }
  }
  const full = count === 1
  const tall = count <= 2 || (count === 3 && i === 0)
  const rightColumn = count === 3 ? i > 0 : i % 2 === 1
  return {
    x: rightColumn ? 618 : left,
    y: i < 2 ? 270 : 919,
    width: full ? span : 518,
    height: tall ? 1092 : 443,
  }
}

// Keep the entire frame on a tinted mat. This also preserves margins on
// vertical posters and avoids cutting portraits or signatures out of view.
export function drawRoute(
  canvas: HTMLCanvasElement,
  ids: string[],
  images: HTMLImageElement[],
  zh: boolean,
) {
  const works = routeWorks(ids)
  if (
    images.length !== works.length ||
    images.some((im) => !(im.naturalWidth > 0 && im.naturalHeight > 0))
  )
    throw new Error('Incomplete route images')
  canvas.width = 1200
  canvas.height = 1680
  const c = canvas.getContext('2d')
  if (!c) throw new Error('Canvas unavailable')
  const t = (cn: string, en: string) => (zh ? cn : en)
  const line = (
    words: string,
    x: number,
    y: number,
    width: number,
    size: number,
    color = ink,
    face = sans,
    weight = '500',
    align: CanvasTextAlign = 'left',
    shorten = false,
  ) => {
    c.fillStyle = color
    c.textAlign = align
    c.font = weight + ' ' + size + 'px ' + face
    const measure = (s: string) => c.measureText(s).width
    if (shorten && measure(words) > width) {
      const chars = Array.from(words)
      while (chars.length && measure(chars.join('') + '…') > width) chars.pop()
      words = chars.join('').trimEnd() + '…'
    }
    const measured = measure(words)
    if (measured > width)
      c.font = weight + ' ' + Math.max(23, Math.floor((size * width) / measured)) + 'px ' + face
    c.fillText(words, x, y, width)
  }
  const block = (color: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  const disc = (color: string, x: number, y: number, radius: number) => {
    c.fillStyle = color
    c.beginPath()
    c.arc(x, y, radius, 0, 2 * Math.PI)
    c.fill()
  }
  block(paper, 0, 0, 1200, 1680)
  c.save()
  c.translate(left + 28, 73)
  c.rotate((mark.angle * Math.PI) / 180)
  c.scale(56 / 48, 56 / 48)
  c.translate(-24, -24)
  c.lineCap = 'round'
  c.lineWidth = mark.weight
  c.strokeStyle = mark.red
  c.stroke(new Path2D(mark.path))
  c.restore()
  line('TasteDNA', left + 73, 89, 346, 44, ink, sans, '700')
  line(t('审美探索地图', 'STYLE ATLAS'), right, 86, 430, 32, accent, sans, '500', 'right')
  block(ink, left, 122, span, 2)
  line(t('探索路线', 'Discovery route'), left - 2, 225, 644, zh ? 86 : 94, ink, serif)
  const n = works.length
  const zones = new Set(works.map((a) => islandOf(a))).size
  const caption = zh
    ? n + ' 站  ·  ' + zones + ' 个风格区'
    : n + (n === 1 ? ' stop' : ' stops') + '  ·  ' + zones + (zones === 1 ? ' region' : ' regions')
  line(caption, right, 218, 395, 33, muted, sans, '500', 'right')

  const ratio = (im: HTMLImageElement) => im.naturalWidth / im.naturalHeight
  const wide = n === 2 ? ratio(images[0]) * ratio(images[1]) >= 1.2 : ratio(images[0]) > 1.15
  c.imageSmoothingQuality = 'high'
  works.forEach((art, i) => {
    const im = images[i]
    const { x, y, width, height } = plate(i, n, wide)
    const scale = Math.min(width / im.naturalWidth, height / im.naturalHeight)
    const w = Math.round(im.naturalWidth * scale)
    const h = Math.round(im.naturalHeight * scale)
    block('#efede5', x, y, width, height)
    block(art.palette[0] + '26', x, y, width, height)
    c.drawImage(im, x + Math.round((width - w) / 2), y + Math.round((height - h) / 2), w, h)
    const base = y + height
    const names = islandTitle(islandOf(art), zh)
    disc(accent, x + 26, base + 57, 26)
    line('0' + (i + 1), x + 26, base + 67, 42, 27, paper, sans, '700', 'center')
    line(names, x + 70, base + 74, width - 70, zh ? 46 : 53, ink, serif)
    const title = workTitle(art, zh)
    line(title, x, base + 122, width, 32, ink, sans, '500', 'left', true)
    line(art.credit, x, base + 163, width, 27, muted)
  })
  block(ink, left, 1554, span, 2)
  line(t('配色轨迹', 'Color trail'), left, 1625, 173, 31)
  const start = left + 196
  const group = (right - start + 16) / n
  works.forEach((art, i) => {
    const step = (group - 16) / art.palette.length
    art.palette.forEach((color, j) => {
      const x = Math.round(start + i * group + j * step)
      block(color, x, 1590, Math.round(start + i * group + (j + 1) * step) - x, 46)
    })
  })
}

export async function routePNG(ids: string[], zh: boolean) {
  const works = routeWorks(ids)
  const [images] = await Promise.all([
    Promise.all(
      works.map(async (art) => {
        const img = new Image()
        img.src = path(art)
        await img.decode()
        return img
      }),
    ),
    loadType(),
  ])
  const canvas = document.createElement('canvas')
  try {
    drawRoute(canvas, ids, images, zh)
    const blob = await encodedPNG(canvas)
    if (!blob?.size) throw new Error('Could not encode PNG')
    return blob
  } finally {
    canvas.width = canvas.height = 0
  }
}
