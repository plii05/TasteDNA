import { match, type Art } from './engine'
import { category, path, style } from './gallery'
import { boardColors } from './poster'
import { coverCrop, loadType, paperInk, fitLines } from './coverArt'
import { persona } from './persona'
import { cleanBoardText } from './boards'
import { mark } from './mark'

export const cardSizes = {
  portrait: [1440, 1920],
  square: [1440, 1440],
  story: [1440, 2560],
} as const
export type CardFormat = keyof typeof cardSizes
export type CardLayout = 'cover' | 'spread' | 'colors' | 'persona'
export type CardOptions = {
  layout: CardLayout
  format: CardFormat
  dark: boolean
  fit: boolean
  caption?: string
  swatch?: number
}
export const papers = {
  light: { paper: '#faf8f1', ink: '#201f1d', secondary: '#5f5c55', accent: mark.red },
  dark: { paper: '#1b2023', ink: '#fcf7ea', secondary: '#c1c4bc', accent: mark.night },
}

// Only display copy and the profile palette go into the print. No raw scores,
// board metadata, history, answers or comparison codes are passed along.
export function cardProfile(target: number[], positive: Art[], zh: boolean) {
  const choices = [...new Map(positive.map((a) => [a.id, a])).values()]
  const palette = boardColors(choices)
  choices.sort((a, b) => match(b, target) - match(a, target))
  const [en, cn] = style(target)
  const { title, subtitle, words } = persona(target, zh)
  const line = words.join('   /   ')
  return { choices, info: { en, cn, line, palette, zh, title, subtitle } }
}
type CardInfo = ReturnType<typeof cardProfile>['info']

export function setCardImage(selection: Art[], slot: number, choice: Art) {
  if (!Number.isInteger(slot) || !selection[slot] || selection[slot].id === choice.id)
    return selection
  const updated = selection.slice()
  const old = selection.findIndex((a) => a.id === choice.id)
  if (old >= 0) updated[old] = selection[slot]
  updated[slot] = choice
  return updated
}

export function visiblePicks(layout: CardLayout, selection: Art[]) {
  return selection.slice(0, layout === 'colors' ? 0 : layout === 'spread' ? 3 : 1)
}

const serif = '"Cormorant Garamond", "Songti SC", "Noto Serif CJK SC", serif'
const sans = '"DM Sans Variable", "PingFang SC", "Noto Sans CJK SC", sans-serif'

function frames(h: number, arts: Art[]) {
  const area = { x: 80, y: 464, w: 1280, h: h - 772 }
  if (arts.length === 1) return [area]
  const gap = 18
  const w = arts.length === 2 ? 631 : 744
  const short = {
    ...area,
    x: area.x + w + gap,
    w: area.w - w - gap,
    h: arts.length === 2 ? area.h : (area.h - gap) / 2,
  }
  const pair = [{ ...area, w }, short]
  return arts.length === 2 ? pair : [...pair, { ...short, y: short.y + short.h + gap }]
}

// A five-color print built solely from the same medoids as the profile. No
// hidden scores or image pixels are encoded in the geometry.
function colorPrint(ctx: CanvasRenderingContext2D, h: number, palette: string[]) {
  const height = h - 712
  const c = (index: number) => palette[index % palette.length]
  ctx.save()
  ctx.translate(80, 464)
  ctx.beginPath()
  ctx.rect(0, 0, 1280, height)
  ctx.clip()
  ctx.fillStyle = c(0)
  ctx.fillRect(0, 0, 1280, height)
  const disk = (x: number, y: number, r: number, color: string) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fill()
  }
  disk(270, height * 0.65, Math.min(580, height * 0.6), c(2))
  disk(990, height * 0.24, 425, c(4))
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, height * 0.5, 1280, height * 0.5)
  ctx.clip()
  disk(960, height * 0.5, 726, c(1))
  disk(960, height * 0.5, 510, c(3))
  disk(960, height * 0.5, 282, c(0))
  ctx.restore()
  disk(304, height * 0.29, Math.min(138, height * 0.15), c(4))
  ctx.restore()
}

export const captionLimit = 64

// Keep the editable draft local to the dialog. Only the text displayed in the
// preview can reach PNG pixels, independent of download names or share metadata.
export function printCaption(value: string) {
  return cleanBoardText(value.slice(0, captionLimit))
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\u061c\u200e\u200f]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
}

