import { loadType } from './coverArt'
import { byId, path, workTitle } from './gallery'
import { islandOf } from './islands'
import { mark } from './mark'
import { encodedPNG } from './shareCard'

const paper = '#fbf7ed'
const ink = '#201f1b'
const secondary = '#5a554c'
const accent = '#af3c22'
const sans = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif'
const serif = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'
const left = 60
const span = 1080
const gap = 24
const caption = 112

export type CampCard = { ids: string[]; correct: number; days: number; zh: boolean }

// Always re-resolve the public works. The card never accepts file paths, image
// bytes, written reflections, dates, or answers supplied by the caller.
function cardWorks({ ids, correct, days }: CampCard) {
  if (
    !Array.isArray(ids) ||
    ids.length !== 7 ||
    !Number.isInteger(correct) ||
    correct < 0 ||
    correct > 7 ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > 7
  )
    throw new RangeError('Invalid completion totals')
  return Array.from(ids, (id) => {
    if (typeof id !== 'string' || !Object.hasOwn(byId, id))
      throw new Error('Unknown catalogue work')
    return byId[id]
  })
}

// Three rows with one row of three. Try each reading-order layout, adjusting
// widths to the photographs while reserving room for every credit. Select by
// the fraction of the available area filled with uncropped artwork.
function montage(images: HTMLImageElement[]) {
  const ratios = images.map((im) => im.naturalWidth / im.naturalHeight)
  function option(sizes: number[]) {
    let offset = 0
    const rows = sizes.map((n) => {
      const row = ratios.slice(offset, offset + n)
      offset += n
      const width = span - (n - 1) * gap
      const total = row.reduce((s, a) => s + a, 0)
      return { row, width, ideal: width / total }
    })
    const sum = rows.reduce((s, r) => s + r.ideal, 0)
    let top = 266,
      area = 0
    const slots = rows.flatMap(({ row, width, ideal }, i) => {
      const n = row.length
      const h = i === 2 ? 1522 - top - caption : Math.round(227 + (239 * ideal) / sum)
      const y = top
      top += h + caption
      const free = width - (n === 2 ? 338 : 277) * n
      const total = row.reduce((s, a) => s + a, 0)
      let x = left
      return row.map((ratio, j) => {
        const w =
          j === n - 1 ? left + span - x : Math.round((width - free) / n + (free * ratio) / total)
        const fill = Math.min(w, h * ratio)
        area += (fill * fill) / ratio
        const slot = { x, y, w, h }
        x += w + gap
        return slot
      })
    })
    return { area, slots }
  }
  return [
    [3, 2, 2],
    [2, 3, 2],
    [2, 2, 3],
  ]
    .map(option)
    .sort((a, b) => b.area - a.area)[0].slots
}

function paint(canvas: HTMLCanvasElement, card: CampCard, images: HTMLImageElement[]) {
  const works = cardWorks(card)
  if (
    images.length !== works.length ||
    images.some((im) => !(im.naturalWidth > 0 && im.naturalHeight > 0))
  )
    throw new Error('Incomplete artwork')
  const { zh, correct, days } = card
  const t = (cn: string, en: string) => (zh ? cn : en)
  canvas.width = 1200
  canvas.height = 1680
  const c = canvas.getContext('2d')
  if (!c) throw new Error('Canvas unavailable')
  const block = (color: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  const line = (
    text: string,
    x: number,
    y: number,
    width: number,
    size: number,
    color = ink,
    face = sans,
    align: CanvasTextAlign = 'left',
    shorten = false,
    bold = false,
  ) => {
    const font = (px: number) => (bold ? '700 ' : '500 ') + px + 'px ' + face
    c.fillStyle = color
    c.textAlign = align
    c.font = font(size)
    const measure = (value: string) => c.measureText(value).width
    if (measure(text) > width) {
      c.font = font(Math.max(shorten ? 26 : 21, Math.floor((size * width) / measure(text))))
      if (shorten && measure(text) > width) {
        const chars = Array.from(text)
        while (chars.length && measure(chars.join('') + '…') > width) chars.pop()
        text = chars.join('').trimEnd() + '…'
      }
    }
    c.fillText(text, x, y, width)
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
  line('TasteDNA', 133, 88, 350, 44, ink, sans, 'left', false, true)
  line(t('审美训练营', 'TASTE CAMP'), 1140, 86, 470, 33, accent, sans, 'right')
  block(ink, left, 122, span, 2)
  line(t('我的七次选择', 'My seven picks'), left - 2, 225, 770, zh ? 86 : 94, ink, serif)
  const check = zh ? 956 : 880
  c.save()
  c.lineWidth = 3
  c.strokeStyle = accent
  c.beginPath()
  c.arc(check, 199, 26, 0, 2 * Math.PI)
  c.stroke()
  c.beginPath()
  c.moveTo(check - 12, 199)
  c.lineTo(check - 3, 208)
  c.lineTo(check + 12, 190)
  c.lineCap = c.lineJoin = 'round'
  c.lineWidth = 5
  c.stroke()
  c.restore()
  line(t('已结营', 'Completed'), check + 43, 212, 1140 - check - 43, 37, accent)
  c.imageSmoothingQuality = 'high'
  const slots = montage(images)
  works.forEach((a, i) => {
    const { x, y, w, h } = slots[i]
    const im = images[i]
    const s = Math.min(w / im.naturalWidth, h / im.naturalHeight)
    const dw = s * im.naturalWidth,
      dh = s * im.naturalHeight
    block('#eee9df', x, y, w, h)
    block(a.palette[0] + '2b', x, y, w, h)
    c.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
    const base = y + h
    const at = (j: number) => Math.round((j * w) / a.palette.length)
    a.palette.forEach((color, j) => block(color, x + at(j), base + 5, at(j + 1) - at(j), 14))
    line('0' + (i + 1), x, base + 57, 38, 27, accent, sans, 'left', false, true)
    line(workTitle(a, zh), x + 51, base + 57, w - 51, 29, ink, sans, 'left', true)
    line(a.credit, x + 51, base + 89, w - 51, 24, secondary)
  })
  block(ink, left, 1522, span, 2)
  block('#b7afa1', 394, 1554, 1, 80)
  block('#b7afa1', 788, 1554, 1, 80)
  const zones = new Set(works.map((a) => islandOf(a))).size
  const stat = (label: string, value: string, x: number) => {
    line(label, x, 1579, 302, 27, secondary, sans, 'center')
    line(value, x, 1639, 302, 48, ink, sans, 'center')
  }
  stat(t('实际练习天数', 'Practice days'), String(days), 227)
  stat(t('选中的风格区', 'Regions in my picks'), String(zones), 591)
  stat(t('辨析题答对数', 'Correct quiz answers'), correct + ' / 7', 964)
}

export async function campPNG(input: CampCard) {
  // Freeze the summary before awaiting loads so changes cannot mislabel images.
  const card = { ...input, ids: [...input.ids] }
  const works = cardWorks(card)
  const [images] = await Promise.all([
    Promise.all(
      works.map(async (art) => {
        const im = new Image()
        im.src = path(art)
        await im.decode()
        return im
      }),
    ),
    loadType(),
  ])
  const canvas = document.createElement('canvas')
  try {
    paint(canvas, card, images)
    const data = await encodedPNG(canvas)
    if (!data?.size) throw new Error('Could not encode completion card')
    return data
  } finally {
    canvas.width = canvas.height = 0
  }
}
