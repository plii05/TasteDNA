import { traits, visualRank, type Mode, type Visual } from './reference'

export const referenceLimit = 6

/** Rank fusion keeps distinct source palettes intact. Each reference gets one vote;
 * a single reference uses the original ranking exactly. */
export function rankReferences(
  photos: Visual[],
  catalog: Record<string, Visual>,
  mode: Mode,
  excluded: string[] = [],
) {
  if (!photos.length) return []
  const blocked = new Set(excluded)
  const orders = photos.map((photo) => visualRank(photo, catalog, mode).filter((id) => !blocked.has(id)))
  if (orders.length === 1) return orders[0]
  const scores = new Map<string, number[]>()
  for (const list of orders) {
    list.forEach((id, i) => {
      if (!scores.has(id)) scores.set(id, [])
      scores.get(id)!.push(i + 1)
    })
  }
  // Fixed offset for this compact gallery. Canonical order keeps input permutations stable.
  return [...scores]
    .map(([id, positions]) => ({
      id,
      score: positions.sort((a, b) => a - b).reduce((sum, p) => sum + 1 / (15 + p), 0),
    }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .map((x) => x.id)
}

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
const average = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

/** Each image contributes the same total mass, irrespective of resolution.
 * Keep a measured swatch as representative rather than averaging distant colors. */
export function sharedPalette(photos: Visual[]) {
  if (!photos.length) return []
  if (photos.length === 1) return photos[0].palette.map((x) => x.hex)
  const swatches = photos.flatMap(({ palette }) => {
    const total = palette.reduce((sum, c) => sum + c.weight, 0) || 1
    return palette.map((c) => ({ hex: c.hex, rgb: rgb(c.hex), weight: c.weight / total }))
  })
  const compare = (a: (typeof swatches)[number], b: (typeof swatches)[number]) =>
    b.weight - a.weight || a.hex.localeCompare(b.hex)
  const groups: typeof swatches = []
  for (const c of swatches.sort(compare)) {
    let best: typeof c | undefined
    let closest = 32
    for (const g of groups) {
      const gap = Math.hypot(...g.rgb.map((v, i) => v - c.rgb[i]))
      if (gap < closest) {
        best = g
        closest = gap
      }
    }
    if (best) best.weight += c.weight
    else groups.push({ ...c })
  }
  return groups
    .sort(compare)
    .slice(0, 5)
    .map((c) => c.hex)
}

/** Compare only the five measured axes. Score each source separately so that
 * opposing tastes cannot cancel out into a perfect match with a neutral profile. */
export function describeReferences(photos: Visual[], library: Visual[], target?: number[]) {
  if (!photos.length || !library.length) return null
  const rows = photos.map((photo) => traits(photo, library))
  const means = rows[0].map((_, i) => average(rows.map((row) => row[i])))
  const common = means
    .map((v, i) => {
      const direction = v >= 0.5 ? 1 : 0
      const support = rows.filter((row) => (direction ? row[i] >= 0.6 : row[i] <= 0.4)).length
      return { i, direction, support, strength: Math.abs(v - 0.5) }
    })
    .filter((a) => a.support * 3 >= rows.length * 2 && a.strength >= 0.095)
    .sort((a, b) => b.support - a.support || b.strength - a.strength)
    .slice(0, 3)
  const match =
    target &&
    target.length >= 5 &&
    target.slice(0, 5).every((x) => Number.isFinite(x) && x >= 0 && x <= 1)
      ? Math.round(
          100 *
            (1 - average(rows.map((row) => Math.sqrt(average(row.map((v, i) => (v - target[i]) ** 2)))))),
        )
      : null
  return { means, common, match, colors: sharedPalette(photos) }
}

/** Report only recurrent labels in nearby gallery images. No content labels are inferred for uploads. */
export function frequentLabels(groups: string[][]) {
  const counts = new Map<string, number>()
  for (const tags of groups) for (const tag of new Set(tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  return [...counts]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
}