function printArtwork(
  ctx: CanvasRenderingContext2D,
  im: HTMLImageElement,
  a: Art,
  box: { x: number; y: number; w: number; h: number },
  fit: boolean,
  mat: string,
) {
  if (!im?.naturalWidth || !im.naturalHeight) throw new Error('Image unavailable')
  const { x, y, w, h } = box
  if (fit) {
    const ratio = Math.min(w / im.naturalWidth, h / im.naturalHeight)
    const dw = im.naturalWidth * ratio,
      dh = im.naturalHeight * ratio
    ctx.fillStyle = mat
    ctx.fillRect(x, y, w, h)
    ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
  } else {
    const src = coverCrop(im.naturalWidth, im.naturalHeight, box, {
      x: 0.5,
      y: a.cat === 'fashion' ? 0.18 : 0.5,
      zoom: 1,
    })
    ctx.drawImage(im, src.x, src.y, src.w, src.h, x, y, w, h)
  }
}

// Each pair of opposite petals uses a measured color from the same five
// swatches as the user's profile. Keep the entire motif off the photograph.
function rosette(
  ctx: CanvasRenderingContext2D,
  palette: string[],
  ink: string,
  x: number,
  y: number,
) {
  ctx.save()
  ctx.translate(x, y)
  const count = 10
  for (let i = 0; i < count; i++) {
    ctx.rotate((Math.PI * 2) / count)
    ctx.save()
    ctx.translate(0, -58)
    ctx.scale(0.45, 1)
    ctx.beginPath()
    ctx.arc(0, 0, 48, 0, 2 * Math.PI)
    ctx.fillStyle = palette[(i % (count / 2)) % palette.length]
    ctx.fill()
    ctx.lineWidth = 1.7
    ctx.strokeStyle = ink + '70'
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}

export function paintCard(
  cv: HTMLCanvasElement,
  info: CardInfo,
  options: CardOptions,
  selection: Art[],
  images: HTMLImageElement[],
) {
  const { layout, format, dark, fit } = options
  const arts = visiblePicks(layout, selection)
  if (
    !info.palette.length ||
    (layout !== 'colors' && (!arts.length || arts.length !== images.length))
  )
    throw new Error('Missing artwork')
  const [w, h] = cardSizes[format]
  cv.width = w
  cv.height = h
  const ctx = cv.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  const tone = dark ? papers.dark : papers.light
  const { secondary, accent } = tone
  const custom =
    layout === 'persona' && options.swatch !== undefined ? info.palette[options.swatch] : undefined
  const paper = custom || tone.paper
  const ink = custom ? paperInk(custom) : tone.ink
  const text = (
    content: string,
    x: number,
    y: number,
    size: number,
    maxWidth: number,
    align: CanvasTextAlign = 'left',
    color = ink,
    font = sans,
    weight = '500',
  ) => {
    ctx.font = weight + ' ' + size + 'px ' + font
    const fit = Math.min(1, maxWidth / (ctx.measureText(content).width || 1))
    if (fit < 1) ctx.font = weight + ' ' + size * fit + 'px ' + font
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.fillText(content, x, y, maxWidth)
  }
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, w, h)
  const poster = layout === 'persona'
  // Leave space near both edges for the controls that overlay phone stories.
  const inset = poster && format === 'story' ? 120 : 0
  const baseline = poster ? inset + 76 : 99
  ctx.save()
  ctx.translate(108, baseline)
  ctx.rotate((mark.angle * Math.PI) / 180)
  ctx.scale(1.16, 1.16)
  ctx.translate(-24, -24)
  ctx.strokeStyle = custom ? ink : accent
  ctx.lineCap = 'round'
  ctx.lineWidth = mark.weight
  ctx.stroke(new Path2D(mark.path))
  ctx.restore()
  text('TasteDNA', 153, baseline + 17, 48, 480, 'left', ink, sans, '700')
  ctx.letterSpacing = '4px'
  if (poster) {
    text(info.zh ? '我的审美人格' : 'VISUAL PERSONA', 1360, baseline + 13, 34, 680, 'right', ink)
    ctx.letterSpacing = '0px'
    const top = inset + 152
    const base = h - inset
    const bottom = base - 518
    printArtwork(ctx, images[0], arts[0], { x: 0, y: top, w, h: bottom - top }, fit, paper)
    rosette(ctx, info.palette, ink, 1247, bottom + 153)
    ctx.letterSpacing = '3px'
    text(info.line, 80, bottom + 90, 38, 1020)
    ctx.letterSpacing = '0px'
    text(
      info.title,
      72,
      bottom + 246,
      info.zh ? 136 : 155,
      1000,
      'left',
      ink,
      serif,
      info.zh ? '500' : 'italic 500',
    )
    const sentence = printCaption(options.caption ?? info.subtitle)
    const size = 48
    ctx.font = '500 ' + size + 'px ' + sans
    const block = fitLines(sentence, 1280, size, (s) => ctx.measureText(s).width)
    block.lines.forEach((line, i) => {
      text(line, 80, bottom + (block.lines.length === 1 ? 354 : 327) + i * 59, block.size, 1280)
    })
    ctx.fillStyle = ink
    ctx.fillRect(80, base - 100, 1280, 2)
    text(
      info.zh ? info.en : category(arts[0].cat, false),
      80,
      base - 36,
      46,
      510,
      'left',
      ink,
      serif,
      'italic 500',
    )
    text(arts[0].credit, 1360, base - 40, 30, 740, 'right', ink)
    return
  }
  text(info.zh ? '我的审美名片' : 'MY VISUAL TASTE', 1360, 111, 32, 600, 'right', secondary)
  ctx.letterSpacing = '0px'
  ctx.fillStyle = ink
  ctx.fillRect(80, 159, 1280, 2)
  if (info.zh) {
    text(info.cn, 74, 333, 130, 575, 'left', ink, serif)
    text(info.en, 1355, 332, 84, 680, 'right', ink, serif, 'italic 500')
  } else {
    text(info.en, 74, 334, 166, 1270, 'left', ink, serif, 'italic 500')
  }
  ctx.fillStyle = accent
  ctx.fillRect(81, 398, 56, 5)
  text(info.line, 165, 414, 42, 1188, 'left', secondary)
  if (layout === 'colors') colorPrint(ctx, h, info.palette)
  else {
    const boxes = frames(h, arts)
    boxes.forEach((box, i) => {
      printArtwork(ctx, images[i], arts[i], box, fit, dark ? '#303538' : '#e9e6dd')
    })
    const creators = [...new Set(arts.map((a) => a.credit))]
    text(creators.join('   /   '), 80, h - 262, 31, 1280, 'left', secondary)
  }
  info.palette.forEach((color, i) => {
    const width = 1280 / info.palette.length
    const x = 80 + i * width
    ctx.fillStyle = color
    ctx.fillRect(x, h - 212, width, 86)
    ctx.strokeStyle = dark ? '#ffffff42' : '#00000033'
    ctx.lineWidth = 2
    ctx.strokeRect(x + 1, h - 211, width - 2, 84)
    text(color.toUpperCase(), x + width / 2, h - 67, 32, width - 12, 'center', ink)
  })
}

export async function loadCardImages(layout: CardLayout, selection: Art[]) {
  const loaded = visiblePicks(layout, selection).map(async (a) => {
    const image = new Image()
    image.src = path(a)
    await image.decode()
    return image
  })
  const [images] = await Promise.all([
    Promise.all(loaded),
    loadType(),
    document.fonts?.load('italic 500 140px ' + serif).catch(() => undefined),
  ])
  return images
}

// Encode before the click so the native share sheet can open synchronously
// from a user gesture. Unsupported browsers retain the regular PNG download.
export function encodedPNG(canvas: HTMLCanvasElement) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
}

export async function shareablePNG(canvas: HTMLCanvasElement, format: CardFormat, encoded?: Blob) {
  if (
    typeof navigator === 'undefined' ||
    !navigator.canShare ||
    !navigator.share ||
    typeof File === 'undefined'
  )
    return
  try {
    const blob = encoded ?? (await encodedPNG(canvas))
    if (!blob) return
    const file = new File([blob], 'TasteDNA-' + format + '.png', { type: 'image/png' })
    if (navigator.canShare({ files: [file] })) return file
  } catch {
    // A permissions policy or file-type restriction can disable file sharing.
  }
}
