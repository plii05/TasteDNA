import type { Art, Cat } from './engine'
import { all, tags, vectors } from './gallery'
import { eligible } from './recipes'

export type Sequence = 'original' | 'colors' | 'light' | 'alternate'
export type Direction = 'echo' | 'across'

// Area-ranked palette mean with more weight on the dominant swatches.
// Keep saturation and warmth so muted and colorful photos with the same mean stay distinct.
function tone(art: Art) {
  const rgb = [0, 0, 0]
  let total = 0
  art.palette.forEach((hex, rank) => {
    const weight = 1 / (rank + 1)
    total += weight
    for (let i = 0; i < 3; i++) rgb[i] += weight * parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  })
  return [...rgb.map((c) => c / (255 * total)), ...art.v.slice(0, 2)]
}
const distance = (a: number[], b: number[]) =>
  Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0) / a.length)

function similarity(a: number[], b: number[]) {
  let score = 0
  for (let i = 0; i < a.length; i++) score += a[i] * b[i]
  return score
}

/** Keep the stored list untouched. Manual canvas adjustments belong to slots, not image IDs. */
export function arrange(photos: Art[], sequence: Sequence): Art[] {
  if (sequence === 'original' || photos.length < 2) return [...photos]
  if (sequence === 'light') return [...photos].sort((a, b) => a.v[2] - b.v[2])
  if (sequence === 'colors') {
    const todo = photos.map((art) => ({ art, color: tone(art) }))
    const ordered: Art[] = []
    // Preserve the opening photograph. Choose the nearest remaining tone at each step.
    let next = 0
    while (todo.length) {
      const [last] = todo.splice(next, 1)
      ordered.push(last.art)
      let best = Infinity
      todo.forEach(({ color }, i) => {
        const gap = distance(color, last.color)
        if (gap < best) {
          best = gap
          next = i
        }
      })
    }
    return ordered
  }
  const groups = new Map<Cat, Art[]>()
  for (const art of photos) {
    if (!groups.has(art.cat)) groups.set(art.cat, [])
    groups.get(art.cat)!.push(art)
  }
  const ordered: Art[] = []
  while (ordered.length < photos.length) {
    const available = [...groups.values()].filter((list) => list.length)
    available.sort((a, b) => b.length - a.length)
    const next = available.find((list) => list[0].cat !== ordered.at(-1)?.cat) ?? available[0]
    ordered.push(next.shift()!)
  }
  return ordered
}

export type Suggestion = {
  art: Art
  anchor: Art
  tag?: string
  axis: number
  score: number
}

/** Recommendations refer to the original board until the draft is applied. */
export function suggest(photos: Art[], hidden: string[], muted: string[], direction: Direction) {
  const pool = eligible(all, [...hidden, ...photos.map((a) => a.id)], muted)
  const present = new Set(photos.map((a) => a.cat))
  const across = direction === 'across'
  const sources = photos.map((art) => ({ art, color: tone(art), features: tags(art) }))
  const matches: Suggestion[] = []
  if (!sources.length) return matches
  for (const art of pool) {
    const color = tone(art)
    const features = tags(art)
    let best: Suggestion | undefined
    let count = 0
    let total = 0
    for (const { art: anchor, color: ref, features: known } of sources) {
      if (across && art.cat === anchor.cat) continue
      const shared = features.filter((tag) => known.includes(tag))
      const semantic = similarity(vectors[art.id], vectors[anchor.id])
      const score =
        0.4 * semantic +
        0.25 * (1 - distance(art.v, anchor.v)) +
        0.25 * (1 - distance(color, ref)) +
        0.1 * (shared.length / features.length)
      count++
      total += score
      if (!best || score > best.score) {
        const gaps = art.v.map((x, i) => Math.abs(x - anchor.v[i]))
        best = { art, anchor, tag: shared[0], axis: gaps.indexOf(Math.min(...gaps)), score }
      }
    }
    if (best) {
      best.score = 0.75 * best.score + 0.25 * (total / count)
      matches.push(best)
    }
  }
  // Exhaust unrepresented categories first. When all four are present, every
  // suggestion still has a concrete anchor in a different category.
  return matches.sort(
    (a, b) =>
      (across && Number(present.has(a.art.cat)) - Number(present.has(b.art.cat))) || b.score - a.score,
  )
}
