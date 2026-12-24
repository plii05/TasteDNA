import { path } from './gallery'
import { mark } from './mark'
import { commonStyles, monthName, shiftText, type YearReview } from './retrospect'

const ink = '#1d1d1b',
  paper = '#faf9f6',
  muted = '#66655f'
const sans = '"DM Sans Variable", "Noto Sans CJK SC", sans-serif'
const serif = '"Cormorant Garamond", "Noto Serif CJK SC", serif'

export async function yearPoster(report: YearReview, zh: boolean) {
  const photos = await Promise.all(
    report.works.slice(0, 3).map(async (art) => {
      const image = new Image()
      image.src = path(art)
      await image.decode()
      return image
    }),
  )
  await Promise.allSettled([
    document.fonts.load('500 144px ' + serif),
    document.fonts.load('500 32px ' + sans),
  ])
  const canvas = document.createElement('canvas')
  canvas.width = 1440
  canvas.height = 1920
  const c = canvas.getContext('2d')
  if (!c || !photos.length) throw new Error('No canvas or artwork')
  const t = (cn: string, en: string) => (zh ? cn : en)
  const text = (
    label: string,
    x: number,
    y: number,
    size: number,
    color = ink,
    limit = 1296,
    family = sans,
  ) => {
    c.fillStyle = color
    c.font = '500 ' + size + 'px ' + family
    c.fillText(label, x, y, limit)
  }
  c.fillStyle = paper
  c.fillRect(0, 0, 1440, 1920)
  c.save()
  c.translate(103, 97)
  c.rotate((mark.angle * Math.PI) / 180)
  c.scale(64 / 48, 64 / 48)
  c.translate(-24, -24)
  c.strokeStyle = mark.red
  c.lineWidth = mark.weight
  c.lineCap = 'round'
  c.stroke(new Path2D(mark.path))
  c.restore()
  text('TasteDNA', 151, 114, 47)
  c.textAlign = 'right'
  text('YEAR IN COLOR   /   ' + report.year, 1368, 110, 28)
  c.textAlign = 'left'
  c.fillRect(72, 156, 1296, 2)

  const top = commonStyles(report, zh)
  const headline = top.labels.length === 1 ? top.labels[0] : t('我的年度色彩', 'My year in color')
  text(headline, 72, 299, zh ? 108 : 134, ink, 1296, serif)
  const leader =
    top.labels.length === 1
      ? t(
          '出现于 ' + top.count + ' 条记录',
          'In ' + top.count + (top.count === 1 ? ' entry' : ' entries'),
        )
      : t(top.labels.length + ' 种风格并列', top.labels.length + ' styles tied')
  text(
    leader +
      '   /   ' +
      report.coverage +
      t(' 个月有记录', ' of 12 months') +
      '   /   ' +
      report.works.length +
      t(' 张作品', report.works.length === 1 ? ' image' : ' images'),
    74,
    369,
    32,
    muted,
  )
  // Give a single image space for its sampled colors instead of cropping into a banner.
  const soloWidth = Math.min(
    936,
    Math.max(392, Math.round((522 * photos[0].naturalWidth) / photos[0].naturalHeight)),
  )
  const widths = photos.length === 1 ? [soloWidth] : photos.length === 2 ? [686, 594] : [516, 354, 394]
  let x = 72
  photos.forEach((image, i) => {
    const w = widths[i],
      h = 522
    const factor = Math.min(image.naturalWidth / w, image.naturalHeight / h)
    c.drawImage(
      image,
      (image.naturalWidth - w * factor) / 2,
      (image.naturalHeight - h * factor) / 2,
      w * factor,
      h * factor,
      x,
      421,
      w,
      h,
    )
    x += w + 16
  })
  if (photos.length === 1) {
    const colors = report.works[0].palette
    const h = (522 + 8) / colors.length
    colors.forEach((color, j) => {
      c.fillStyle = color
      c.fillRect(x, 421 + j * h, 1368 - x - 148, h - 8)
      text(color.toUpperCase(), 1236, 421 + (j + 0.5) * h + 5, 26, muted, 132)
    })
  }
  text(t('月度色卡', 'Monthly palettes'), 72, 1038, 38)
  c.textAlign = 'right'
  text(t('空白月份没有记录', 'Blank months have no entries'), 1368, 1035, 26, muted)
  c.textAlign = 'left'
  report.months.forEach((month, i) => {
    const left = 72 + (i % 4) * 330,
      top = 1115 + Math.floor(i / 4) * 160
    text(monthName(i, zh), left, top, 30, month ? ink : muted)
    if (!month) {
      c.fillStyle = '#ecebe7'
      c.fillRect(left, top + 20, 306, 76)
      return
    }
    c.textAlign = 'right'
    text(month.count + t(' 条', month.count === 1 ? ' entry' : ' entries'), left + 290, top, 24, muted)
    c.textAlign = 'left'
    const step = 306 / month.colors.length
    month.colors.forEach((color, j) => {
      c.fillStyle = color
      c.fillRect(left + Math.floor(step * j), top + 20, Math.ceil(step), 76)
    })
  })
  c.fillStyle = ink
  c.fillRect(72, 1615, 1296, 2)
  const date = (time: number) =>
    new Date(time).toLocaleDateString(zh ? 'zh-CN' : 'en-GB', { month: 'short', day: 'numeric' })
  const range =
    date(report.first.at) +
    (date(report.last.at) === date(report.first.at) ? '' : ' – ' + date(report.last.at))
  text(
    range +
      '    /    ' +
      report.count +
      t(' 条已保存记录', report.count === 1 ? ' saved entry' : ' saved entries'),
    72,
    1684,
    29,
    muted,
  )
  text(shiftText(report, zh), 72, 1760, 46)
  text(
    report.differentScopes
      ? t(
          '首尾测试的领域不同，分数可能受选题影响。',
          'The first and last tests cover different categories.',
        )
      : t(
          '仅统计保留的有日期记录。每个月的作品分别去重取色。',
          'Dated records only. Each image counts once per monthly palette.',
        ),
    72,
    1840,
    26,
    muted,
  )
  return canvas
}
