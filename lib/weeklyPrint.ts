import { coverCrop, loadType, paperInk } from './coverArt'
import type { Art } from './engine'
import { path } from './gallery'
import { encodedPNG } from './shareCard'
import { weekInfo } from './weekly'

const serif = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'
const sans = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC",sans-serif'

export function paintIssue(
  ctx: CanvasRenderingContext2D,
  images: HTMLImageElement[],
  works: Art[],
  key: string,
  zh: boolean,
) {
  if (!works.length || images.length !== works.length || ![1, 6].includes(works.length))
    throw new RangeError('Choose a single cover or all six works.')
  const { ink, title, stamp } = weekInfo(key, zh)
  const cream = '#faf8ef',
    black = '#151513'
  const text = (
    copy: string,
    x: number,
    y: number,
    limit: number,
    font: string,
    color = black,
    right = false,
  ) => {
    ctx.fillStyle = color
    ctx.font = font
    ctx.textAlign = right ? 'right' : 'left'
    ctx.fillText(copy, x, y, limit)
  }
  const block = (c: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = c
    ctx.fillRect(x, y, w, h)
  }
  block(cream, 0, 0, 1440, 1920)
  block(ink, 62, 56, 26, 26)
  text('TasteDNA', 102, 82, 530, '700 38px ' + sans)
  text(stamp, 1376, 82, 680, '500 36px ' + sans, black, true)
  block(black, 62, 108, 1316, 3)
  text('Taste Weekly', 50, 322, 1325, 'italic 500 248px ' + serif)
  images.forEach((im, i) => {
    const box =
      images.length === 1
        ? { x: 62, y: 382, w: 1316, h: 1200 }
        : { x: 62 + (i % 3) * 444, y: 382 + Math.floor(i / 3) * 608, w: 428, h: 592 }
    const crop = coverCrop(im.naturalWidth, im.naturalHeight, box, {
      x: 0.5,
      y: works[i].cat === 'fashion' ? 0.22 : 0.5,
      zoom: 1,
    })
    ctx.drawImage(im, crop.x, crop.y, crop.w, crop.h, box.x, box.y, box.w, box.h)
  })
  block(ink, 62, 1582, 1316, 194)
  const white = paperInk(ink)
  text(title, 105, 1708, 960, '500 ' + (zh ? 88 : 108) + 'px ' + serif, white)
  text(ink.toUpperCase(), 1335, 1700, 250, '500 37px ' + sans, white, true)
  text(zh ? '灵感周刊   /   一周一色' : 'THE COLOR ISSUE', 62, 1856, 480, '600 35px ' + sans)
  const credits = Array.from(new Set(works.map((a) => a.credit)))
  const lines = credits.length <= 3 ? [credits] : [credits.slice(0, 3), credits.slice(3)]
  lines.forEach((line, i) =>
    text(
      line.join('  /  '),
      1378,
      lines.length === 1 ? 1856 : 1833 + i * 38,
      810,
      '500 29px ' + sans,
      black,
      true,
    ),
  )
}
export async function weeklyPNG(works: Art[], key: string, zh: boolean) {
  const images = await Promise.all(
    works.map(async (a) => {
      const img = new Image()
      img.src = path(a)
      await img.decode()
      return img
    }),
  )
  await Promise.allSettled([loadType(), document.fonts?.load('italic 500 248px ' + serif)])
  const cv = document.createElement('canvas')
  cv.width = 1440
  cv.height = 1920
  const ctx = cv.getContext('2d')
  if (!ctx) throw Error('No canvas')
  paintIssue(ctx, images, works, key, zh)
  const result = await encodedPNG(cv)
  if (!result) throw Error('No output')
  return result
}
