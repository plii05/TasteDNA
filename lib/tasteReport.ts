import type { Art, Cat } from './engine'
import { all, axes, categories } from './gallery'
import { points } from './evidence'
import { eligible } from './recipes'

const means = (works: Art[]) =>
  Array.from({ length: 8 }, (_, i) => works.reduce((sum, a) => sum + a.v[i], 0) / works.length)
const byCat = new Map(categories.map((cat) => [cat, means(all.filter((a) => a.cat === cat))]))
// Each pick contributes one category mean to the reference. A large domain in the
// catalog must not shift the reference for a user who picked mostly elsewhere.
export function selectionReport(positive: Art[]) {
  const works = [...new Map(positive.map((a) => [a.id, a])).values()]
  if (!works.length) return null
  const counts = new Map<Cat, number>()
  for (const work of works) counts.set(work.cat, (counts.get(work.cat) ?? 0) + 1)
  const domains = Array.from(counts, ([cat, n]) => ({ cat, n })).sort((a, b) => b.n - a.n)
  const rows = means(works)
    .map((v, i) => {
      const expected = domains.reduce((s, d) => s + d.n * byCat.get(d.cat)![i], 0) / works.length
      const selected = points(v),
        reference = points(expected)
      const delta = selected - reference
      const side = Math.abs(delta) < 3 ? null : delta > 0 ? 1 : 0
      const aligned = works.filter(
        (a) =>
          side !== null &&
          (side === 1
            ? points(a.v[i]) > points(byCat.get(a.cat)![i])
            : points(a.v[i]) < points(byCat.get(a.cat)![i])),
      )
      return { i, selected, reference, delta, side, aligned }
    })
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.i - b.i)
  return { works, domains, rows }
}
export type SelectionReport = NonNullable<ReturnType<typeof selectionReport>>
export type TraitRow = SelectionReport['rows'][number]
export const metricNames = (zh: boolean) =>
  zh
    ? ['色彩浓度', '冷暖', '明暗', '画面密度', '对称性', '年代感', '材质感', '动静']
    : ['Saturation', 'Temperature', 'Lightness', 'Detail', 'Symmetry', 'Era', 'Materials', 'Energy']

