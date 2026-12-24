import { normalizeHex, oklab } from './colorMatch'
import { byId } from './gallery'
import { visualAxes, type InsightSignals } from './insightSignals'
import { axisNames, toneName } from './photoInsights'
import type { Visual } from './reference'
import catalogue from './reference-index.json'

type Pair = [string, string]
type Exercise = {
  lower: Pair
  higher: Pair
  both: Pair
  look: Pair
  setup: Pair
  lowShot: Pair
  highShot: Pair
  review: Pair
}

// Each exercise keeps the subject fixed while varying one property. Reversing
// the two shots lets the second frame explore the less familiar direction.
const exercises: Exercise[] = [
  {
    lower: ['把颜色放轻', 'Try a softer palette'],
    higher: ['给画面加一抹亮色', 'Add a vivid accent'],
    both: ['同一构图，两种色彩浓度', 'Compare soft and vivid colors'],
    look: [
      '挑一件作品，找出颜色最鲜明的地方。视线会先落在那里吗？',
      'Choose a work and find the most vivid color. Does it catch your eye first?',
    ],
    setup: [
      '把一只白杯放在桌上，保持机位和光线不变。',
      'Place a white cup on a table. Keep the camera and light fixed.',
    ],
    lowShot: ['用浅灰纸垫底', 'Use pale gray paper under the cup'],
    highShot: ['用鲜艳的彩纸垫底', 'Use vivid paper under the cup'],
    review: [
      '并排看两张照片，哪张让杯子的轮廓更清楚？记下你想保留的底色。',
      'Which background makes the rim easier to see? Note the color you would keep.',
    ],
  },
  {
    lower: ['试试偏冷的光', 'Try cooler light'],
    higher: ['借一点暖光', 'Bring in warm light'],
    both: ['同一件物品的冷暖对照', 'Compare cool and warm light'],
    look: [
      '任选一件作品，观察亮处和阴影。它们的颜色偏黄还是偏蓝？',
      'Choose a work and inspect its highlights and shadows. Do they lean yellow or blue?',
    ],
    setup: [
      '选一个白色物件，两次取景尽量一致。',
      'Choose a white object and keep the framing similar.',
    ],
    lowShot: ['在背阴的窗边拍', 'Take one photo in the shade by a window'],
    highShot: ['在暖色台灯下拍', 'Take one photo under a warm lamp'],
    review: [
      '对照两张照片里的白色，哪一种光更适合这个物件？写下原因。',
      'Compare the whites in your photos. Which light suits the object better, and why?',
    ],
  },
  {
    lower: ['让阴影多留一会儿', 'Make room for shadows'],
    higher: ['拍一张更明亮的照片', 'Try a brighter exposure'],
    both: ['在明暗之间找平衡', 'Compare two exposures'],
    look: [
      '选一件作品，找到最亮和最暗的地方。哪一处还看得见纹理？',
      'Choose a work. Where can you still see texture in the lightest and darkest areas?',
    ],
    setup: [
      '把一本书摊在窗边，对焦书页，固定构图。',
      'Open a book by a window. Focus on the page and hold the framing steady.',
    ],
    lowShot: ['稍微调低曝光', 'Take a slightly darker exposure'],
    highShot: ['稍微调高曝光', 'Take a slightly brighter exposure'],
    review: [
      '对比纸面和书脊的细节，哪张更接近你想留下的光线？',
      'Compare the paper and spine. Which exposure captures the light you wanted?',
    ],
  },
  {
    lower: ['让背景安静下来', 'Simplify the background'],
    higher: ['让纹理进入画面', 'Bring out texture'],
    both: ['在留白和纹理之间取舍', 'Compare space and texture'],
    look: [
      '任选一件作品，沿主体边缘看一圈。哪里的细节让你停下来？',
      'Choose a work and trace its subject’s edges. Which details make you pause?',
    ],
    setup: [
      '选一枝花，保持画面里花的大小不变。',
      'Choose a single flower and keep its size in the frame constant.',
    ],
    lowShot: ['用素色墙面做背景', 'Frame it against a plain wall'],
    highShot: ['用带纹理的布做背景', 'Frame it against textured fabric'],
    review: [
      '把两张照片缩小看，哪张更容易找到花？放大后你的选择会变吗？',
      'Which frame makes the flower easier to find at thumbnail size? Does your choice change when you zoom in?',
    ],
  },
  {
    lower: ['把亮处移到一侧', 'Shift the light to one side'],
    higher: ['让光线左右呼应', 'Balance the light on both sides'],
    both: ['试试两种光影布局', 'Compare two light patterns'],
    look: [
      '选一件作品，想象一条竖直中线。两侧的亮处在什么位置？',
      'Choose a work and imagine a vertical center line. Where do the highlights fall on either side?',
    ],
    setup: [
      '找一扇透光的窗，保持与窗户的距离不变。',
      'Find a bright window and keep the same distance from it.',
    ],
    lowShot: ['把窗户放在画面一侧', 'Frame the window on one side'],
    highShot: ['把窗户放在画面正中', 'Center the window in the frame'],
    review: [
      '比较左右两侧的明暗分布，哪张让你的视线停得更久？写下原因。',
      'Compare the light on the left and right. Which image holds your attention longer, and why?',
    ],
  },
]
const validAxis = (axis: number) => Number.isInteger(axis) && axis >= 0 && axis < 5
function valid(s: InsightSignals) {
  return (
    Number.isInteger(s.count) &&
    s.count > 0 &&
    s.axes.length === 5 &&
    s.axes.every((n) => Number.isFinite(n) && n >= 0 && n <= 100) &&
    s.palette.length > 0 &&
    s.palette.every(
      (p) =>
        p.share > 0 &&
        Number.isFinite(p.share) &&
        p.hex &&
        normalizeHex(p.hex) === p.hex.toLowerCase(),
    )
  )
}

