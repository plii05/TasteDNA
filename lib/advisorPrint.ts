import type { Advice } from './advisor'
import type { PersonalPhoto } from './photoTypes'
import { loadType } from './coverArt'
import { byId, path, workTitle } from './gallery'
import { axisNames } from './photoInsights'
import { mark } from './mark'
import { encodedPNG } from './shareCard'

export type AdvisorCard = { photo: PersonalPhoto; advice: Advice; zh: boolean }
const paper = '#fbf7ed'
const ink = '#201f1b'
const muted = '#605b51'
const accent = '#af3c22'
const sans = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif'
const serif = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'

// Select only printable information before the asynchronous decode. In particular,
// no private label, dates, history, personal comparisons or notes go to the canvas.
function sheet({ photo, advice, zh }: AdvisorCard) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const { id, src } = photo
  const sample = id.startsWith('local-sample-')
  const key = sample ? id.slice('local-sample-'.length) : id
  const work = Object.hasOwn(byId, key) ? byId[key] : undefined
  if (sample && !work) throw new Error('Unknown sample')
  const original = work && path(work) === src
  if (
    !original &&
    !/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*$/.test(src) &&
    !/^blob:/.test(src)
  )
    throw new Error('Expected local photo')
  const palette = photo.visual.palette.slice(0, 5).map((c) => c.hex)
  const values = [...advice.values]
  const steps = [...advice.task.steps]
  if (
    !palette.length ||
    !palette.every((color) => /^#[\da-f]{6}$/i.test(color)) ||
    values.length !== 5 ||
    values.some((n) => !Number.isInteger(n) || n < 0 || n > 100) ||
    !Number.isInteger(advice.axis) ||
    advice.axis < 0 ||
    advice.axis > 4 ||
    steps.length !== 3 ||
    !steps.every((s) => s.trim())
  )
    throw new Error('Invalid critique')
  return {
    zh,
    src,
    palette,
    values,
    steps,
    name: work ? workTitle(work, zh) : t('个人作品', 'Personal photograph'),
    credit: work ? work.credit + (original ? '' : t(' · 裁剪试作', ' · Crop study')) : '',
    title: advice.title,
    axis: advice.axis,
    strength: advice.strength,
    adjust: advice.adjust,
    exercise: advice.task.title,
  }
}

