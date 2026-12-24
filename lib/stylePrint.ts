import { mark } from './mark'
import { shares, type InsightSignals } from './insightSignals'
import type { StyleIdentity } from './styleIdentity'

export type Motif = 'tide' | 'bloom'
export type Stock = 'ivory' | 'ink'
export type PrintData = {
  name: string
  subtitle: string
  words: string[]
  zh: boolean
  guest: boolean
  colors: string[]
  portions: number[]
  axes: number[]
}
// Explicit allowlist. Neither the renderer nor the clipboard needs photo IDs,
// collection names, source URLs, or even the size of a private album.
export function printData(
  s: InsightSignals,
  identity: StyleIdentity,
  zh: boolean,
  guest: boolean,
): PrintData {
  return {
    name: identity.name,
    subtitle: zh ? identity.english : '',
    words: identity.keywords.slice(0, 4),
    zh,
    guest,
    colors: s.palette.map((p) => p.hex),
    portions: shares(s.palette),
    axes: s.axes.slice(0, 5),
  }
}
export function caption(p: PrintData) {
  return [
    'TasteDNA · ' +
      (p.guest
        ? p.zh
          ? '公开样片示例'
          : 'Public sample'
        : p.zh
          ? '个人风格档案'
          : 'Style profile'),
    [p.name, p.subtitle].filter(Boolean).join('  /  '),
    p.words.map((w) => '#' + w.replaceAll(' ', '')).join('  '),
    p.colors.join('  '),
  ].join('\n')
}

const paper = '#f9f6ed',
  black = '#171918',
  tau = Math.PI * 2
