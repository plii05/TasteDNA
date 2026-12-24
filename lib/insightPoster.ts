import { mark } from './mark'
import { shares } from './insightSignals'

// Aggregate-only contract. No image, filename, album title or personal note
// is needed by the renderer. Callers supply localised, generic scope labels.
export type PosterData = {
  zh: boolean
  guest: boolean
  count: number
  scope: string
  colors: { hex: string; share: number; name: string }[]
  formats: number[]
  light: number[]
  symmetry: number
  detail: number
  axes: number[]
  target: { name: string; count: number; axes: number[] }
  history: {
    a: string
    b: string
    first: number[]
    second: number[]
    n1: number
    n2: number
    manual: boolean
    palettes?: string[]
  } | null
  days: number
}

const ink = '#1d1d1b'
const paper = '#faf9f6'
const muted = '#625f58'
const line = '#d6d4cb'
const accent = '#bb3419'
const sans = '"DM Sans Variable","PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif'
const serif = '"Cormorant Garamond","Songti SC","Noto Serif CJK SC",serif'
const left = 72,
  right = 1128,
  width = right - left

// Three connected 352px panels. Use the original palette with paper and ink
// as counterpoints, so even monochrome images can form a distinct print.
function print(c: CanvasRenderingContext2D, colors: PosterData['colors']) {
  const lightness = (hex: string) =>
    [0.299, 0.587, 0.114].reduce(
      (sum, k, i) => sum + k * parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16),
      0,
    )
  const a = colors.map(({ hex }) => hex).sort((a, b) => lightness(a) - lightness(b))
  const dark = lightness(a[0]) < 105 ? a[0] : ink
  const pale = lightness(a.at(-1)!) > 170 ? a.at(-1)! : '#eae6d9'
  const main = colors[0].hex
  const alt = colors[1]?.hex ?? (lightness(main) > 135 ? dark : pale)
  const third = colors[2]?.hex ?? main
  const contrast = (hex: string) => (lightness(hex) > 135 ? dark : pale)
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  function shape(color: string, points: number[][]) {
    c.fillStyle = color
    c.beginPath()
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    c.closePath()
    c.fill()
  }
  c.save()
  c.translate(left, 259)
  c.beginPath()
  c.rect(0, 0, width, 352)
  c.clip()
  rect(0, 0, width, 352, pale)

  // A disc and two intersecting slopes.
  c.fillStyle = Math.abs(lightness(third) - lightness(pale)) > 55 ? third : dark
  c.beginPath()
  c.arc(235, 110, 69, 0, 2 * Math.PI)
  c.fill()
  shape(main, [
    [0, 64],
    [352, 352],
    [0, 352],
  ])
  shape(dark, [
    [0, 352],
    [352, 104],
    [352, 352],
  ])
  shape(alt, [
    [0, 352],
    [190, 218],
    [352, 352],
  ])

  // An arch of sampled inks. An inset paper hairline separates close colors.
  rect(352, 0, 352, 352, contrast(main))
  const bands = [
    main,
    colors[3]?.hex ?? contrast(main),
    alt,
    colors[4]?.hex ?? contrast(alt),
    third,
  ]
  bands.forEach((fill, i) => {
    const r = 176 - i * 35
    c.fillStyle = fill
    c.beginPath()
    c.arc(528, 176, r, Math.PI, 2 * Math.PI)
    c.lineTo(528 + r, 353)
    c.lineTo(528 - r, 353)
    c.closePath()
    c.fill()
    if (i) {
      c.strokeStyle = paper
      c.lineWidth = 2
      c.stroke()
    }
  })

  // Four turning quarter circles, printed around the same central point.
  ;[alt, dark, main, third].forEach((color, i) => {
    c.save()
    c.translate(880, 176)
    c.rotate((i * Math.PI) / 2)
    rect(0, 0, 176, 176, color)
    c.fillStyle = contrast(color)
    c.beginPath()
    c.moveTo(0, 0)
    c.arc(0, 0, 176, 0, Math.PI / 2)
    c.closePath()
    c.fill()
    c.restore()
  })
  c.restore()
}

