import { mark } from './mark'
import type { InsightSignals } from './insightSignals'
import { axisNames } from './photoInsights'
import { styleIdentity } from './styleIdentity'
import { drawPrint, printData } from './stylePrint'

export type PairPrint = { zh: boolean; guest: boolean; a: InsightSignals; b: InsightSignals }

const ink = '#171918'
const paper = '#f9f6ed'
const accent = '#b5351a'
const muted = '#585952'
const rule = '#c8c6ba'
const sans = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif'
const serif = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'
const left = 66
const right = 1134
const panel = 516

// A and B are selected groups. Neither their order nor the difference implies
// that time passed. Titles, dates and photo-level evidence stay off the print.
export function drawPair(canvas: HTMLCanvasElement, { zh, guest, a, b }: PairPrint): void {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const profiles = [a, b].map((group) => {
    const identity = styleIdentity(group, zh)
    if (!identity || group.palette.length > 5) throw new Error('Two valid profiles required')
    return { ...printData(group, identity, zh, guest), count: group.count }
  })
  canvas.width = 1200
  canvas.height = 1680
  const c = canvas.getContext('2d')
  if (!c) throw new Error('Canvas unavailable')
  const text = (
    line: string | number,
    x: number,
    y: number,
    size: number,
    width: number,
    color = ink,
    align: CanvasTextAlign = 'left',
    face = sans,
    weight = '500',
  ) => {
    const words = String(line)
    c.textAlign = align
    c.fillStyle = color
    c.font = weight + ' ' + size + 'px ' + face
    const measured = c.measureText(words).width
    if (measured > width)
      c.font = weight + ' ' + Math.floor((size * width) / measured) + 'px ' + face
    c.fillText(words, x, y, width)
  }
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  const disc = (x: number, y: number, radius: number, color: string) => {
    c.beginPath()
    c.arc(x, y, radius, 0, Math.PI * 2)
    c.fillStyle = color
    c.fill()
  }
  const labels = axisNames(zh)
  const diffs = a.axes.map((value, index) => b.axes[index] - value)
  const gap = Math.max(...diffs.map(Math.abs))
  const trait = labels[diffs.findIndex((n) => Math.abs(n) === gap)]
  const highlight = gap
    ? t(
        trait + '相差 ' + gap + ' 个百分位点',
        trait + ' differs by ' + gap + (gap === 1 ? ' percentile point' : ' percentile points'),
      )
    : t('五项平均百分位相同', 'All five average percentiles match')

  rect(0, 0, 1200, 1680, paper)
  c.save()
  c.translate(left + 29, 75)
  c.rotate((mark.angle * Math.PI) / 180)
  c.scale(58 / 48, 58 / 48)
  c.translate(-24, -24)
  c.lineCap = 'round'
  c.lineWidth = mark.weight
  c.strokeStyle = mark.red
  c.stroke(new Path2D(mark.path))
  c.restore()
  text('TasteDNA', left + 75, 90, 45, 330, ink, 'left', sans, '700')
  text(
    guest ? t('公开样片示例', 'PUBLIC SAMPLES') : t('个人选图', 'MY SELECTIONS'),
    right,
    87,
    31,
    490,
    guest ? accent : muted,
    'right',
  )
  rect(left, 126, right - left, 2, ink)
  text(t('风格对照', 'Style comparison'), left - 2, 217, zh ? 78 : 83, 538, ink, 'left', serif)
  text(highlight, right, 209, 32, 498, muted, 'right')

  // Reuse a single offscreen surface for the two synthetic illustrations.
  const art = canvas.ownerDocument.createElement('canvas')
  try {
    art.width = 1032
    art.height = 688
    const context = art.getContext('2d')
    if (!context) throw new Error('Canvas unavailable')
    profiles.forEach((profile, i) => {
      const x = i ? right - panel : left
      const tone = i ? accent : ink
      disc(x + 26, 293, 26, tone)
      text(i ? 'B' : 'A', x + 26, 304, 31, 36, paper, 'center', sans, '700')
      text(profile.name, x + 70, 314, zh ? 58 : 60, panel - 76, ink, 'left', serif)
      const byline = profile.subtitle || profile.words.slice(0, 2).join(' · ')
      text(byline, x, 365, 38, 360, muted, 'left', serif, 'italic 500')
      const n = profile.count
      text(n + t(' 张', n === 1 ? ' photo' : ' photos'), x + panel, 364, 28, 138, muted, 'right')
      drawPrint(context, profile, 'tide')
      c.drawImage(art, x, 392, panel, 344)

      const step = (panel + 6) / profile.colors.length
      profile.colors.forEach((hex, j) => {
        const start = x + j * step
        rect(start, 750, step - 6, 44, hex)
        c.strokeStyle = '#1719182e'
        c.lineWidth = 1
        c.strokeRect(start + 0.5, 750.5, step - 7, 43)
        text(profile.portions[j] + '%', start + (step - 6) / 2, 838, 29, step - 9, muted, 'center')
      })
    })
  } finally {
    art.width = art.height = 0
  }

  rect(left, 878, right - left, 2, rule)
  text(t('画面特征', 'Visual traits'), left, 952, zh ? 48 : 61, 365, ink, 'left', serif)
  text(t('馆藏平均百分位', 'Average gallery percentiles'), right, 949, 30, 518, muted, 'right')
  const start = 322
  const span = 439
  const position = (n: number) => start + (n * span) / 100
  for (const tick of [0, 50, 100]) text(tick, position(tick), 1021, 28, 72, muted, 'center')
  text('A', 853, 1021, 32, 74, ink, 'center', sans, '700')
  text('B', 960, 1021, 32, 74, accent, 'center', sans, '700')
  text('B − A', right, 1021, 30, 114, muted, 'right')
  for (const [i, label] of labels.entries()) {
    const y = 1080 + 85 * i
    const first = a.axes[i]
    const second = b.axes[i]
    const delta = diffs[i]
    const x = position(first),
      z = position(second)
    text(label, left, y + 12, 34, 229)
    rect(start, y - 2, span, 4, rule)
    rect(position(50) - 1, y - 10, 2, 20, muted)
    rect(Math.min(x, z), y - 3, Math.abs(x - z), 6, accent)
    // A filled dot inside B's ring still shows both groups at exactly equal ranks.
    disc(z, y, 17, accent)
    disc(z, y, 12, paper)
    disc(x, y, 9, ink)
    text(first, 853, y + 12, 36, 88, ink, 'center')
    text(second, 960, y + 12, 36, 88, accent, 'center')
    text((delta > 0 ? '+' : '') + delta, right, y + 12, 36, 115, ink, 'right', sans, '700')
  }

  rect(left, 1486, right - left, 2, ink)
  text(
    t(
      '百分位表示特征在馆藏中的相对位置，不评价照片好坏。',
      'Percentiles describe traits relative to the gallery. They do not rate quality.',
    ),
    left,
    1551,
    30,
    right - left,
    muted,
  )
  const small = Math.min(a.count, b.count) < 5
  text(
    small
      ? t(
          '选图较少，单张照片可能明显影响结果。',
          'Small sample. A single image may shift the results.',
        )
      : t(
          '每张照片等权。差值按 B 组减 A 组计算。',
          'Each photo has equal weight. Differences use B minus A.',
        ),
    left,
    1615,
    28,
    838,
    muted,
  )
  text('TasteDNA', right, 1615, 32, 181, ink, 'right', sans, '700')
}
