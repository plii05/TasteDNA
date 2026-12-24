import { match, type Art } from './engine'
import { all, byId, category, label, tags, vectors } from './gallery'
import { eligible } from './recipes'

export const methods = ['color', 'light', 'motion'] as const
export type Method = (typeof methods)[number]
export const showSize = 6
export function exhibitionPool(hidden: string[], muted: string[]) {
  return eligible(all, hidden, muted)
}
export function openingWorks(pool: Art[], seeds: string[], positive: Art[], target?: number[]) {
  const allowed = new Set(pool.map((a) => a.id))
  const selected = [...new Set(seeds)]
    .filter((id) => allowed.has(id))
    .slice(0, showSize)
    .map((id) => byId[id])
  if (selected.length) return selected
  const likes = positive.filter((a) => allowed.has(a.id))
  if (target) likes.sort((a, b) => match(b, target) - match(a, target))
  const first = likes[0] ?? pool.find((a) => a.id === 'r135310') ?? pool[0]
  return first ? [first] : []
}

const channels = new Map<string, number[]>()
function rgb(hex: string) {
  let channelsForColor = channels.get(hex)
  if (!channelsForColor) {
    channelsForColor = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    channels.set(hex, channelsForColor)
  }
  return channelsForColor
}

// Match two actual swatches. Penalize minor swatches and near-grays slightly to
// avoid equating the black outlines or white margins of unrelated works.
export function thread(a: Art, b: Art) {
  let best = { left: '', right: '', distance: Infinity, cost: Infinity }
  for (const [i, left] of a.palette.entries()) {
    const x = rgb(left)
    for (const [j, right] of b.palette.entries()) {
      const y = rgb(right)
      const distance = Math.sqrt((x[0] - y[0]) ** 2 + 1.4 * (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2)
      const chroma = Math.min(Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y))
      const cost = distance + (i + j) * 3 + Math.max(0, 75 - chroma) * 0.5
      if (cost < best.cost) best = { left, right, distance, cost }
    }
  }
  return best
}
const affinity = (a: Art, b: Art) => {
  const v = vectors[a.id],
    w = vectors[b.id]
  let product = 0
  for (let i = 0; i < v.length; i++) product += v[i] * w[i]
  return product
}
function shortlist(pool: Art[], before: Art[], after: Art[], method: Method, target?: number[]) {
  const first = before[0],
    last = before.at(-1)!
  const used = [...before, ...after]
  const out = new Set(used.map((a) => a.id))
  const domains = new Set(used.map((a) => a.cat))
  const leftLight = first.v[2]
  const ascending = leftLight <= 0.5
  const reach =
    leftLight + (((ascending ? 0.94 : 0.06) - leftLight) * before.length) / (showSize - 1)
  const motion = last.v[7] > 0.5 ? 0.17 : 0.83
  return pool
    .filter((a) => !out.has(a.id))
    .map((a) => {
      const link = affinity(a, last)
      const origin = first === last ? link : affinity(a, first)
      const next = after.length ? affinity(a, after[0]) : link

      const methodCost =
        method === 'color'
          ? thread(last, a).cost / 95 + (after.length ? thread(a, after[0]).cost / 180 : 0)
          : method === 'light'
            ? Math.abs(a.v[2] - reach) * 3
            : Math.abs(a.v[7] - motion) * 1.65
      const wrongWay = method === 'light' && (ascending ? a.v[2] <= last.v[2] : a.v[2] >= last.v[2])
      const cost =
        methodCost +
        (wrongWay ? 0.85 : 0) +
        (domains.has(a.cat) ? 0.27 : 0) +
        (last.cat === a.cat ? 0.27 : 0) -
        (0.51 * link + 0.34 * origin + 0.15 * next) -
        (target ? match(a, target) / 270 : 0)
      return { a, cost }
    })
    .sort((a, b) => a.cost - b.cost)
    .map((row) => row.a)
}

// Spend alternatives before repeating works from the previous set. Never relax
// visibility settings for a small or exhausted catalog.
export function curate(
  pool: Art[],
  opening: Art[],
  method: Method,
  target?: number[],
  previous: Art[] = [],
) {
  const allowed = new Set(pool.map((a) => a.id))
  const avoid = new Set(previous.map((a) => a.id))
  const result = [...new Set(opening.map((a) => a.id))]
    .filter((id) => allowed.has(id))
    .slice(0, showSize)
    .map((id) => byId[id])
  if (!result.length) return []
  while (result.length < showSize) {
    const ranked = shortlist(pool, result, [], method, target)
    if (!ranked.length) break
    result.push(ranked.find((a) => !avoid.has(a.id)) ?? ranked[0])
  }
  return result
}
export function replaceWork(
  pool: Art[],
  works: Art[],
  index: number,
  method: Method,
  target?: number[],
  avoid: string[] = [],
) {
  if (!Number.isInteger(index) || index < 1 || index >= works.length) return works
  const options = shortlist(
    pool.filter((a) => a.id !== works[index].id),
    works.slice(0, index),
    works.slice(index + 1),
    method,
    target,
  )
  const replacement = options.find((a) => !avoid.includes(a.id)) ?? options[0]
  if (!replacement) return works
  return works.map((a, i) => (i === index ? replacement : a))
}
export function moveWork(works: Art[], from: number, to: number) {
  if (from < 1 || to < 1 || !works[from] || !works[to] || from === to) return works
  const updated = works.slice()
  updated.splice(to, 0, updated.splice(from, 1)[0])
  return updated
}

