import type { Art } from './engine'
import { all, axes, category, desc, details, label, tags, vectors, workTitle } from './gallery'
import { eligible } from './recipes'
import { normalize } from './searchCatalog'

export type WalkMode = 'palette' | 'subject'
export const walkPool = (hidden: string[], muted: string[]) => eligible(all, hidden, muted)
export function endpoints(pool: Art[], preferred: string[], positive: Art[]) {
  const byId = new Map(pool.map((a) => [a.id, a]))
  const result: Art[] = []
  for (const id of [
    ...preferred,
    ...positive.map((a) => a.id),
    'r135185',
    'n61021',
    ...byId.keys(),
  ]) {
    const art = byId.get(id)
    if (art && !result.includes(art)) result.push(art)
    if (result.length === 2) break
  }
  return result
}

function chroma(art: Art) {
  // Compare dark-to-light swatches, retaining both hue and tonal spread.
  const rgb = art.palette.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255))
  const light = ([r, g, b]: number[]) => 0.21 * r + 0.72 * g + 0.07 * b
  return [...rgb.sort((a, b) => light(a) - light(b)).flat(), ...art.v.slice(0, 3)]
}
function distance(left: number[], right: number[]) {
  let sum = 0
  for (let i = 0; i < left.length; i++) sum += (left[i] - right[i]) ** 2
  return sum
}

type Step = { work: Art; values: number[]; start: number; finish: number; rank: number }
type Trail = { end: Step; cost: number; works: Art[] }

// Search a small ordered graph of real gallery works. A candidate has to move
// forward in the projection onto the endpoint axis. The local step cost favors
// neighbors that also resemble each other, not just the interpolated target.
export function visualPath(pool: Art[], first: Art, last: Art, mode: WalkMode): Art[] {
  const unique = new Map(pool.map((a) => [a.id, a]))
  if (!unique.has(first.id) || !unique.has(last.id) || first.id === last.id) return []
  if (first.id > last.id) return visualPath(pool, last, first, mode).reverse()
  const values = (a: Art) => (mode === 'palette' ? chroma(a) : vectors[a.id])
  const start = values(first),
    finish = values(last)
  const gap = distance(start, finish)
  const startStep: Step = { work: first, values: start, start: 0, finish: gap, rank: -1 }
  unique.delete(first.id)
  unique.delete(last.id)
  const interior = Array.from(unique.values(), (work) => {
    const v = values(work)
    return { work, values: v, start: distance(v, start), finish: distance(v, finish), rank: 0 }
  }).sort((a, b) => a.start - a.finish - (b.start - b.finish))
  const n = Math.min(4, interior.length)
  if (!n) return [first, last]
  interior.forEach((a, i) => (a.rank = i))
  let trails: Trail[] = [{ end: startStep, cost: 0, works: [first] }]
  for (let slot = 0; slot < n; slot++) {
    const t = (slot + 1) / (n + 1)
    // Weighted squared distances differ from distance to the interpolated
    // point by the same constant for all candidates at this position.
    const fit = (s: Step) => (1 - t) * s.start + t * s.finish
    const candidates = interior
      .slice(slot, interior.length - n + slot + 1)
      .sort((a, b) => fit(a) - fit(b))
      .slice(0, 24)
    const next: Trail[] = []
    for (const item of candidates) {
      let best: Trail | undefined
      let low = Infinity
      for (const trail of trails) {
        if (trail.end.rank >= item.rank) continue
        const cost = trail.cost + distance(item.values, trail.end.values)
        if (cost < low) {
          low = cost
          best = trail
        }
      }
      if (best)
        next.push({ end: item, cost: low + fit(item) * 0.85, works: [...best.works, item.work] })
    }
    // Beam pruning cannot discard a whole layer: append the nearest feasible
    // successor of the first trail when every shortlisted item lies behind it.
    if (!next.length) {
      const prev = trails[0],
        item = interior[prev.end.rank + 1]
      next.push({
        end: item,
        cost: prev.cost + distance(item.values, prev.end.values) + fit(item) * 0.85,
        works: [...prev.works, item.work],
      })
    }
    trails = next
  }
  const cost = (p: Trail) => p.cost + p.end.finish
  return [...trails.sort((a, b) => cost(a) - cost(b))[0].works, last]
}

