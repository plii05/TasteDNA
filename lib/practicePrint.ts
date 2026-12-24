import type { Journal } from './campJournal'
import type { PersonalPhoto } from './photoTypes'
import { fitLines, loadType } from './coverArt'
import { byId, path } from './gallery'
import { visualAxes } from './insightSignals'
import { mark } from './mark'
import { axisNames } from './photoInsights'
import { brief, grade, recommendPractice, type Attempt } from './practice'
import { serializePractice } from './practiceLog'
import { encodedPNG } from './shareCard'

export type PracticeCard = {
  zh: boolean
  rows: Attempt[]
  journal: Journal
  pair?: { a: PersonalPhoto; b: PersonalPhoto; attempt: Attempt; demo: boolean }
}

const ink = '#201f1b',
  muted = '#605b51',
  accent = '#ae381e',
  rule = '#d6d0c4',
  paper = '#fbf7ed'
const sans = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif'
const serif = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'
const signed = (value: number) => (value > 0 ? '+' : '') + value

// Check both inputs before decoding either. Never copy image labels, album
// names, journal text or dates to the renderer.
function photo({ id, src, visual }: PersonalPhoto, demo: boolean, expected: number[]) {
  const key = id.slice('local-sample-'.length)
  const sample = id.startsWith('local-sample-')
  if (demo !== sample) throw Error('Inconsistent sample label')
  if (sample) {
    if (!Object.hasOwn(byId, key) || path(byId[key]) !== src) throw Error('Unknown sample')
  } else if (
    !/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*$/.test(src) &&
    !src.startsWith('blob:')
  ) {
    throw Error('Expected local photo')
  }
  if (visualAxes([visual]).some((v, i) => v !== expected[i])) throw Error('Stale assessment')
  return {
    src,
    credit: sample ? byId[key].credit : '',
    colors: visual.palette
      .slice(0, 5)
      .map((c) => c.hex)
      .filter((hex) => /^#[\da-f]{6}$/i.test(hex)),
  }
}

function prepare({ pair, rows, journal, zh }: PracticeCard) {
  if (pair) {
    const { a, b, attempt, demo } = pair
    serializePractice([attempt])
    const { day, level, before, after } = attempt
    return {
      kind: 'pair' as const,
      zh,
      demo,
      day,
      level,
      before: [...before],
      after: [...after],
      task: brief(day, level, zh),
      result: grade(attempt, zh),
      photos: [photo(a, demo, before), photo(b, demo, after)],
    }
  }
  if (!rows.length) throw Error('No practice history')
  serializePractice(rows)
  const plan = recommendPractice(rows, journal, zh)
  const lessons = plan.levels.map((_, day) => {
    const matches = rows.filter((a) => a.day === day)
    const summarize = (a: Attempt) => ({ level: a.level, pass: grade(a, zh).pass })
    return {
      title: brief(day, 1, zh).title,
      count: matches.length,
      first: matches.length > 1 ? summarize(matches[matches.length - 1]) : undefined,
      last: matches.length ? summarize(matches[0]) : undefined,
    }
  })
  return {
    kind: 'growth' as const,
    zh,
    lessons,
    day: plan.day,
    level: plan.levels[plan.day],
    total: rows.length,
    passed: lessons.filter((l) => l.last?.pass).length,
    covered: lessons.filter((l) => l.count > 0).length,
    reason: plan.reason,
    task: brief(plan.day, plan.levels[plan.day], zh),
    photos: [],
  }
}

function render(
  canvas: HTMLCanvasElement,
  data: ReturnType<typeof prepare>,
  images: HTMLImageElement[],
) {
  canvas.width = 1200
  canvas.height = 1680
  const context = canvas.getContext('2d')
  if (!context) throw Error('Canvas unavailable')
  const c = context
  const { zh, task } = data
  const t = (cn: string, en: string) => (zh ? cn : en)
  function rect(x: number, y: number, w: number, h: number, color: string) {
    if (w <= 0 || h <= 0) return
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  const font = (size: number, face = sans, bold = false) =>
    (bold ? '700 ' : '500 ') + size + 'px ' + face
  function text(
    value: string,
    x: number,
    y: number,
    width: number,
    size: number,
    color = ink,
    right = false,
    face = sans,
    bold = false,
  ) {
    if (!value) return
    c.font = font(size, face, bold)
    c.fillStyle = color
    c.textAlign = right ? 'right' : 'left'
    const len = c.measureText(value).width
    if (len > width) c.font = font(Math.max(22, Math.floor((size * width) / len)), face, bold)
    c.fillText(value, x, y, width)
  }
  function copy(value: string, x: number, y: number, w: number, size: number, color = ink) {
    c.font = font(size)
    const fitted = fitLines(value, w, size, (s) => c.measureText(s).width)
    fitted.lines.forEach((line, i) => text(line, x, y + (size + 11) * i, w, fitted.size, color))
  }
  rect(0, 0, 1200, 1680, paper)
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
  text('TasteDNA', 133, 88, 350, 44, ink, false, sans, true)
  const course = '0' + (data.day + 1) + '  /  L' + data.level + '   ' + task.levelName
  if (data.kind === 'pair') {
    const demo = data.demo ? t('样片演示', 'SAMPLE DEMO') : t('拍摄作业', 'PHOTO ASSIGNMENT')
    text(demo, 1140, 86, 600, 33, accent, true)
    rect(60, 121, 1080, 2, ink)
    text(task.title, 58, 218, 778, 80, ink, false, serif)
    text(course, 1140, 215, 288, 31, muted, true)
    copy(task.goal, 60, 279, 1080, 31, muted)
    const top = zh ? 320 : 353,
      height = 812 - top
    images.forEach((im, i) => {
      const left = 60 + 552 * i,
        width = 528
      const { naturalWidth: w, naturalHeight: h } = im
      if (!(w > 0 && h > 0)) throw Error('Incomplete photo')
      const scale = Math.min(width / w, height / h)
      const dw = w * scale,
        dh = h * scale
      const { colors, credit } = data.photos[i]
      rect(left, top, width, height, '#eee9df')
      if (colors.length) rect(left, top, width, height, colors[0] + '25')
      c.imageSmoothingQuality = 'high'
      c.drawImage(im, left + (width - dw) / 2, top + (height - dh) / 2, dw, dh)
      colors.forEach((color, j) =>
        rect(left + (j * width) / colors.length, 817, width / colors.length, 16, color),
      )
      text(
        i ? t('B   练习后', 'B   After') : t('A   练习前', 'A   Before'),
        left,
        876,
        175,
        28,
        ink,
        false,
        sans,
        true,
      )
      text(credit, left + width, 876, 340, 25, muted, true)
    })
    rect(60, 908, 1080, 2, ink)
    text(data.result.headline, 60, 974, 1080, 47, ink, false, serif, true)
    text(t('馆藏百分位', 'Gallery percentiles'), 60, 1033, 252, 26, muted)
    text('A', 382, 1033, 76, 26, muted, true)
    text('B', 979, 1033, 76, 26, muted, true)
    text(t('变化', 'Change'), 1140, 1033, 135, 26, muted, true)
    axisNames(zh).forEach((label, i) => {
      const y = 1095 + i * 64
      const a = data.before[i],
        b = data.after[i]
      const color = i === task.axis || i === task.control ? accent : ink
      text(label, 60, y, 240, 32, color)
      text(String(a), 382, y, 76, 30, muted, true)
      text(String(b), 979, y, 76, 30, color, true)
      text(signed(b - a), 1140, y, 135, 34, color, true, sans, true)
      const start = 425 + a * 4.42,
        end = 425 + b * 4.42
      rect(425, y - 13, 442, 5, rule)
      rect(Math.min(start, end), y - 14, Math.abs(start - end), 7, color)
      rect(start - 4, y - 20, 8, 19, muted)
      rect(end - 7, y - 27, 14, 33, color)
    })
    rect(60, 1388, 1080, 2, ink)
    text(t('下一次拍摄', 'Next shoot'), 60, 1454, 230, 33, accent, false, sans, true)
    copy(data.result.next, 305, 1454, 835, 33)
    text(
      t(
        '变化量按 B 减 A 计算，仅反映画面特征。',
        'Changes show B minus A in gallery percentile points.',
      ),
      60,
      1612,
      1080,
      27,
      muted,
    )
  } else {
    text(t('个人成长卡', 'PRACTICE RECORD'), 1140, 86, 600, 33, accent, true)
    rect(60, 121, 1080, 2, ink)
    text(t('我的拍摄练习', 'My photography practice'), 58, 227, 1080, 85, ink, false, serif)
    const totals = [
      [String(data.total), t('实拍组数', 'Pairs')],
      [data.covered + ' / 7', t('练过的课', 'Lessons tried')],
      [data.passed + ' / 7', t('最近达标', 'Latest pass')],
    ]
    rect(60, 281, 1080, 202, ink)
    totals.forEach(([value, title], i) => {
      const x = 99 + i * 360
      if (i) rect(x - 39, 312, 1, 140, '#6f6a60')
      text(value, x, 383, 294, 82, paper, false, serif)
      text(title, x, 444, 294, 30, paper)
    })
    text(t('课程', 'Lesson'), 60, 564, 430, 28, muted)
    text(t('提交次数', 'Attempts'), 674, 564, 136, 27, muted, true)
    text(t('首次', 'First'), 905, 564, 196, 28, muted, true)
    text(t('最近一次', 'Latest'), 1140, 564, 210, 28, muted, true)
    data.lessons.forEach((l, i) => {
      const y = 644 + i * 87
      rect(60, y - 57, 1080, 1, rule)
      text('0' + (i + 1), 60, y, 60, 30, accent)
      text(l.title, 136, y, 412, 34)
      text(String(l.count), 674, y, 93, 32, muted, true)
      ;[l.first, l.last].forEach((v, j) => {
        const result = v
          ? 'L' + v.level + '  ' + (v.pass ? t('达标', 'Met') : t('再练', 'Retry'))
          : '—'
        text(result, j ? 1140 : 905, y, 202, 31, v ? (v.pass ? ink : accent) : muted, true)
      })
    })
    rect(60, 1207, 1080, 2, ink)
    text(
      t(
        'L 表示难度。只有一次提交的课程仅显示最近结果。',
        'L denotes difficulty. Single attempts appear in the latest column only.',
      ),
      60,
      1260,
      1080,
      26,
      muted,
    )
    text(t('下一课', 'Next lesson'), 60, 1361, 243, 34, accent, false, sans, true)
    text(task.title, 305, 1364, 544, 47, ink, false, serif, true)
    text(course, 1140, 1360, 277, 27, muted, true)
    copy(data.reason, 60, 1443, 1080, 33)
    copy(task.goal, 60, 1552, 1080, 32, muted)
  }
}

export async function practicePNG(card: PracticeCard) {
  const data = prepare(card)
  const images = data.photos.map(({ src }) => {
    const img = new Image()
    img.src = src
    return img
  })
  await Promise.all([loadType(), ...images.map((im) => im.decode())])
  const canvas = document.createElement('canvas')
  try {
    render(canvas, data, images)
    const png = await encodedPNG(canvas)
    if (!png?.size) throw Error('Could not encode card')
    return png
  } finally {
    canvas.width = canvas.height = 0
  }
}