type Context = CanvasRenderingContext2D
function dice(p: PrintData) {
  let state = 314159
  for (const n of [
    ...p.colors.map((h) => Number.parseInt(h.slice(1), 16)),
    ...p.portions,
    ...p.axes,
  ])
    state = (Math.imul(31, state) + n) | 0
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) | 0) >>> 0) / 4294967296
}
function mix(a: string, b: string, ratio: number) {
  return (
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(
          parseInt(a.slice(i, i + 2), 16) * (1 - ratio) + parseInt(b.slice(i, i + 2), 16) * ratio,
        )
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
const rgb = (v: string) => [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16))
const light = (v: string) => {
  const [r, g, b] = rgb(v)
  return (r * 0.3 + g * 0.59 + b * 0.11) / 255
}
const chroma = (v: string) => Math.max(...rgb(v)) - Math.min(...rgb(v))
function inks(p: PrintData) {
  const sorted = p.colors.slice().sort((a, b) => light(a) - light(b))
  const tone = p.colors[0] ?? '#888888',
    dark = sorted[0] ?? tone,
    bright = sorted.at(-1) ?? tone
  const vivid = p.colors.slice().sort((a, b) => chroma(b) - chroma(a))[0] ?? tone
  return {
    tone,
    dark: mix(dark, black, light(dark) > 0.42 ? 0.72 : 0.17),
    sky: mix(bright, paper, 0.6),
    accent: chroma(vivid) > 34 && light(vivid) < 0.75 ? vivid : mix(tone, black, 0.53),
  }
}
function dot(c: Context, x: number, y: number, r: number, fill: string) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = fill
  c.fill()
}
function tide(c: Context, p: PrintData, random: () => number) {
  const { tone, dark, sky, accent } = inks(p)
  const [sat, warm, value, detail, sym] = p.axes
  const horizon = 494 + value * 0.94,
    cx = (random() > 0.5 ? 390 : 810) + (random() - 0.5) * (100 - sym)
  const cy = 238 + (100 - value) * 0.92,
    r = 116 + sat * 0.58
  c.fillStyle = sky
  c.fillRect(0, 0, 1200, 800)
  // A woodcut sky. Scattered wisps, fine orbits and a flat disc are laid down
  // before the ridges so their edges mask the sun naturally.
  for (let i = 0; i < 310; i++) {
    c.globalAlpha = 0.045 + random() * 0.14
    c.fillStyle = i % 3 === 0 ? paper : tone
    c.fillRect(random() * 1400 - 200, random() * horizon, 30 + random() * 245, 1 + random() * 2)
  }
  c.globalAlpha = 1
  c.strokeStyle = mix(sky, accent, 0.37)
  c.lineWidth = 1.35
  for (const off of [13, 22, 57]) {
    c.beginPath()
    c.arc(cx, cy, r + off, 0, tau)
    c.stroke()
  }
  dot(c, cx, cy, r, accent)
  c.save()
  c.clip()
  for (let i = 0; i < 32; i++) {
    c.fillStyle = mix(accent, sky, 0.08 + random() * 0.23)
    c.fillRect(cx - r, cy + r * 0.1 + i * 4.6, 2 * r, random() * 2.2)
  }
  c.restore()
  const phase = random() * tau,
    bend = cx < 600 ? 1 : -1
  const layers = [
    mix(sky, tone, 0.45),
    mix(sky, tone, 0.8),
    mix(tone, dark, 0.23),
    mix(tone, dark, 0.61),
    dark,
  ]
  for (let j = 0; j < layers.length; j++) {
    const a = random() * 5,
      b = random() * 5,
      pts: number[] = []
    for (let x = -2; x <= 1202; x += 2) {
      const t = ((x - cx) / 1200) * bend
      const wave =
        Math.sin(t * 5 + phase + j * 1.67) * (38 + j * 6) +
        Math.cos(t * 13 + a) * 25 +
        Math.sin(t * 27 + b) * 11
      const rough =
        (Math.sin(x * 0.093 + phase) + Math.sin(x * 0.055 + b) * 2 + random() * 2) *
        (1 + detail / 65)
      pts.push(
        Math.min(
          horizon + 1,
          horizon - 116 + (j - 1) * 46 + wave - Math.abs(t) * (245 + warm * 0.75) + rough,
        ),
      )
    }
    c.beginPath()
    c.moveTo(0, horizon + 1)
    pts.forEach((y, i) => c.lineTo(i * 2 - 2, y))
    c.lineTo(1202, horizon + 1)
    c.closePath()
    c.fillStyle = layers[j]
    c.fill()
    c.save()
    c.clip()
    c.strokeStyle = sky
    c.lineWidth = 1
    c.globalAlpha = 0.15
    for (let k = 0; k < 25; k++) {
      c.beginPath()
      pts.forEach((y, i) => c.lineTo(i * 2 - 2, y + 8 * k + 15 * Math.sin(i * 0.009 + k * 0.11)))
      c.stroke()
    }
    c.restore()
  }
  c.fillStyle = mix(sky, tone, 0.55)
  c.fillRect(0, horizon, 1200, 800 - horizon)
  // Reflections become larger towards the viewer.
  for (let i = 0; i < 1900; i++) {
    const u = random(),
      x = random() * 1200
    c.fillStyle = i % 3 ? dark : paper
    c.globalAlpha = random() * 0.38
    c.fillRect(
      x - 20,
      horizon + u * (800 - horizon),
      random() * (20 + u * 94),
      0.55 + random() * u * 4,
    )
  }
  for (let i = 0; i < 214; i++) {
    const u = random()
    c.globalAlpha = 0.4 + random() * 0.55
    c.fillStyle = i % 4 ? accent : paper
    c.fillRect(
      cx + (random() - 0.5) * (r * 1.55 + u * 116) - 16,
      horizon + u * (800 - horizon),
      random() * (26 + 46 * u),
      1 + u * 3,
    )
  }
  c.globalAlpha = 1
  for (const sign of [-1, 1]) {
    c.save()
    if (sign < 0) {
      c.translate(1200, 0)
      c.scale(-1, 1)
    }
    const far = sign * bend < 0,
      edge = far ? 805 : 290,
      rise = far ? 155 : 79
    c.fillStyle = far ? mix(dark, tone, 0.12) : dark
    c.beginPath()
    c.moveTo(0, 800)
    for (let x = 0; x <= edge; x += 2) {
      const u = x / edge
      c.lineTo(
        x,
        800 -
          rise * (1 - u) +
          Math.sin(u * 8 + phase) * 24 * (1 - u) -
          random() * (8 + 12 * (1 - u)),
      )
    }
    c.lineTo(edge, 800)
    c.fill()
    c.restore()
  }
  c.strokeStyle = dark
  c.lineCap = 'round'
  for (let i = 0; i < 5; i++) {
    const x = 1200 - cx + i * 43 - 108,
      y = 125 + (i - 2) ** 2 * 12 + random() * 29,
      size = 8 + random() * 11
    c.lineWidth = size * 0.18
    c.beginPath()
    c.moveTo(x - size, y - 4)
    c.quadraticCurveTo(x - 4, y - 6, x, y + 4)
    c.quadraticCurveTo(x + 4, y - 4, x + size, y - 7)
    c.stroke()
  }
}
function bloom(c: Context, p: PrintData, random: () => number) {
  const { tone, dark, sky, accent } = inks(p)
  c.fillStyle = dark
  c.fillRect(0, 0, 1200, 800)
  const petals = 7 + Math.round(p.axes[3] / 18)
  const flower = (x: number, y: number, r: number, n: number, ink: string) => {
    c.save()
    c.translate(x, y)
    c.rotate(random() * tau)
    const angle = tau / n,
      width = (0.8 + p.axes[4] / 170) * angle
    for (let i = 0; i < n; i++) {
      c.rotate(angle)
      const length = r * (0.84 + 0.16 * random())
      for (let j = 0; j <= 49; j++) {
        const k = j / 49,
          a = length * (1 - 0.68 * k),
          b = a * width * (1 - 0.96 * k)
        c.beginPath()
        c.moveTo(0, 0)
        c.bezierCurveTo(a * 0.29, -b * 0.44, a * 0.87, -b * 0.82, a, -b * 0.11)
        c.bezierCurveTo(a * 0.95, b * 0.66, a * 0.58, b * 0.62, 0, 0)
        c.strokeStyle = ink
        c.lineWidth = j === 0 ? 2 : 1.25
        c.stroke()
      }
    }
    dot(c, 0, 0, r * 0.149, ink)
    for (let i = 0; i < 230; i++) {
      const a = i * 2.39996,
        dist = Math.sqrt(i / 230) * r * 0.14
      dot(c, Math.cos(a) * dist, Math.sin(a) * dist, r * 0.0059, dark)
    }
    c.restore()
  }
  flower(1090, 633, 401, petals + 3, mix(sky, tone, 0.47))
  flower(1007, 105, 200, petals - 1, mix(accent, sky, 0.44))
  flower(338, 351, 492, petals, sky)
}
export function drawPrint(c: Context, p: PrintData, m: Motif) {
  const random = dice(p)
  c.save()
  c.scale(c.canvas.width / 1200, c.canvas.height / 800)
  if (m === 'tide') tide(c, p, random)
  else bloom(c, p, random)
  c.restore()
  const grain = c.getImageData(0, 0, c.canvas.width, c.canvas.height)
  for (let i = 0; i < grain.data.length; i += 4) {
    const v = (random() + random() - 1) * 32
    for (let j = 0; j < 3; j++) grain.data[i + j] += v
  }
  c.putImageData(grain, 0, 0)
}
const sans = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif'
const serif = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'
export function renderCard(c: Context, p: PrintData, art: HTMLCanvasElement, stock: Stock) {
  const ink = stock === 'ink' ? paper : black,
    base = stock === 'ink' ? black : paper
  const muted = mix(ink, base, 0.27)
  c.fillStyle = base
  c.fillRect(0, 0, 1080, 1440)
  function type(
    str: string,
    x: number,
    y: number,
    size: number,
    max: number,
    font = sans,
    weight = '500',
    color = ink,
    align: CanvasTextAlign = 'left',
  ) {
    c.textAlign = align
    c.fillStyle = color
    c.font = weight + ' ' + size + 'px ' + font
    const width = c.measureText(str).width
    if (width > max) c.font = weight + ' ' + Math.floor((size * max) / width) + 'px ' + font
    c.fillText(str, x, y, max)
  }
  c.save()
  c.translate(61, 49)
  c.scale(1.38, 1.38)
  c.translate(24, 24)
  c.rotate((mark.angle * tau) / 360)
  c.translate(-24, -24)
  c.strokeStyle = stock === 'ink' ? mark.night : mark.red
  c.lineWidth = mark.weight
  c.lineCap = 'round'
  c.stroke(new Path2D(mark.path))
  c.restore()
  type('TasteDNA', 141, 100, 46, 320, sans, '700')
  type(
    p.guest ? (p.zh ? '公开样片示例' : 'PUBLIC SAMPLE') : p.zh ? '个人风格档案' : 'STYLE PROFILE',
    1018,
    97,
    32,
    506,
    sans,
    '500',
    ink,
    'right',
  )
  c.drawImage(art, 60, 150, 960, 640)
  type(p.name, 58, p.zh ? 949 : 967, p.zh ? 127 : 113, 960, serif)
  if (p.subtitle) type(p.subtitle, 61, 1034, 70, 956, serif, 'italic 500', muted)
  const line = mix(ink, base, 0.62)
  c.fillStyle = line
  c.fillRect(60, 1084, 960, 2)
  const words = p.words.join('   ·   ')
  if (!p.zh && words.length > 49) {
    for (let i = 0; i < 2; i++)
      type(p.words.slice(i * 2, i * 2 + 2).join('   ·   '), 60, 1143 + i * 49, 40, 956)
  } else type(words, 60, 1175, 42, 960)
  const width = 960 / p.colors.length
  p.colors.forEach((hex, i) => {
    c.fillStyle = hex
    c.fillRect(60 + width * i, 1246, width, 78)
    c.strokeStyle = line
    c.lineWidth = 1
    c.strokeRect(60 + width * i + 0.5, 1246.5, width - 1, 77)
    type(hex, 60 + width * (i + 0.5), 1377, 30, width - 4, sans, '500', muted, 'center')
  })
}
