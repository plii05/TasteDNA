import { loadType } from './coverArt'
import { mark } from './mark'
import type { PulseSummary } from './pulseStats'
import { dateShift } from './pulseTypes'
import { encodedPNG } from './shareCard'

export type PulseCard = { zh: boolean; stats: PulseSummary; source: 'mine' | 'group' | 'demo' }
const ink = '#201f1b',
  muted = '#625d53',
  warm = '#b63d20',
  teal = '#296658',
  paper = '#fbf7ed',
  rule = '#d6d0c4'
const sans = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif'
const serif = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'
const n = (v: number) => v.toLocaleString('en-US')
const date = (iso: string) => iso.slice(5).replace('-', '/')
const rate = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1) + '%' : '—')

// Rebuild only the display data. The renderer has no use for feedback or visitor identifiers.
export function pulseFigures({ stats, source, zh }: PulseCard) {
  const { totals, from, to, span } = stats
  const t = (cn: string, en: string) => (zh ? cn : en)
  const minimum = source === 'group' ? 5 : 1
  if (
    !['group', 'mine', 'demo'].includes(source) ||
    totals.people < minimum ||
    !Number.isSafeInteger(span) ||
    span < 1 ||
    span > 90 ||
    dateShift(to, 1 - span) !== from ||
    dateShift(to, 0) !== to
  )
    throw Error('Invalid report')
  const label =
    source === 'demo'
      ? t('模拟数据', 'SIMULATED DATA')
      : source === 'group'
        ? t('参与者汇总', 'OPT-IN COHORT')
        : t('本机记录', 'THIS BROWSER')
  const summary = [
    [t('活跃访客', 'Visitors'), n(totals.people), t('按浏览器去重', 'Unique browsers')],
    [
      t('有效曝光', 'Exposures'),
      n(totals.views),
      n(totals.exposed) + t(' 位看到推荐', ' saw a work'),
    ],
    [
      t('点击率', 'Click rate'),
      rate(totals.opens, totals.views),
      n(totals.opens) + t(' 次打开', ' opens'),
    ],
    [
      t('收藏率', 'Save rate'),
      rate(totals.saves, totals.views),
      n(totals.saves) + t(' 次收藏', ' saves'),
    ],
  ]
  // Suppressed or unavailable dates are not observations. Preserve interior gaps.
  const rows = new Map(stats.trend.filter((r) => r.people >= minimum).map((r) => [r.date, r.views]))
  const calendar = Array.from({ length: span }, (_, i) => {
    const day = dateShift(from, i)
    return { day, views: rows.get(day) ?? null }
  })
  const seen = calendar.filter((d) => d.views !== null)
  const daily = seen.length
    ? calendar.slice(calendar.indexOf(seen[0]), calendar.indexOf(seen[seen.length - 1]) + 1)
    : []
  const peak = seen.reduce<(typeof calendar)[number] | null>(
    (best, d) => (!best || d.views! > best.views! ? d : best),
    null,
  )
  const stages = [
    t('到访', 'Visitors'),
    t('看到推荐', 'Exposed'),
    t('打开作品', 'Opened'),
    t('打开后收藏', 'Saved after open'),
  ]
  const funnel = stats.funnel.map((count, i) => ({
    title: stages[i],
    count,
    share: count / totals.people,
    conversion: i ? rate(count, stats.funnel[i - 1]) : '—',
  }))
  const returns = [1, 7, 30].map((day) => {
    const cell = stats.retention.find((r) => r.day === day && r.eligible >= minimum)
    return {
      label:
        'D' +
        day +
        '  ·  ' +
        (day === 1 ? t('次日', 'Next day') : t('第 ' + day + ' 天', 'Day ' + day)),
      value: cell ? rate(cell.returned, cell.eligible) : '—',
      base: cell
        ? n(cell.returned) + ' / ' + n(cell.eligible) + t(' 位回访', ' returned')
        : source === 'group'
          ? t('到期样本不足', 'Too few eligible visitors')
          : t('暂无到期访客', 'No eligible visitors'),
    }
  })
  return {
    zh,
    source,
    from,
    to,
    span,
    label,
    summary,
    daily,
    reported: seen.length,
    peak,
    funnel,
    returns,
  }
}

