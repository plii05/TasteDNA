import type { Art } from './engine'
import { tags, terms, unit, vectors } from './gallery'

type Interest = { ids: string[]; target: number[]; keywords: string[] }

function dot(x: number[], y: number[]) {
  let sum = 0
  for (let i = 0; i < x.length; i++) sum += x[i] * y[i]
  return sum
}

const axisGap = (x: number[], y: number[]) => x.reduce((sum, value, i) => sum + (value - y[i]) ** 2, 0) / 8

// Squared Euclidean distance in the concatenated, scaled feature space.
// Unit CLIP cosine distance is half the squared distance between its vectors.
function distance(a: Art, b: Art) {
  return Math.max(0, 1 - dot(vectors[a.id], vectors[b.id])) + 0.8 * axisGap(a.v, b.v)
}

function mean(rows: number[][]) {
  return rows[0].map((_, k) => rows.reduce((sum, row) => sum + row[k], 0) / rows.length)
}

// The labels must be repeatable across several works and more common here
// than in *each* other group. A tie is evidence for neither group.
function evaluate(groups: number[][], items: Art[], d: number[][]) {
  if (groups.some((g) => g.length < 3)) return null
  const parts = groups.map((group) => {
    const ids = group.map((i) => items[i].id).sort()
    const counts = new Map<string, number>()
    for (const i of group)
      for (const tag of new Set(tags(items[i]))) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1)
      }
    return {
      ids,
      target: mean(group.map((i) => items[i].v)),
      center: unit(mean(ids.map((id) => vectors[id]))),
      counts,
      rate: (tag: string) => (counts.get(tag) ?? 0) / group.length,
    }
  })

  let total = 0
  const results: Interest[] = []
  for (const [idx, part] of parts.entries()) {
    const others = parts.filter((p) => p !== part)
    if (others.some((p) => axisGap(p.target, part.target) < 0.12 ** 2 || dot(p.center, part.center) > 0.88))
      return null
    const candidates: { tag: string; advantage: number }[] = []
    for (const [tag, count] of part.counts) {
      const share = part.rate(tag)
      const rival = Math.max(...others.map((p) => p.rate(tag)))
      // Don't split a common dominant style into nominally different themes.
      if (Math.min(share, rival) >= 0.75) return null
      if (count >= 2 && share - rival >= 0.15 && Object.hasOwn(terms, tag))
        candidates.push({ tag, advantage: share - rival })
    }
    if (!candidates.length) return null
    const keywords = candidates
      .sort((a, b) => b.advantage - a.advantage || (a.tag < b.tag ? -1 : 1))
      .slice(0, 2)
      .map((c) => c.tag)
    results.push({ ids: part.ids, target: part.target, keywords })

    // Silhouette against the nearest alternative, excluding the item itself.
    const own = groups[idx]
    let score = 0,
      positive = 0
    for (const i of own) {
      const sum = (g: number[]) => g.reduce((n, j) => n + d[i][j], 0)
      const a = sum(own) / (own.length - 1)
      const b = Math.min(...groups.filter((g) => g !== own).map((g) => sum(g) / g.length))
      if (b > a) positive++
      score += (b - a) / Math.max(a, b, 1e-12)
    }
    if (score / own.length < 0.12 || positive * 3 < own.length * 2) return null
    total += score
  }
  const quality = total / items.length
  if (quality < 0.18) return null
  results.sort((a, b) => b.ids.length - a.ids.length || (a.ids[0] < b.ids[0] ? -1 : 1))
  return { quality, results }
}

/** Explore at most three tastes. Thresholds are display heuristics, not probabilities. */
export function interests(picks: Art[]): Interest[] {
  const unique = new Map(picks.filter((p) => Object.hasOwn(vectors, p.id)).map((p) => [p.id, p]))
  if (unique.size < 6) return []
  const items = Array.from(unique.keys())
    .sort()
    .map((id) => unique.get(id)!)
  const d = items.map((a, i) => items.map((b, j) => (i === j ? 0 : distance(a, b))))
  const cost = d.map((row) => row.slice())
  const groups = items.map((_, i) => [i])
  let best: ReturnType<typeof evaluate> = null
  // Ward linkage. Retain the original distances separately for judging the cuts.
  while (groups.length >= 2) {
    if (groups.length <= 3) {
      const split = evaluate(groups, items, d)
      // Prefer two groups unless the third improves separation meaningfully.
      if (split && (!best || best.quality <= split.quality + 0.02)) best = split
      if (groups.length === 2) break
    }
    let x = 0,
      y = 1,
      low = Infinity
    for (let i = 0; i < groups.length; i++)
      for (let j = i + 1; j < groups.length; j++) {
        const value = cost[groups[i][0]][groups[j][0]]
        if (value < low) {
          low = value
          x = i
          y = j
        }
      }
    const left = groups[x],
      right = groups[y]
    const a = left[0],
      b = right[0]
    for (const group of groups) {
      if (group === left || group === right) continue
      const c = group[0],
        n = group.length
      cost[a][c] = cost[c][a] =
        ((left.length + n) * cost[a][c] + (right.length + n) * cost[b][c] - n * low) /
        (left.length + right.length + n)
    }
    left.push(...right)
    groups.splice(y, 1)
  }
  return best?.results ?? []
}
