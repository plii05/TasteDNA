import type { Art, Vote } from './engine'
import { axes, style, profileWords } from './gallery'
import { collage, boardColors } from './poster'
import { pdfBlob } from './pdf'
import { auditSession, axisEvidence } from './evidence'

import { traitCopy, type SelectionReport } from './tasteReport'

export type ReportNotes = { report: SelectionReport; focus: number; recent: string }

export async function profilePDF(
  shots: Art[],
  positive: Art[],
  target: number[],
  votes: Vote[],
  zh: boolean,
  notes?: ReportNotes,
) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const labels = axes(zh)
  const [name, cn] = style(target)
  const colors = boardColors(positive)
  const words = profileWords(target, zh)
  const cover = await collage(
    shots.slice(0, 6),
    name,
    colors,
    (zh ? cn + '   ·   ' : '') + words.join('   /   '),
    'editorial',
    true,
  )
  const sheet = document.createElement('canvas')
  sheet.width = 1440
  sheet.height = 1920
  const ctx = sheet.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  const sans = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC",sans-serif'
  const title = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'
  const ink = '#1d1d1b',
    muted = '#67635f'
  const text = (
    s: string,
    x: number,
    y: number,
    size: number,
    align: CanvasTextAlign = 'left',
    color = ink,
    max = 1270,
    font = sans,
  ) => {
    ctx.fillStyle = color
    ctx.font = '500 ' + size + 'px ' + font
    ctx.textAlign = align
    ctx.fillText(s, x, y, max)
  }
  ctx.fillStyle = '#faf9f6'
  ctx.fillRect(0, 0, 1440, 1920)
  text('TasteDNA', 72, 116, 48)
  text('VISUAL TRAITS     /     02', 1368, 111, 26, 'right')
  ctx.fillRect(72, 156, 1296, 2)
  text(t('你的八项偏好', 'Your visual traits'), 72, 288, 88, 'left', ink, 1296, title)
  const valid = votes.filter((v) => v.choice !== 'skip').length
  const audit = auditSession(votes)
  text(
    t(
      '有效选择 ' + valid + ' 组   ·   喜欢的作品 ' + positive.length + ' 张',
      'Rated pairs   ' + valid + '    /    Distinct images   ' + positive.length,
    ),
    74,
    365,
    34,
    'left',
    muted,
  )
  text(t('当前指数', 'Current'), 1010, 486, 29, 'right', muted)
  text(t('测试重算范围', 'Test refit range'), 1368, 486, 29, 'right', muted)
  target.forEach((v, i) => {
    const { range } = axisEvidence(audit, i)
    const y = 568 + i * 128
    text(labels[i][0], 74, y, 35, 'left', ink, 180)
    text(labels[i][1], 875, y, 35, 'right', ink, 195)
    ctx.fillStyle = '#dad7d1'
    ctx.fillRect(270, y - 15, 400, 5)
    ctx.fillStyle = '#e2472a'
    ctx.beginPath()
    ctx.arc(270 + 400 * v, y - 13, 13, 0, Math.PI * 2)
    ctx.fill()
    text(String(Math.round(100 * v)), 1010, y, 39, 'right')
    text(
      range ? range.min + ' – ' + range.max : t('样本不足', 'Too few pairs'),
      1368,
      y,
      31,
      'right',
      muted,
    )
  })
  ctx.fillStyle = '#dad7d1'
  ctx.fillRect(72, 1550, 1296, 2)
  text(
    t(
      '数值越高越靠近右侧特征。当前指数包含收藏和隐藏反馈。',
      'Higher scores lean right. Current scores include saves and hidden photos.',
    ),
    74,
    1645,
    31,
    'left',
    ink,
  )
  text(
    t(
      '重算范围仅用测试选择，每次移除一组图对，观察结果的变化。',
      'Refit ranges omit one distinct pair at a time, using test answers alone.',
    ),
    74,
    1713,
    31,
    'left',
    ink,
  )
  text(
    t(
      '视觉偏好会变化。结果只描述本次记录，不用于心理诊断。',
      'These are visual preferences for this set of choices, not a psychological assessment.',
    ),
    74,
    1793,
    28,
    'left',
    muted,
  )
  const pages = [cover, sheet]
  if (notes) pages.push(comparisonPage(notes, zh))
  return pdfBlob(pages)
}

