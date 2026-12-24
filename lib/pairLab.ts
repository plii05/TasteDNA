import type { Art, Cat } from './engine'
import { all, byId, categories, tags, label } from './gallery'
import { eligible } from './recipes'
import { oklab } from './colorMatch'

export type PairMode = 'color' | 'mood' | 'contrast'
type Seed = {
  anchor?: Art
  focus: Art[]
  positive: Art[]
  target: number[]
  hidden: string[]
  muted: string[]
}

const samples = ['r172894', 'n61188', 'g141146', 'f3992', 'r135310', 'l7136', 's50002', 'r136207']
const priority: Cat[] = [
  'fashion',
  'space',
  'design',
  'nature',
  'art',
  'architecture',
  'life',
  'photo',
]
const moodAxes = [0, 1, 2, 3, 5, 6, 7]
const metricDistance = (a: number[], b: number[], indices: number[]) =>
  Math.sqrt(indices.reduce((sum, i) => sum + (a[i] - b[i]) ** 2, 0) / indices.length)

export function pairPool(input: Seed) {
  const visible = eligible(all, input.hidden, input.muted)
  const valid = new Set(visible.map((a) => a.id))
  const available = (list: Art[]) => list.filter((a) => valid.has(a.id))
  const liked = available(input.positive)
  const choices = new Map<string, Art>()
  const add = (list: Art[]) => available(list).forEach((a) => choices.set(a.id, a))
  if (input.anchor) add([input.anchor])
  add(input.focus)
  add(liked.slice(0, 6))
  add(samples.map((id) => byId[id]))
  if (choices.size < 6) add(visible.slice(0, 6))
  const pool = new Map<Cat, Art[]>()
  for (const cat of categories) {
    const list = visible.filter((a) => a.cat === cat)
    if (list.length) pool.set(cat, list)
  }
  return {
    pool,
    choices: [...choices.values()],
    target: liked.length && input.target.length === 8 ? input.target : undefined,
  }
}
type Pool = ReturnType<typeof pairPool>
export type PairSet = { main: Art; mode: PairMode; ink: string; pieces: Art[]; fixed: string[] }
const colors = new Map<string, number[]>()
function lab(hex: string) {
  const hit = colors.get(hex)
  if (hit) return hit
  const l = oklab(hex)
  colors.set(hex, l)
  return l
}
// Emphasize a distinct accent, not the often neutral background. Let the reader
// select any remaining color directly from the measured palette.
export function accent(art: Art) {
  return art.palette.reduce((best, swatch) => {
    const [, x, y] = lab(swatch),
      [, u, v] = lab(best)
    return Math.hypot(x, y) > Math.hypot(u, v) ? swatch : best
  })
}
export function nearestInk(art: Art, ink: string) {
  const [l, x, y] = lab(ink)
  return art.palette
    .map((hex, rank) => {
      const [p, u, v] = lab(hex)
      return { hex, rank, gap: Math.hypot(l - p, x - u, y - v) }
    })
    .sort((a, b) => a.gap - b.gap)[0]
}
type Source = Pick<PairSet, 'main' | 'mode' | 'ink'>
function cost(art: Art, { main, mode, ink }: Source, target?: number[]) {
  const taste = target ? metricDistance(art.v, target, moodAxes) : 0
  const mood = metricDistance(main.v, art.v, moodAxes)
  const shared = tags(main).filter((tag) => tags(art).includes(tag)).length
  if (mode === 'mood') return mood - 0.03 * shared + 0.06 * taste
  if (mode === 'contrast') {
    // Keep the temperature and intensity of the anchor as a soft tie-break,
    // not a requirement that can remove the lighter/darker comparison.
    const gap = Math.abs(art.v[2] - main.v[2])
    return -gap + 0.14 * metricDistance(main.v, art.v, [0, 1]) + 0.05 * taste
  }
  const inkMatch = nearestInk(art, ink)
  return inkMatch.gap + 0.005 * inkMatch.rank + 0.055 * mood + 0.025 * taste
}
function lineup(data: Pool, ref: Source, cat: Cat) {
  return (data.pool.get(cat) ?? [])
    .map((art) => ({ art, score: cost(art, ref, data.target) }))
    .sort((a, b) => a.score - b.score)
    .slice(0, 10)
    .map((item) => item.art)
}