export function walkCaption(a: Art, zh: boolean) {
  return a.title ? workTitle(a, zh) : [category(a.cat, zh), label(tags(a)[0], zh)].join(' · ')
}
export function walkSearch(pool: Art[], raw: string) {
  const terms = normalize(raw).split(' ').filter(Boolean)
  if (!terms.length) return pool
  return pool.filter((a) => {
    const txt = normalize(
      [
        desc(a, true),
        desc(a, false),
        category(a.cat, true),
        category(a.cat, false),
        a.credit,
        details[a.id]?.author,
      ].join(' '),
    )
    return terms.every((q) => txt.includes(q))
  })
}
export function walkCue(prev: Art | undefined, current: Art, mode: WalkMode, zh: boolean) {
  if (!prev)
    return mode === 'palette'
      ? zh
        ? '从这张图出发。每一步都会比较五种代表色和画面的浓淡、冷暖与明暗。'
        : 'Start here. Each step compares five colors, saturation, warmth and lightness.'
      : zh
        ? '从这张图出发。根据画面内容的相似度，寻找能把起点与终点串起来的作品。'
        : 'Starting here, the walk links the two endpoints through works with similar imagery.'
  if (mode === 'subject') {
    const shared = tags(current).find((tag) => tags(prev).includes(tag))
    if (shared)
      return zh
        ? '前后两张都有「' + label(shared, true) + '」的特征。'
        : 'Both works share the “' + label(shared, false).toLowerCase() + '” tag.'
    if (prev.cat === current.cat)
      return zh
        ? '延续上一张的「' + category(current.cat, true) + '」主题。'
        : 'Like the previous work, this one belongs to ' +
            category(current.cat, false).toLowerCase() +
            '.'
  }
  const names = zh
    ? ['色彩浓度', '暖色倾向', '明亮度', '画面密度', '对称性', '现代感', '工业感', '动感']
    : [
        'Saturation',
        'Warmth',
        'Lightness',
        'Detail',
        'Symmetry',
        'Modernity',
        'Industrial character',
        'Energy',
      ]
  const indices = mode === 'palette' ? [0, 1, 2] : [3, 4, 5, 6, 7, 0, 1, 2]
  const score = (art: Art, i: number) => Math.round(100 * art.v[i])
  const delta = (i: number) => score(current, i) - score(prev, i)
  const i = indices.sort((a, b) => Math.abs(delta(b)) - Math.abs(delta(a)))[0]
  const from = score(prev, i),
    to = score(current, i)
  if (Math.abs(delta(i)) < 3)
    return zh
      ? '两张图的' + names[i] + '接近，分别为 ' + from + ' 和 ' + to + '。'
      : names[i] + ' stays similar at ' + from + ' and ' + to + '.'
  const side = axes(zh)[i][Number(to > from)]
  return zh
    ? '与上一张相比，' + names[i] + '从 ' + from + ' 变为 ' + to + '，更偏「' + side + '」。'
    : names[i] + ' moves from ' + from + ' to ' + to + ' on the 100-point scale.'
}

export function walkCopy(works: Art[], mode: WalkMode, zh: boolean) {
  const a = walkCaption(works[0], zh),
    b = walkCaption(works[works.length - 1], zh)
  const route = mode === 'palette' ? (zh ? '色彩' : 'Color') : zh ? '意象' : 'Imagery'
  const intro = zh
    ? '从《' + a + '》到《' + b + '》，沿着' + route + '的变化，串起 ' + works.length + ' 张作品。'
    : 'From “' +
      a +
      '” to “' +
      b +
      '”, this walk follows ' +
      route.toLowerCase() +
      ' across ' +
      works.length +
      ' works.'
  return {
    title: zh ? route + '漫游' : route + ' walk',
    intro:
      intro.length <= 240
        ? intro
        : zh
          ? '沿着' + route + '的变化，串起 ' + works.length + ' 张作品。'
          : 'A walk through ' + works.length + ' works connected by ' + route.toLowerCase() + '.',
  }
}