function render(canvas: HTMLCanvasElement, data: ReturnType<typeof pulseFigures>) {
  canvas.width = 1200
  canvas.height = 1680
  const context = canvas.getContext('2d')
  if (!context) throw Error('No canvas')
  const c = context
  const { zh, source, summary, daily, reported, peak } = data
  const t = (cn: string, en: string) => (zh ? cn : en)
  function rect(x: number, y: number, w: number, h: number, color: string) {
    if (w <= 0 || h <= 0) return
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  function text(
    value: string,
    x: number,
    y: number,
    max: number,
    size: number,
    color = ink,
    right = false,
    face = sans,
    weight = 500,
  ) {
    c.fillStyle = color
    c.textAlign = right ? 'right' : 'left'
    c.font = weight + ' ' + size + 'px ' + face
    const width = c.measureText(value).width
    if (width > max)
      c.font = weight + ' ' + Math.max(22, Math.floor((size * max) / width)) + 'px ' + face
    c.fillText(value, x, y, max)
  }
  rect(0, 0, 1200, 1680, paper)
  c.save()
  c.translate(89, 72)
  c.rotate((mark.angle * Math.PI) / 180)
  c.scale(56 / 48, 56 / 48)
  c.translate(-24, -24)
  c.lineWidth = mark.weight
  c.lineCap = 'round'
  c.strokeStyle = mark.red
  c.stroke(new Path2D(mark.path))
  c.restore()
  text('TasteDNA', 133, 88, 335, 44, ink, false, sans, 700)
  text(data.label, 1140, 86, 600, 33, warm, true, sans, 700)
  rect(60, 121, 1080, 2, ink)
  text(t('推荐效果分析', 'Feed performance'), 58, 221, 650, 80, ink, false, serif)
  text(data.span + t(' 天 · 北京时间', ' days · UTC+8'), 1140, 176, 378, 27, muted, true)
  text(data.from + '  –  ' + data.to, 1140, 222, 410, 30, ink, true)
  rect(60, 266, 1080, 198, ink)
  summary.forEach(([title, value, note], i) => {
    const x = 90 + i * 270
    if (i) rect(x - 30, 300, 1, 130, '#605f56')
    text(title, x, 317, 212, 29, '#ede8da')
    text(value, x - 2, 391, 218, 64, paper, false, serif)
    text(note, x, 434, 212, 24, '#d9d3c8')
  })
  text(t('每日有效曝光', 'Daily exposures'), 60, 550, 530, 47, ink, false, serif)
  if (peak) {
    text(
      t('峰值  ', 'Peak  ') + n(peak.views!) + '   ·   ' + date(peak.day),
      1140,
      548,
      504,
      29,
      warm,
      true,
      sans,
      600,
    )
    const ceiling =
      peak.views! < 10
        ? Math.max(2, 2 * Math.ceil(peak.views! / 2))
        : 20 * Math.ceil(peak.views! / 20)
    const bottom = 808,
      height = 196,
      left = 160,
      available = 976
    for (const value of [0, ceiling / 2, ceiling]) {
      const y = bottom - (height * value) / ceiling
      text(n(value), 137, y + 9, 76, 25, muted, true)
      rect(left, y, available, 2, rule)
    }
    const step = available / daily.length
    const width = Math.min(60, step * 0.72)
    daily.forEach(({ views, day }, i) => {
      if (views === null) return
      const x = left + step * (i + 0.5) - width / 2
      const h = (height * views) / ceiling
      if (!views) rect(x, bottom - 3, width, 5, muted)
      else rect(x, bottom - h, width, h, peak.day === day ? mark.red : teal)
    })
    const labels =
      daily.length >= 7
        ? [0, Math.floor((daily.length - 1) / 2), daily.length - 1]
        : daily.length >= 2
          ? [0, daily.length - 1]
          : [0]
    labels.forEach((i) =>
      text(date(daily[i].day), left + step * (i + 0.5) - 35, 851, 80, 25, muted),
    )
    text(
      t('有记录的日期 ', 'Reported days  ') +
        reported +
        ' / ' +
        data.span +
        t('。空白为无可展示数据。', ' · Gaps have no reportable data.'),
      60,
      903,
      1080,
      26,
      muted,
    )
  } else {
    rect(60, 591, 1080, 248, '#efebe2')
    text(
      t('暂无达到展示人数的日期', 'No days meet the reporting threshold'),
      96,
      725,
      990,
      35,
      muted,
    )
  }
  rect(60, 940, 1080, 2, ink)
  text(t('推荐转化漏斗', 'Recommendation funnel'), 60, 1014, 655, 46, ink, false, serif)
  text(t('访客数', 'Visitors'), 928, 1011, 159, 26, muted, true)
  text(t('上一步转化率', 'Step rate'), 1140, 1011, 193, 26, muted, true)
  data.funnel.forEach(({ title, count, share, conversion }, i) => {
    const y = 1084 + i * 64
    text(title, 60, y, 233, 30)
    rect(312, y - 23, 464, 23, '#e6e0d4')
    rect(312, y - 23, 464 * share, 23, i === 3 ? mark.red : teal)
    text(n(count), 928, y, 132, 30, ink, true)
    text(conversion, 1140, y, 171, 30, i === 3 ? warm : ink, true)
  })
  text(
    t(
      '直接收藏计入收藏率。漏斗末步只计打开同一作品后再收藏的访客。',
      'Direct saves count toward the save rate. The final step requires an open first.',
    ),
    60,
    1333,
    1080,
    26,
    muted,
  )
  rect(60, 1372, 1080, 2, ink)
  text(t('按日留存', 'Retention'), 60, 1440, 385, 43, ink, false, serif)
  text(
    t('仅统计目标日已完整结束的新访客', 'Only new visitors with a complete target day'),
    1140,
    1438,
    676,
    26,
    muted,
    true,
  )
  data.returns.forEach(({ label, value, base }, i) => {
    const x = 60 + i * 370
    if (i) rect(x - 22, 1475, 2, 99, rule)
    text(label, x, 1501, 310, 26, ink)
    text(value, x, 1569, 160, 54, teal, false, serif)
    text(base, x + 329, 1566, 158, 23, muted, true)
  })
  rect(60, 1606, 1080, 1, rule)
  const note =
    source === 'demo'
      ? t(
          '模拟样本，仅演示计算方法，不代表线上表现。',
          'Simulated figures illustrate the method only. No live results.',
        )
      : source === 'group'
        ? t(
            '仅含主动参与者。少于 5 人的日期和留存分母已隐藏。',
            'Opt-in sample only. Days and retention bases below five are hidden.',
          )
        : t('仅含当前浏览器的本机记录。', 'Includes this browser only.')
  text(note, 60, 1650, 1080, 26, source === 'demo' ? warm : muted)
}

export async function pulsePNG(card: PulseCard) {
  const data = pulseFigures(card)
  await loadType()
  const canvas = document.createElement('canvas')
  try {
    render(canvas, data)
    const file = await encodedPNG(canvas)
    if (!file?.size) throw Error('Empty PNG')
    return file
  } finally {
    canvas.width = canvas.height = 0
  }
}
