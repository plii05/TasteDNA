import type { Art } from './engine'
import { all, tags, vectors } from './gallery'

export const modes = ['personal', 'comfort', 'explore', 'surprise', 'gems', 'opposite'] as const
export type DiscoveryMode = (typeof modes)[number]

const rms = (a: number[], b: number[]) =>
  Math.sqrt(a.reduce((sum, x, i) => sum + (x - b[i]) ** 2, 0) / a.length)
const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0)
const tagCounts = new Map<string, number>()
for (const art of all) for (const tag of tags(art)) tagCounts.set(tag, 1 + (tagCounts.get(tag) ?? 0))
export const styleOptions = [...tagCounts.keys()].sort((a, b) => tagCounts.get(b)! - tagCounts.get(a)!)
const frequency = (art: Art) =>
  tags(art).reduce((s, k) => s + Math.log(1 + (tagCounts.get(k) ?? 0)), 0) / tags(art).length
const freqs = all.map(frequency)
const common = Math.max(...freqs),
  rare = Math.min(...freqs)

export function discover(
  ranked: Art[],
  prefs: number[],
  picks: Art[],
  mode: DiscoveryMode,
  muted: string[],
  seed: number,
) {
  const filter = new Set(muted)
  const visible = ranked.filter((a) => !tags(a).some((k) => filter.has(k)))
  if (mode === 'personal') return visible
  // Keep the candidate exclusions and MMR ordering of the actual feed as a prior.
  const known = new Set(picks.flatMap(tags))
  const inverse = prefs.map((x) => 1 - x)
  let rand = seed >>> 0
  const rows = visible.map((a, i) => {
    const relevance = 1 - i / visible.length
    const novel = tags(a).filter((k) => !known.has(k)).length / tags(a).length
    const closest = picks.length ? Math.max(...picks.map((p) => dot(vectors[p.id], vectors[a.id]))) : 0
    const dist = rms(prefs, a.v)
    const rarity = (common - frequency(a)) / Math.max(0.001, common - rare)
    rand = (Math.imul(rand, 1664525) + 1013904223) >>> 0
    const score =
      mode === 'opposite'
        ? 1 - rms(inverse, a.v)
        : mode === 'comfort'
          ? 0.46 * (1 - dist) + 0.38 * closest + 0.16 * relevance
          : mode === 'explore'
            ? 0.4 * novel + 0.25 * (1 - closest) + 0.35 * relevance
            : mode === 'gems'
              ? 0.68 * rarity + 0.32 * relevance
              : (rand / 4294967296) * 0.82 + 0.18 * relevance
    return { a, score }
  })
  return rows.sort((a, b) => b.score - a.score).map((r) => r.a)
}

// Local preview data never contains file paths, board names, history or raw votes.
export function visibleStyles(raw: unknown) {
  return Array.isArray(raw)
    ? [...new Set(raw.filter((k): k is string => typeof k === 'string' && tagCounts.has(k)))]
    : []
}