// Use the first shared color as the title, rather than guessing the subject
// of an untitled photograph. A changed second work can change the title.
function colorTitle(hex: string, zh: boolean) {
  const [r, g, b] = rgb(hex)
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min
  if (d < 24) return zh ? '灰阶之间' : 'In shades of gray'
  const hue =
    (360 + 60 * (max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 360
  const family =
    hue < 15 || hue >= 345
      ? ['红', 'red']
      : hue < 45
        ? max < 178
          ? ['棕', 'brown']
          : ['橙', 'orange']
        : hue < 70
          ? ['黄', 'yellow']
          : hue < 162
            ? ['绿', 'green']
            : hue < 192
              ? ['青', 'teal']
              : hue < 257
                ? ['蓝', 'blue']
                : hue < 310
                  ? ['紫', 'violet']
                  : ['玫瑰', 'rose']
  return zh ? family[0] + '色的回声' : 'Echoes of ' + family[1]
}

export function exhibitionText(works: Art[], method: Method, zh: boolean) {
  const first = works[0],
    last = works.at(-1)
  if (!first || !last) return { title: '', intro: '' }
  const a = category(first.cat, zh),
    b = category(last.cat, zh)
  const story =
    method === 'color'
      ? [
          '色彩的回声',
          'Color echoes',
          '沿着相邻画面中的色块，看看颜色如何转移你的视线。',
          'Follow a color as it finds a different place in the next frame.',
        ]
      : method === 'light'
        ? [
            '光经过的地方',
            'In passing light',
            '留意亮度的起伏，看看光线让哪些细节浮现，又藏起了什么。',
            'Watch the light rise and fall. Notice what it reveals and what slips out of sight.',
          ]
        : [
            '停与行',
            'Stillness in motion',
            '一幅让视线停下，一幅催它向前。在相邻的画面间寻找节奏。',
            'Move between still and restless frames. Watch where your eye pauses and where it rushes ahead.',
          ]
  const title =
    method === 'color' && works.length > 1
      ? colorTitle(thread(first, works[1]).left, zh)
      : zh
        ? story[0]
        : story[1]
  const intro =
    works.length === 1
      ? zh
        ? '从' + a + '开始，留意画面里最先吸引你的细节。'
        : 'Start with ' + a.toLowerCase() + '. Which detail catches your eye?'
      : zh
        ? (a === b ? '以' + a + '开场，也以它收尾。' : '从' + a + '到' + b + '。') + story[2]
        : (a === b
            ? 'The sequence opens and closes with ' + a.toLowerCase() + '. '
            : 'From ' + a.toLowerCase() + ' to ' + b.toLowerCase() + '. ') + story[3]
  return { title, intro }
}
export function transitionText(a: Art, b: Art, method: Method, zh: boolean) {
  const shared = tags(a).find((k) => tags(b).includes(k))
  const common = shared
    ? zh
      ? '两幅作品都有「' + label(shared, true) + '」标签。'
      : 'Both carry the tag “' + label(shared, false).toLowerCase() + '”. '
    : ''
  const pair = thread(a, b)
  const axis = method === 'light' ? 2 : 7
  const left = Math.round(100 * a.v[axis]),
    right = Math.round(100 * b.v[axis])
  const change = Math.abs(left - right)
  const explanation =
    method === 'color'
      ? pair.distance <= 42
        ? zh
          ? '在两幅作品里找找这对相近的颜色，看看哪一幅用得更多。'
          : 'Find these similar colors in both works. Which frame gives the color more space?'
        : zh
          ? '比较这两处色块，看看画面之间的色调怎样变化。'
          : 'Look for these two swatches and compare the shift in tone.'
      : method === 'light'
        ? change < 5
          ? zh
            ? '两幅明暗相近，比较一下亮部的位置。'
            : 'Similar lightness. Compare where the highlights fall.'
          : right > left
            ? zh
              ? '后一幅更亮，看看哪些轮廓变得更清晰。'
              : 'The second work is brighter. Which outlines stand out?'
            : zh
              ? '光线在后一幅减弱，看看什么细节仍然醒目。'
              : 'The second image is darker. What still catches the eye?'
        : change < 5
          ? zh
            ? '两幅的动静指数相近，比较线条的方向。'
            : 'The energy scores are close. Compare the direction of the lines.'
          : right > left
            ? zh
              ? '后一幅更有动感。试着沿画面的线条移动视线。'
              : 'The next work feels more active. Follow its lines with your eyes.'
            : zh
              ? '后一幅趋于安静。看看视线会在哪一处停留。'
              : 'The next work is quieter. Where does your eye come to rest?'
  return { left, right, pair, explanation: common + explanation }
}