export const sceneForTrait = [
  'exhibit',
  'home',
  'table',
  'poster',
  'journey',
  'weekend',
  'home',
  'journey',
]
const tips = [
  [
    [
      '先铺低饱和的底色，只在一个小物件上保留鲜色。',
      'Start with a muted ground and keep vivid color to one small detail.',
    ],
    [
      '让一个鲜明主色重复出现，用中性色隔开两处亮色。',
      'Repeat a vivid hue in two places, with a neutral area between them.',
    ],
  ],
  [
    [
      '让蓝灰色占据背景，用一点暖光照亮主体。',
      'Place the subject against blue-gray and pick it out with a warm light.',
    ],
    [
      '试试让琥珀色的侧光落在浅色织物或木头上。',
      'Let amber light fall across pale fabric or wood from one side.',
    ],
  ],
  [
    [
      '把物件放到窗边的阴影里，只留一道窄光勾勒边缘。',
      'Move an object into shade and trace one edge with a strip of light.',
    ],
    [
      '靠近窗边取景，在阴影侧放一张白纸补光。',
      'Work close to a window. Bounce light into the shadows with white paper.',
    ],
  ],
  [
    [
      '让主体靠近画面一侧，另一侧只留一块干净的底色。',
      'Move the subject to one side and leave the other side clear.',
    ],
    [
      '把前景纹理、中景主体和远处光点叠成三层。',
      'Layer a foreground texture, a clear subject and points of light behind it.',
    ],
  ],
  [
    [
      '把主体移出中线，在对角留一处很小的呼应。',
      'Move off center and add a small echo in the opposite corner.',
    ],
    [
      '让门框、窗格或水面把画面分成相互呼应的两半。',
      'Use a doorway, window or reflection to balance two sides of a frame.',
    ],
  ],
  [
    [
      '选一件带时间痕迹的单品，搭配低反差的光线。',
      'Try a worn-in piece under low-contrast lighting.',
    ],
    [
      '用利落的线条组织轮廓，把装饰集中在一个细节上。',
      'Build a crisp silhouette and keep ornament to one detail.',
    ],
  ],
  [
    [
      '把木纹、陶土和植物放在一起，让材质保留自然边缘。',
      'Pair grainy wood with clay or leaves and keep their natural edges.',
    ],
    [
      '把玻璃和金属放在直线构图里，留意反射形成的几何块面。',
      'Frame glass and metal with straight lines and look for shapes in their reflections.',
    ],
  ],
  [
    [
      '找一条平稳的水平线，等待画面里的人和物停下来。',
      'Find a level horizon and wait for the scene to settle.',
    ],
    [
      '顺着运动方向留出空间，用一道斜线带动视线。',
      'Give movement room to travel and use a diagonal to guide the eye.',
    ],
  ],
]
export function traitCopy(row: TraitRow, z: boolean) {
  const labels = axes(z)[row.i],
    metric = metricNames(z)[row.i]
  const balanced = row.side === null
  const word = row.side === null ? (z ? '接近参照' : 'Near reference') : labels[row.side]
  const title = balanced
    ? z
      ? metric + '接近同领域均值'
      : metric + ' near the reference'
    : z
      ? '更偏' + word
      : 'Leaning ' + word.toLowerCase()
  const more = balanced
    ? z
      ? '差距不到 3 点，暂不区分方向。'
      : 'Less than 3 points apart. No direction assigned.'
    : z
      ? '选图均值比参照' + (row.delta > 0 ? '高' : '低') + ' ' + Math.abs(row.delta) + ' 点。'
      : 'Your average is ' +
        Math.abs(row.delta) +
        (row.delta > 0 ? ' points above' : ' points below') +
        ' the reference.'
  const tip =
    row.side === null
      ? z
        ? '用同一个主体分别试试「' + labels.join('」和「') + '」两种处理，再并排比较。'
        : 'Try both ' + labels.join(' and ').toLowerCase() + ' treatments of the same subject.'
      : tips[row.i][row.side][z ? 0 : 1]
  return { word, title, metric, more, tip, labels }
}

// A visual exercise, not a controlled causal experiment. Compare within one
// domain and penalize differences on the other seven axes as well as distance
// from the user's profile. Never surface a dismissed, rated or muted item.
export function comparisonPairs(
  axis: number,
  target: number[],
  exclude: string[],
  muted: string[],
  pool = all,
) {
  const groups = new Map<Cat, { a: Art; cost: number }[]>()
  const distance = (v: number[], w: number[]) =>
    v.reduce((s, x, i) => s + (i === axis ? 0 : (x - w[i]) ** 2), 0) / 7
  for (const a of eligible(pool, exclude, muted)) {
    if (!groups.has(a.cat)) groups.set(a.cat, [])
    groups.get(a.cat)!.push({ a, cost: distance(a.v, target) })
  }
  const pairs: { left: Art; right: Art; cost: number }[] = []
  for (const group of groups.values()) {
    const low = group.filter(({ a }) => a.v[axis] <= 0.4)
    const high = group.filter(({ a }) => a.v[axis] >= 0.6)
    for (const l of low)
      for (const h of high) {
        const gap = points(h.a.v[axis]) - points(l.a.v[axis])
        if (gap < 30) continue
        const cost = distance(l.a.v, h.a.v) + 0.45 * (l.cost + h.cost) - (0.025 * gap) / 100
        pairs.push({ left: l.a, right: h.a, cost })
      }
  }
  const used = new Set<string>()
  const result: typeof pairs = []
  for (const pair of pairs.sort((a, b) => a.cost - b.cost)) {
    if (used.has(pair.left.id) || used.has(pair.right.id)) continue
    result.push(pair)
    used.add(pair.left.id)
    used.add(pair.right.id)
    if (result.length === 6) break
  }
  return result
}
