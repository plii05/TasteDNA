import type { Art, Cat } from './engine'
import { all, axes, categories } from './gallery'
import { eligible } from './recipes'
import { oklab } from './colorMatch'

export const priorities = ['balance', 'palette', 'shape', 'mood'] as const
export type Priority = (typeof priorities)[number]
export const matchExamples = [
  'n61021',
  'g9367027',
  'r111654',
  'l7486',
  'g141146',
  'n61000',
  'r143237',
  'n61032',
]
// Suggested new media. Always offer all other domains with available works.
const nextMedium: Record<Cat, Cat> = {
  nature: 'art',
  art: 'nature',
  life: 'design',
  photo: 'fashion',
  architecture: 'space',
  space: 'architecture',
  design: 'art',
  fashion: 'design',
}
export function mediums(hidden: string[], muted: string[]) {
  const visible = eligible(all, hidden, muted)
  const ids = new Set(visible.map((a) => a.id))
  const genres = categories.filter((c) => visible.some((a) => a.cat === c))
  return { visible, ids, genres }
}
export function matchSource(data: ReturnType<typeof mediums>, anchor: string, preferred: string[]) {
  const { ids, visible } = data
  const id = [anchor, ...preferred, ...matchExamples].find((k) => ids.has(k))
  return visible.find((a) => a.id === id) ?? visible[0]
}
export function targetMedium(arts: Cat[], source: Cat, chosen?: Cat) {
  return [chosen, nextMedium[source], ...arts].find((c) => c && c !== source && arts.includes(c))
}
const cache = new Map<string, number[]>()
function lab(hex: string) {
  const known = cache.get(hex)
  if (known) return known
  const result = oklab(hex)
  cache.set(hex, result)
  return result
}
export function nearestColor(hex: string, art: Art) {
  const [x, y, z] = lab(hex)
  let gap = Infinity,
    to = ''
  for (const candidate of art.palette) {
    const [l, a, b] = lab(candidate)
    const delta = Math.hypot(x - l, y - a, z - b)
    if (delta < gap) {
      gap = delta
      to = candidate
    }
  }
  return { from: hex, to, gap }
}
// Palettes are ordered by area. Compare all measured colors in both directions,
// keeping a light preference for prominent colors without assuming equal areas.
function directedDistance(a: Art, b: Art) {
  let mass = 0,
    total = 0
  a.palette.forEach((hex, i) => {
    const weight = 1 / (1 + i * 0.35)
    mass += weight
    total += weight * nearestColor(hex, b).gap
  })
  return total / mass
}
function rms(a: Art, b: Art, dims: number[]) {
  return Math.sqrt(dims.reduce((sum, i) => sum + (a.v[i] - b.v[i]) ** 2, 0) / dims.length)
}
export function distances(a: Art, b: Art, ink = '') {
  const selected = a.palette.includes(ink)
  const both = (directedDistance(a, b) + directedDistance(b, a)) / 2
  // Bring perceptual distance to a similar scale as the normalized traits.
  const palette = selected ? nearestColor(ink, b).gap * 2.5 : 1.65 * both + 0.3 * rms(a, b, [0, 1])
  const format = Math.min(1, Math.abs(Math.log(a.w / a.h) - Math.log(b.w / b.h)))
  const shape = 0.8 * rms(a, b, [3, 4]) + 0.2 * format
  const mood = rms(a, b, [2, 5, 6, 7])
  return { palette, shape, mood }
}
export function rankMatches(
  source: Art,
  visible: Art[],
  target: Cat,
  priority: Priority,
  ink = '',
  strength = 80,
) {
  if (target === source.cat || !visible.some((a) => a.id === source.id)) return []
  const emphasis = Number.isFinite(strength) ? Math.min(1, Math.max(0.34, strength / 100)) : 0.8
  return visible
    .filter((a) => a.cat === target)
    .map((art) => {
      const d = distances(source, art, priority === 'palette' ? ink : '')
      const total = d.palette + d.shape + d.mood
      const cost =
        priority === 'balance'
          ? total / 3
          : emphasis * d[priority] + ((1 - emphasis) * (total - d[priority])) / 2
      return { art, cost }
    })
    .sort((a, b) => a.cost - b.cost)
    .map((item) => item.art)
}
export function colorPair(source: Art, target: Art, ink = '') {
  return source.palette
    .filter((c) => c === ink || !source.palette.includes(ink))
    .map((c) => nearestColor(c, target))
    .sort((a, b) => a.gap - b.gap)[0]
}
export function transferNotes(source: Art, target: Art, z: boolean) {
  const pairs = axes(z)
  const dimensions = source.v.map((x, i) => {
    const from = Math.round(100 * x),
      to = Math.round(100 * target.v[i])
    return { i, from, to, gap: Math.abs(from - to) }
  })
  const order = [...dimensions].sort((a, b) => a.gap - b.gap)
  const same = order[0],
    diff = order[order.length - 1]
  const names = z
    ? ['饱和度', '暖色倾向', '亮度', '画面密度', '对称度', '现代感', '工业感', '活力感']
    : [
        'Saturation',
        'Warmth',
        'Brightness',
        'Complexity',
        'Symmetry',
        'Modernity',
        'Industrial feel',
        'Energy',
      ]
  // Prefer a prominent shared trait to an incidental near-tie around the midpoint.
  const salience = (d: typeof same) =>
    Math.min(Math.abs(d.from - 50), Math.abs(d.to - 50)) - 0.5 * d.gap
  const shared = order
    .filter((d) => d.i !== diff.i && d.gap <= 15 && salience(d) >= 15)
    .sort((a, b) => salience(b) - salience(a))[0]
  const trait = shared && pairs[shared.i][shared.from > 50 ? 1 : 0]
  const higher = diff.to > diff.from
  const cn = trait
    ? '两张图都偏' + trait
    : names[same.i] + (same.gap ? '相差 ' + same.gap + ' 点' : '相同')
  const en = trait
    ? 'Both works lean toward the ' + trait.toLowerCase() + ' end of the scale.'
    : names[same.i] +
      (same.gap
        ? ' differs by ' + same.gap + (same.gap === 1 ? ' point.' : ' points.')
        : ' is equal.')
  return {
    dimensions: dimensions.map((d) => ({ ...d, label: names[d.i] })),
    summary: z
      ? cn +
        (diff.gap
          ? '。匹配图的' + names[diff.i] + (higher ? '高 ' : '低 ') + diff.gap + ' 点。'
          : '，八项数值相同。')
      : en +
        (diff.gap
          ? ' The match scores ' +
            diff.gap +
            (diff.gap === 1 ? ' point' : ' points') +
            (higher ? ' higher' : ' lower') +
            ' on ' +
            names[diff.i].toLowerCase() +
            '.'
          : ' All eight scores are equal.'),
  }
}
// Keep up to four cross-domain comparisons between switches. The currently
// displayed pair is always included once, even if the match was pinned earlier.
export function transferSelection(
  source: string,
  target: string,
  pins: string[],
  ids: Set<string>,
) {
  return [...new Set([source, target, ...pins])].filter((id) => ids.has(id)).slice(0, 6)
}