function draw(c: CanvasRenderingContext2D, data: PosterData, h: number) {
  const { zh, guest, count, formats, target, history, days } = data
  const t = (cn: string, en: string) => (zh ? cn : en)
  const amount = (n: number) => t(n + ' 张', n + (n === 1 ? ' photo' : ' photos'))
  const samples = t('样片', 'Samples')
  const labels = zh
    ? ['饱和度', '冷暖', '亮度', '细节', '明暗对称']
    : ['Saturation', 'Warmth', 'Brightness', 'Detail', 'Symmetry']
  const ready = target.count > 0 && target.axes.length === 5
  const area = (x: number, y: number, w: number, height: number, color: string) => {
    c.fillStyle = color
    c.fillRect(x, y, w, height)
  }
  function text(
    value: string | number,
    x: number,
    y: number,
    size: number,
    max: number,
    color = ink,
    align: CanvasTextAlign = 'left',
    face = sans,
    weight = 500,
  ) {
    c.fillStyle = color
    c.font = weight + ' ' + size + 'px ' + face
    c.textAlign = align
    c.fillText(String(value), x, y, max)
  }
  const title = (value: string, y: number, limit = width) =>
    text(value, left, y, zh ? 44 : 53, limit, ink, 'left', serif)
  const note = (value: string, y: number, limit = width) =>
    text(value, right, y, 27, limit, muted, 'right')
  const rule = (y: number, color = line) => area(left, y, width, 2, color)
  const dot = (x: number, y: number, r: number, outline: boolean) => {
    c.beginPath()
    c.arc(x, y, r, 0, 2 * Math.PI)
    c.fillStyle = outline ? paper : ink
    c.fill()
    if (outline) {
      c.strokeStyle = accent
      c.lineWidth = 4
      c.stroke()
    }
  }

  area(0, 0, 1200, h, paper)
  c.save()
  c.translate(100, 73)
  c.rotate((mark.angle * Math.PI) / 180)
  c.scale(56 / 48, 56 / 48)
  c.translate(-24, -24)
  c.lineCap = 'round'
  c.lineWidth = mark.weight
  c.strokeStyle = mark.red
  c.stroke(new Path2D(mark.path))
  c.restore()
  text('TasteDNA', 146, 88, 43, 350, ink, 'left', sans, 700)
  text(
    (guest ? t('公开样片', 'Public samples') : data.scope) + '   /   ' + amount(count),
    right,
    84,
    30,
    590,
    guest ? accent : muted,
    'right',
  )
  rule(122, ink)
  text(
    t(guest ? '样片审美洞察' : '个人审美洞察', guest ? 'Sample insights' : 'My visual taste'),
    left,
    219,
    zh ? 80 : 98,
    715,
    ink,
    'left',
    serif,
  )
  note(
    guest
      ? t('示例报告', 'Sample report')
      : t(days + ' 个导入日', days + (days === 1 ? ' import day' : ' import days')),
    211,
    320,
  )
  print(c, data.colors)

  title(t('主要配色', 'Color palette'), 689, 430)
  note(
    t('按相近色系合并，每张照片权重相同', 'Similar colors grouped · Equal weight per photo'),
    684,
    595,
  )
  const step = (width + 16) / data.colors.length
  data.colors.forEach(({ hex, share, name }, i) => {
    const x = left + step * i
    area(x, 725, step - 16, 50, hex)
    c.strokeStyle = '#1d1d1b24'
    c.lineWidth = 2
    c.strokeRect(x + 1, 726, step - 18, 48)
    text(name, x, 822, 30, step - 20)
    text(share + '%', x, 881, 50, step - 18, ink, 'left', sans, 600)
    text(hex.toUpperCase(), x, 920, 25, step - 20, muted)
  })

  rule(961)
  title(t('画幅与明暗', 'Framing and light'), 1030, 527)
  note(
    t('浅色格代表照片中相对明亮的区域', 'Lighter squares show relatively brighter areas'),
    1025,
    514,
  )
  const percent = shares(formats.map((share) => ({ share })))
  const names = zh ? ['横幅', '竖幅', '近方形'] : ['Landscape', 'Portrait', 'Square']
  names.forEach((name, i) => {
    const y = 1114 + i * 67
    text(name, left, y, 29, 147)
    area(234, y - 21, 202, 13, '#e4e1d9')
    area(234, y - 21, (202 * formats[i]) / count, 13, ink)
    text(formats[i], 500, y, 30, 57, muted, 'right')
    text(percent[i] + '%', 607, y, 32, 96, ink, 'right', sans, 600)
  })
  area(645, 1071, 2, 200, line)
  data.light.forEach((value, i) => {
    const shade = Math.round(Math.max(24, Math.min(232, 128 + 380 * value)))
    area(
      684 + (i % 4) * 51,
      1071 + Math.floor(i / 4) * 51,
      47,
      47,
      'rgb(' + shade + ',' + shade + ',' + shade + ')',
    )
  })
  text(t('明暗对称', 'Light symmetry'), 921, 1101, 28, 207)
  text(data.symmetry + ' / ' + count, 921, 1145, 35, 207, ink, 'left', sans, 600)
  text(t('细节丰富', 'High detail'), 921, 1210, 28, 207)
  text(data.detail + ' / ' + count, 921, 1254, 35, 207, ink, 'left', sans, 600)
  note(
    t(
      '右侧两项统计达到馆藏第 75 百分位及以上的照片数量',
      'Counts at right include photos at or above the 75th gallery percentile.',
    ),
    1322,
  )

  rule(1360)
  title(t('视觉特征', 'Visual traits'), 1432, 385)
  dot(513, 1418, 11, false)
  text(guest ? samples : t('照片', 'Photos'), 537, 1429, 29, 163, ink)
  if (ready) {
    dot(760, 1418, 13, true)
    text(target.name + '  ·  ' + target.count, 789, 1429, 29, 335, accent)
  } else note(target.name + t(' 暂无可比作品', ' · No works to compare'), 1429, 399)
  for (const n of [0, 50, 100]) text(n, 298 + 5.72 * n, 1502, 25, 67, muted, 'center')
  dot(979, 1491, 9, false)
  if (ready) dot(1090, 1491, 11, true)
  labels.forEach((label, i) => {
    const y = 1554 + 61 * i
    const a = data.axes[i]
    text(label, left, y + 11, 30, 198)
    area(298, y - 2, 572, 4, line)
    area(583, y - 10, 2, 20, '#a7a69f')
    const x = 298 + 5.72 * a
    if (ready) {
      const b = target.axes[i]
      const other = 298 + 5.72 * b
      area(Math.min(x, other), y - 3, Math.abs(x - other), 6, accent)
      dot(other, y, 15, true)
      text(b, 1090, y + 10, 32, 77, accent, 'center')
    }
    dot(x, y, 10, false)
    text(a, 979, y + 10, 32, 77, ink, 'center', sans, 650)
  })
  text(
    t(
      '先计算每张图在馆藏中的百分位，再取平均。冷暖值越高，色调越暖。',
      'Mean gallery percentiles. A higher warmth score means warmer colors.',
    ),
    left,
    1867,
    28,
    width,
    muted,
  )

  if (history) {
    rule(1908)
    title(
      history.manual
        ? t('自选分组对比', 'Group comparison')
        : t('按导入时间对比', 'Import comparison'),
      1982,
      530,
    )
    note(
      history.manual
        ? t('按所选分组，不代表时间变化', 'Selected groups, without a time order')
        : t('日期按导入时间统计，与拍摄时间无关', 'Dates reflect import time, not capture time.'),
      1978,
      498,
    )
    const x = (i: number) => 405 + i * 158
    labels.forEach((label, i) => text(label, x(i), 2046, 26, 148, muted, 'center'))
    ;[history.first, history.second].forEach((row, j) => {
      const y = 2112 + j * 71
      const key = j ? history.b : history.a
      const n = j ? history.n2 : history.n1
      text(key, left, y, 29, 158)
      text(zh ? amount(n) : 'n = ' + n, 247, y, 25, 94, muted)
      row.forEach((v, i) => text(v, x(i), y, 33, 135, ink, 'center', sans, 600))
    })
  }

  rule(h - 115, ink)
  const small =
    count < 5 || (ready && target.count < 5) || (history && Math.min(history.n1, history.n2) < 5)
  text(
    guest
      ? t('样片演示，仅描述所选样片。', 'Demonstration based on selected samples.')
      : small
        ? t(
            '样本较少，结果仅描述当前选图。',
            'Small sample. Results describe only these selections.',
          )
        : t(
            '仅统计所选照片，不含原图、照片名称或相册名。',
            'Selected photos only. Images and private labels omitted.',
          ),
    left,
    h - 54,
    27,
    810,
    muted,
  )
  text('TasteDNA', right, h - 54, 29, 200, ink, 'right', sans, 650)
}

export async function insightPoster(data: PosterData): Promise<Blob> {
  if (!data.count || !data.colors.length || data.colors.length > 5)
    throw new Error('No report palette')
  if (document.fonts?.load)
    await Promise.allSettled([
      document.fonts.load('500 98px ' + serif),
      document.fonts.load('500 30px ' + sans),
      document.fonts.load('700 43px ' + sans),
    ])
  const canvas = document.createElement('canvas')
  try {
    canvas.width = 1200
    canvas.height = data.history ? 2346 : 2028
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    draw(ctx, data, canvas.height)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((file) => {
        if (!file) reject(new Error('PNG encoding failed'))
        else resolve(file)
      }, 'image/png'),
    )
  } finally {
    canvas.width = canvas.height = 0
  }
}