function paint(canvas: HTMLCanvasElement, data: ReturnType<typeof sheet>, image: HTMLImageElement) {
  const { zh, palette, values } = data
  const t = (cn: string, en: string) => (zh ? cn : en)
  canvas.width = 1200
  canvas.height = 1680
  const c = canvas.getContext('2d')
  if (!c) throw new Error('Canvas unavailable')
  const block = (color: string, x: number, y: number, w: number, h: number) => {
    if (w <= 0 || h <= 0) return
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  const font = (size: number, face = sans, bold = false) =>
    (bold ? '700 ' : '500 ') + size + 'px ' + face
  const line = (
    text: string,
    x: number,
    y: number,
    width: number,
    size: number,
    color = ink,
    face = sans,
    right = false,
    bold = false,
  ) => {
    if (!text) return
    c.font = font(size, face, bold)
    c.fillStyle = color
    c.textAlign = right ? 'right' : 'left'
    const length = c.measureText(text).width
    if (length > width) c.font = font(Math.max(20, Math.floor((size * width) / length)), face, bold)
    c.fillText(text, x, y, width)
  }
  const copy = (text: string, x: number, y: number, width: number, size: number) => {
    c.font = font(size)
    if (c.measureText(text).width <= width) return line(text, x, y, width, size)
    // Prefer breaking on punctuation or word boundaries, keeping both lines balanced.
    const chars = Array.from(text)
    let best = Infinity,
      cut = 0
    for (let i = 1; i < chars.length; i++) {
      if (zh ? /[，。？！、；」]/.test(chars[i]) : chars[i] !== ' ') continue
      const a = c.measureText(chars.slice(0, i).join('').trim()).width
      const b = c.measureText(chars.slice(i).join('').trim()).width
      const penalty =
        Math.max(a, b) +
        Math.max(0, Math.max(a, b) - width) * 4 -
        (/[。，]/.test(chars[i - 1]) ? 110 : 0)
      if (penalty < best) {
        best = penalty
        cut = i
      }
    }
    if (!cut) return line(text, x, y, width, size)
    const lines = [chars.slice(0, cut).join('').trim(), chars.slice(cut).join('').trim()]
    const ratio = width / Math.max(...lines.map((l) => c.measureText(l).width))
    lines.forEach((l, i) =>
      line(l, x, y + i * (size + 10), width, Math.floor(size * Math.min(1, ratio))),
    )
  }

  block(paper, 0, 0, 1200, 1680)
  c.save()
  c.translate(89, 72)
  c.rotate((mark.angle * Math.PI) / 180)
  c.scale(56 / 48, 56 / 48)
  c.translate(-24, -24)
  c.lineCap = 'round'
  c.lineWidth = mark.weight
  c.strokeStyle = mark.red
  c.stroke(new Path2D(mark.path))
  c.restore()
  line('TasteDNA', 133, 88, 350, 44, ink, sans, false, true)
  line(t('作品点评', 'PHOTO CRITIQUE'), 1140, 86, 490, 33, accent, sans, true)
  block(ink, 60, 121, 1080, 2)
  line(data.title, 58, 219, 1080, zh ? 80 : 82, ink, serif)

  const { naturalWidth: w, naturalHeight: h } = image
  if (!(w > 0 && h > 0)) throw new Error('Incomplete photo')
  const vertical = w / h < 1.27
  const width = vertical ? 672 : 1080,
    height = vertical ? 680 : 560
  const s = Math.min(width / w, height / h)
  const dw = w * s,
    dh = h * s
  const top = 254,
    base = top + height
  block('#eee9df', 60, top, width, height)
  block(palette[0] + '26', 60, top, width, height)
  c.imageSmoothingQuality = 'high'
  c.drawImage(image, 60 + (width - dw) / 2, top + (height - dh) / 2, dw, dh)
  const edge = (i: number) => Math.round((width * i) / palette.length)
  palette.forEach((hex, i) => block(hex, 60 + edge(i), base + 6, edge(i + 1) - edge(i), 22))
  const creditWidth = vertical ? 350 : 496
  line(data.name, 60, base + 68, data.credit ? width - creditWidth - 16 : width, 28)
  line(data.credit, 60 + width, base + 68, creditWidth, 25, muted, sans, true)
  const labels = axisNames(zh)
  if (vertical) {
    line(t('馆藏百分位', 'Gallery percentiles'), 774, 306, 366, 36, ink, serif)
    block(ink, 774, 337, 366, 2)
  } else {
    line(t('馆藏百分位', 'Gallery percentiles'), 60, 934, 440, 25, muted)
  }
  values.forEach((n, i) => {
    const x = vertical ? 774 : 60 + 222 * i
    const y = vertical ? 415 + 124 * i : 986
    const span = vertical ? 366 : 192
    const color = i === data.axis ? accent : ink
    line(labels[i], x, y, span - 58, vertical ? 31 : 25, color)
    line(String(n), x + span, y, 56, vertical ? 34 : 28, color, sans, true)
    block('#dbd6cb', x, y + 15, span, 6)
    block(color, x, y + 15, Math.round((span * n) / 100), 6)
  })

  block(ink, 60, 1040, 1080, 2)
  line(t('值得保留', 'Keep'), 60, 1104, 172, 33, accent, sans, false, true)
  copy(data.strength, 254, 1104, 886, 34)
  line(t('试着调整', 'Adjust'), 60, 1220, 172, 33, accent, sans, false, true)
  copy(data.adjust, 254, 1220, 886, 34)
  block(ink, 60, 1310, 1080, 2)
  line(t('下次拍摄', 'Next shoot'), 60, 1380, 172, 31, accent, sans, false, true)
  line(data.exercise, 254, 1382, 886, zh ? 48 : 52, ink, serif)
  data.steps.forEach((step, i) => {
    const y = 1453 + 80 * i
    line('0' + (i + 1), 60, y, 85, 31, accent, sans, false, true)
    copy(step, 139, y, 1001, 31)
  })
}

export async function advisorPNG(card: AdvisorCard) {
  const print = sheet(card)
  const image = new Image()
  image.src = print.src
  await Promise.all([image.decode(), loadType()])
  const canvas = document.createElement('canvas')
  try {
    paint(canvas, print, image)
    const png = await encodedPNG(canvas)
    if (!png?.size) throw new Error('Could not encode critique')
    return png
  } finally {
    canvas.width = canvas.height = 0
  }
}
