import type { Art, Cat } from './engine'
import { type AppState, tasteBoards } from './archive'
import { byId, categories, chosen } from './gallery'
import { boardColors } from './poster'

export type Domain = {
  cat: Cat
  items: Art[]
  colors: string[]
  mean: number[] | null
}

/** Descriptive means of distinct positive examples, separate from the fitted
 * preference model. One vote and three board memberships still count once.
 * Historic snapshots can contain now-private project picks, so don't pool them. */
export function domainProfiles({
  done,
  boards,
  hidden,
}: Pick<AppState, 'done' | 'boards' | 'hidden'>): Domain[] {
  const ids = new Set(chosen(done?.votes ?? []))
  for (const b of tasteBoards(boards)) for (const id of b.ids) ids.add(id)
  for (const id of hidden) ids.delete(id)
  const byCategory = new Map<Cat, Art[]>(categories.map((cat) => [cat, []]))
  for (const id of ids) {
    if (!Object.hasOwn(byId, id)) continue
    const art = byId[id]
    byCategory.get(art.cat)?.push(art)
  }
  return categories.map((cat) => {
    const items = byCategory.get(cat)!
    if (!items.length) return { cat, items, colors: [], mean: null }
    const mean = items[0].v.map((_, i) => items.reduce((s, a) => s + a.v[i], 0) / items.length)
    const distance = (art: Art) => art.v.reduce((s, x, i) => s + (x - mean[i]) ** 2, 0)
    // Start the lightbox with the closest examples and let the reader inspect the entire set.
    items.sort((a, b) => distance(a) - distance(b) || a.id.localeCompare(b.id))
    return { cat, items, colors: boardColors(items), mean }
  })
}

export function initialPair(groups: Domain[]): [Cat, Cat] {
  const sorted = groups.slice().sort((a, b) => b.items.length - a.items.length)
  return [sorted[0].cat, sorted[1].cat]
}

// Selecting an occupied domain swaps the views instead of duplicating it.
export function chooseDomain(pair: [Cat, Cat], side: 0 | 1, next: Cat): [Cat, Cat] {
  if (pair[1 - side] === next) return [pair[1], pair[0]]
  return side === 0 ? [next, pair[1]] : [pair[0], next]
}

/** Sort by the difference of the displayed values. A missing group stays
 * missing, never treated as zero or as a measured midpoint. */
export function domainTraits(left: Domain, right: Domain) {
  const source = left.mean ?? right.mean
  if (!source) return []
  return source
    .map((_, i) => {
      const a = left.mean ? Math.round(left.mean[i] * 100) : null
      const b = right.mean ? Math.round(right.mean[i] * 100) : null
      const gap = a === null || b === null ? null : Math.abs(a - b)
      return { i, a, b, gap }
    })
    .sort((x, y) => {
      const distance = (row: typeof x) => row.gap ?? Math.abs((row.a ?? row.b!) - 50)
      return distance(y) - distance(x) || x.i - y.i
    })
}