// Apply the same neutral-palette guard as the style name. A grayscale image
// can have a non-central warmth rank without having a perceptible tint.
function hasHue(s: InsightSignals) {
  return (
    s.palette.reduce((total, p) => {
      const [, a, b] = oklab(p.hex)
      return total + (Math.hypot(a, b) >= 0.03 ? p.share : 0)
    }, 0) >= 0.1
  )
}
export function suggestedAxis(target: InsightSignals, base?: InsightSignals): number {
  if (!valid(target)) return 2
  const previous = base && valid(base) ? base : undefined
  const shift = (i: number) => (previous ? Math.abs(target.axes[i] - previous.axes[i]) : 0)
  const spread = (i: number) => Math.abs(target.axes[i] - 50)
  const warmth = hasHue(target) && (!previous || hasHue(previous))
  return [2, 3, 4, 0, 1]
    .filter((i) => i !== 1 || warmth)
    .sort((a, b) => shift(b) - shift(a) || spread(b) - spread(a))[0]
}

function direction(target: InsightSignals, axis: number) {
  const score = target.axes[axis]
  if ((axis === 1 && !hasHue(target)) || Math.abs(score - 50) < 10) return 0
  return score < 50 ? 1 : -1
}
function ordinal(n: number) {
  if (n % 100 >= 11 && n % 100 <= 13) return n + 'th'
  return n + (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
}
export function practice(target: InsightSignals, axis: number, zh: boolean) {
  const usable = valid(target)
  const i = validAxis(axis) ? axis : suggestedAxis(target)
  const way = usable ? direction(target, i) : 0
  const item = exercises[i]
  const title = way > 0 ? item.higher : way < 0 ? item.lower : item.both
  const tr = (pair: Pair) => pair[zh ? 0 : 1]
  const [first, second] = way < 0 ? [item.highShot, item.lowShot] : [item.lowShot, item.highShot]
  let why = zh
    ? '暂时没有可分析的选图，可以先试拍两张。'
    : 'There are no photos to analyze yet. Try a pair of shots first.'
  if (usable) {
    const color = toneName(target.palette[0].hex, zh)
    const label = axisNames(zh)[i]
    const score = target.axes[i]
    why = zh
      ? '这组选图以' + color + '为主，' + label + '平均处于馆藏的第 ' + score + ' 百分位。'
      : color +
        ' leads this palette. ' +
        label +
        ' averages in the ' +
        ordinal(score) +
        ' percentile in the gallery.'
    if (way === 0) {
      if (i === 1 && !hasHue(target))
        why += zh
          ? '画面接近无彩色，试试两种色温。'
          : 'The palette is nearly neutral. Try both light temperatures.'
      else
        why += zh
          ? '数值接近馆藏中点，两个方向都可以试试。'
          : 'Near the midpoint, try both directions.'
    }
  }
  return {
    title: tr(title),
    why,
    steps: [
      { title: zh ? '看一件作品' : 'Study a work', text: tr(item.look) },
      {
        title: zh ? '拍两张照片' : 'Take two photos',
        text:
          tr(item.setup) +
          (zh
            ? '第一张' + tr(first) + '，第二张' + tr(second) + '。'
            : ' ' + tr(first) + '. ' + tr(second) + '.'),
      },
      { title: zh ? '回看与选择' : 'Compare and choose', text: tr(item.review) },
    ],
  }
}

const library: Record<string, Visual> = catalogue
// Cache only fixed public catalogue ranks, never the selected photos.
const ranks = new Map<string, number[]>()
export function references(
  target: InsightSignals,
  axis: number,
  visible: string[],
  excluded: string[],
): string[] {
  if (!valid(target) || !validAxis(axis)) return []
  const way = direction(target, axis)
  const blocked = new Set(excluded.map((id) => id.replace(/^local-sample-/, '')))
  const pool: { id: string; loss: number; side: number }[] = []
  for (const id of [...new Set(visible)].sort()) {
    if (blocked.has(id) || !Object.hasOwn(library, id) || !Object.hasOwn(byId, id)) continue
    const row = ranks.get(id) ?? visualAxes([library[id]])
    ranks.set(id, row)
    const side = Math.sign(row[axis] - 50)
    if (!side || (way && side !== way)) continue
    // The warmth distribution skews warm. Even the lower half includes neutrals
    // and warm images, so require the red-blue difference to agree with the brief.
    if (axis === 1 && side * library[id].raw[1] < 0.015) continue
    // Require a change of at least 20 points. Match the other four dimensions
    // to the original selection and the chosen axis to the opposite quartile.
    if (Math.abs(row[axis] - 50) < 10 || Math.abs(row[axis] - target.axes[axis]) < 20) continue
    const loss = row.reduce(
      (sum, n, i) => sum + (n - (axis === i ? 50 + side * 25 : target.axes[i])) ** 2,
      0,
    )
    pool.push({ id, loss, side })
  }
  pool.sort((a, b) => a.loss - b.loss)
  if (!way && pool.length > 1) {
    const other = pool.findIndex((r) => r.side !== pool[0].side)
    if (other > 1) pool.splice(1, 0, pool.splice(other, 1)[0])
  }
  return pool.slice(0, 3).map((r) => r.id)
}