// Use the actual open report and selected trait. Do not re-fit a model or use
// the currently displayed recommendations as additional preference samples.
export function comparisonPage({ report, focus, recent }: ReportNotes, zh: boolean) {
  const sheet = document.createElement('canvas')
  sheet.width = 1440
  sheet.height = 1920
  const c = sheet.getContext('2d')
  if (!c) throw new Error('Canvas unavailable')
  const t = (cn: string, en: string) => (zh ? cn : en)
  const paper = '#faf9f6',
    ink = '#1d1d1b',
    soft = '#e0ded7',
    accent = '#b93823',
    muted = '#63615c'
  const sans = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC",sans-serif'
  const serif = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'
  function rect(x: number, y: number, w: number, h: number, color: string) {
    c!.fillStyle = color
    c!.fillRect(x, y, w, h)
  }
  function line(
    text: string,
    x: number,
    y: number,
    size: number,
    color = ink,
    max = 1296,
    align: CanvasTextAlign = 'left',
    family = sans,
  ) {
    c!.fillStyle = color
    c!.textAlign = align
    c!.font = '500 ' + size + 'px ' + family
    c!.fillText(text, x, y, max)
  }
  function paragraph(text: string, y: number) {
    c!.font = '500 31px ' + sans
    let row = ''
    for (const word of zh ? [...text] : text.split(/(?<=\s)/)) {
      if (row && c!.measureText(row + word).width > 1294) {
        line(row.trim(), 72, y, 31, muted)
        row = ''
        y += 46
      }
      row += word
    }
    line(row.trim(), 72, y, 31, muted)
  }
  rect(0, 0, 1440, 1920, paper)
  line('TasteDNA', 72, 116, 48)
  line('SELECTION STUDY     /     03', 1368, 111, 26, ink, 650, 'right')
  rect(72, 156, 1296, 2, ink)
  line(
    t('你选的作品有何不同？', 'What sets your picks apart?'),
    72,
    279,
    85,
    ink,
    1296,
    'left',
    serif,
  )
  const small = report.works.length < 5
  paragraph(
    t(
      '参照值按你的选图比例，对各领域的图库均值加权。' +
        (small ? '选图不足 5 张，请谨慎解读。' : '数值越高，越靠近右侧特征。'),
      'The reference follows your mix of categories. ' +
        (small
          ? 'Fewer than five picks. Interpret with care.'
          : 'Higher scores lean toward the right label.'),
    ),
    350,
  )
  line(t('维度', 'Trait'), 72, 479, 28, muted)
  line(t('低分与高分方向', 'Low and high ends'), 492, 479, 28, muted)
  line(t('选图', 'Picks'), 1025, 479, 28, accent, 155, 'right')
  line(t('参照', 'Reference'), 1208, 479, 28, muted, 168, 'right')
  line(t('分差', 'Gap'), 1368, 479, 28, muted, 130, 'right')
  report.rows.forEach((r, k) => {
    const y = 560 + 96 * k
    const copy = traitCopy(r, zh)
    rect(72, y - 51, 1296, 2, soft)
    line(copy.metric, 72, y, 32, r.i === focus ? accent : ink, 215)
    line(copy.labels.join('  /  '), 492, y, 28, ink, 408)
    const a = 310 + r.selected * 1.35,
      b = 310 + r.reference * 1.35
    rect(310, y - 13, 135, 3, '#ccc9c1')
    rect(b - 3, y - 29, 6, 34, ink)
    c.fillStyle = accent
    c.beginPath()
    c.arc(a, y - 12, 10, 0, 2 * Math.PI)
    c.fill()
    line(String(r.selected), 1025, y, 34, accent, 132, 'right')
    line(String(r.reference), 1208, y, 34, ink, 132, 'right')
    line((r.delta > 0 ? '+' : '') + r.delta, 1368, y, 34, ink, 132, 'right')
  })
  rect(72, 1282, 1296, 2, ink)
  const row = report.rows.find((r) => r.i === focus) ?? report.rows[0]
  const { title, tip } = traitCopy(row, zh)
  line(t('创作练习 · ', 'Try this  /  ') + title, 72, 1383, 44, accent)
  paragraph(tip, 1454)
  line(t('回看变化', 'Looking back'), 72, 1610, 44)
  paragraph(recent, 1678)
  line(
    t(
      '本页只看已选作品。上一页的画像还考虑了单选取舍和隐藏反馈。',
      'This page uses selected works only. The profile also reflects comparisons and hidden works.',
    ),
    72,
    1852,
    27,
    muted,
  )
  return sheet
}
