import { coverCrop, loadType } from './coverArt'
import { path } from './gallery'
import { encodedPNG } from './shareCard'
import { yearWords, type YearReport } from './year'

const sans = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC",sans-serif'
const serif = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'
type Frame = { x: number; y: number; w: number; h: number }
function frames(n: number): Frame[] {
  const left = { x: 60, y: 328, w: 1080, h: 768 }
  if (n === 1) return [left]
  if (n === 2)
    return [
      { ...left, w: 534 },
      { ...left, x: 606, w: 534 },
    ]
  return [
    { ...left, w: 584 },
    { x: 656, y: 328, w: 484, h: 378 },
    { x: 656, y: 718, w: 484, h: 378 },
  ]
}

// Never rasterize the page. Only the year, aggregate numbers, editorial labels,
// public artwork credits and image crops go on the exported poster.
export function paintYear(
  ctx: CanvasRenderingContext2D,
  report: YearReport,
  zh: boolean,
  images: HTMLImageElement[],
) {
  const { cover, palette, works, year, example, analysis } = report
  if (!analysis || !cover.length || images.length !== cover.length)
    throw Error('Missing annual artwork')
  const t = (cn: string, en: string) => (zh ? cn : en)
  const ink = '#191a18',
    red = '#c63c21'
  const draw = (
    text: string,
    x: number,
    y: number,
    size: number,
    max = 1080,
    color = ink,
    family = sans,
  ) => {
    ctx.font = '500 ' + size + 'px ' + family
    ctx.fillStyle = color
    ctx.fillText(text, x, y, max)
  }
  ctx.fillStyle = '#faf9f6'
  ctx.fillRect(0, 0, 1200, 1600)
  draw('TasteDNA', 60, 89, 43)
  ctx.textAlign = 'right'
  draw(
    example
      ? t('年度审美报告  /  图库示例', 'YEAR IN REVIEW  /  EXAMPLE')
      : t('年度审美报告', 'YEAR IN REVIEW'),
    1140,
    89,
    31,
    785,
    red,
  )
  ctx.textAlign = 'left'
  ctx.fillStyle = ink
  ctx.fillRect(60, 125, 1080, 2)
  draw(String(year), 60, 271, 145, 287, red, serif)
  ctx.textAlign = 'right'
  draw(yearWords(analysis, zh), 1140, 266, zh ? 87 : 98, 745, ink, serif)
  ctx.textAlign = 'left'
  frames(images.length).forEach((box, i) => {
    const img = images[i]
    const region = coverCrop(img.naturalWidth, img.naturalHeight, box, {
      x: 0.5,
      y: cover[i].cat === 'fashion' ? 0.22 : 0.5,
      zoom: 1,
    })
    ctx.drawImage(img, region.x, region.y, region.w, region.h, box.x, box.y, box.w, box.h)
  })
  const w = 1080 / palette.length
  palette.forEach((hex, i) => {
    ctx.fillStyle = hex
    ctx.fillRect(60 + w * i, 1120, w, 88)
    draw(hex.toUpperCase(), 60 + w * i, 1254, 28, w - 6)
  })
  const n = works.length,
    m = analysis.domains.length
  const stats = [
    zh ? n + ' 张作品' : n + (n === 1 ? ' work' : ' works'),
    zh ? m + ' 个领域' : m + (m === 1 ? ' domain' : ' domains'),
  ]
  if (!example)
    stats.push(
      zh
        ? report.active + ' 个月有记录'
        : report.active + (report.active === 1 ? ' month' : ' months') + ' on record',
    )
  draw(stats.join('    /    '), 60, 1364, 42)
  ctx.fillStyle = ink
  ctx.fillRect(60, 1406, 1080, 2)
  draw(t('作品署名', 'ARTISTS'), 60, 1472, 25, 156, red)
  cover.forEach((a, i) => draw(a.credit, 242, 1472 + i * 40, 27, 898))
}
export async function yearPNG(report: YearReport, zh: boolean, signal?: AbortSignal) {
  signal?.throwIfAborted()
  await loadType()
  const images = await Promise.all(
    report.cover.map(async (a) => {
      signal?.throwIfAborted()
      const img = new Image()
      img.src = path(a)
      await img.decode()
      return img
    }),
  )
  signal?.throwIfAborted()
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 1600
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('No canvas')
    ctx.imageSmoothingQuality = 'high'
    paintYear(ctx, report, zh, images)
    const blob = await encodedPNG(canvas)
    signal?.throwIfAborted()
    if (!blob) throw Error('No PNG')
    return blob
  } finally {
    canvas.width = canvas.height = 0
  }
}