export function firstPair(
  data: Pool,
  main = data.choices[0],
  mode: PairMode = 'color',
): PairSet | undefined {
  if (!main || !data.pool.get(main.cat)?.some((a) => a.id === main.id)) return
  const ref = { main, mode, ink: accent(main) }
  const domains = priority.filter((cat) => cat !== main.cat && data.pool.has(cat)).slice(0, 4)
  return { ...ref, pieces: domains.map((cat) => lineup(data, ref, cat)[0]), fixed: [] }
}
export type PairAction =
  | { type: 'main'; id: string }
  | { type: 'mode'; mode: PairMode }
  | { type: 'ink'; ink: string }
  | { type: 'pin'; cat: Cat }
  | { type: 'change'; cat: Cat; next: Cat }
  | { type: 'rotate'; cat?: Cat }

export function editPair(data: Pool, original: PairSet, action: PairAction): PairSet {
  const { pieces, main, fixed } = original
  if (action.type === 'main') {
    const choice = data.choices.find((a) => a.id === action.id)
    if (!choice || choice.id === main.id) return original
    return firstPair(data, choice, original.mode) ?? original
  }
  if (action.type === 'pin') {
    const work = pieces.find((a) => a.cat === action.cat)
    if (!work) return original
    return {
      ...original,
      fixed: fixed.includes(work.id) ? fixed.filter((id) => id !== work.id) : [...fixed, work.id],
    }
  }
  const ref = { ...original }
  if (action.type === 'ink') {
    if (!main.palette.includes(action.ink) || (action.ink === ref.ink && ref.mode === 'color'))
      return original
    ref.ink = action.ink
    ref.mode = 'color'
  }
  if (action.type === 'mode') {
    if (action.mode === ref.mode) return original
    ref.mode = action.mode
  }
  if (
    action.type === 'change' &&
    (!data.pool.has(action.next) ||
      action.next === main.cat ||
      pieces.some((p) => p.cat === action.next))
  )
    return original
  ref.pieces = pieces.map((art) => {
    if (fixed.includes(art.id)) return art
    if (
      (action.type === 'change' || action.type === 'rotate') &&
      action.cat &&
      art.cat !== action.cat
    )
      return art
    const next = lineup(data, ref, action.type === 'change' ? action.next : art.cat)
    if (action.type !== 'rotate') return next[0] ?? art
    return next[(next.findIndex((a) => a.id === art.id) + 1) % next.length] ?? art
  })
  return original.mode === ref.mode &&
    original.ink === ref.ink &&
    pieces.every((a, i) => ref.pieces[i] === a)
    ? original
    : ref
}
export function pairEvidence({ main, ink, mode }: Source, art: Art, zh: boolean) {
  const t = (a: string, b: string) => (zh ? a : b)
  const point = (axis: number) => Math.round(100 * art.v[axis]) - Math.round(100 * main.v[axis])
  if (mode === 'color') {
    const { hex } = nearestInk(art, ink)
    return {
      hex,
      copy: hex.toUpperCase(),
      detail: t('色板中最接近主图所选颜色的一色', 'Closest swatch to the selected color'),
    }
  }
  if (mode === 'contrast') {
    const diff = point(2),
      n = Math.abs(diff)
    const copy =
      diff === 0
        ? t('明暗相同', 'Same brightness')
        : diff > 0
          ? t('亮 ' + n + ' 点', n + ' pts lighter')
          : t('暗 ' + n + ' 点', n + ' pts darker')
    return { copy, detail: t('与主图比较明暗指数', 'Brightness compared with the anchor') }
  }
  const common = tags(main).find((tag) => tags(art).includes(tag))
  if (common)
    return {
      copy: t('同为', 'Both ') + label(common, zh),
      detail: t('共同风格标签', 'Shared style tag'),
    }
  const axes = zh
    ? ['饱和度', '暖度', '明亮度', '繁复度', '', '现代感', '工业感', '活力']
    : ['Saturation', 'Warmth', 'Light', 'Detail', '', 'Modern', 'Industrial', 'Energy']
  const index = moodAxes.reduce((best, i) =>
    Math.abs(point(i)) < Math.abs(point(best)) ? i : best,
  )
  const size = Math.abs(point(index))
  return {
    copy: axes[index] + t('差 ' + size + ' 点', ' gap ' + size),
    detail: t('与主图最接近的指标', 'Closest visual trait to the anchor'),
  }
}
