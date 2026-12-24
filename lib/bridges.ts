import type { Art, Cat } from './engine'
import { axes, byId, categories, label, tags } from './gallery'

type Records = { positive: Art[]; viewed: string[]; seen: string[]; items: Art[]; focus?: Cat }

export function bridgeCoverage({ positive, viewed, seen }: Omit<Records, 'items'>) {
  // Test impressions and opening a work are evidence of exposure only.
  const ids = new Set([...positive.map((a) => a.id), ...viewed, ...seen])
  const counts = new Map<Cat, number>(categories.map((cat) => [cat, 0]))
  for (const id of ids) {
    if (!Object.hasOwn(byId, id)) continue
    const cat = byId[id].cat
    counts.set(cat, counts.get(cat)! + 1)
  }
  const totals = Array.from(counts.values())
  const touched = totals.filter(Boolean).length
  const total = totals.reduce((a, b) => a + b, 0)
  const low = Math.min(...totals)
  return { counts, touched, total, low: low < Math.max(...totals) ? low : undefined }
}

type Link = { source: Art; shared: string[] }
export type Bridge = { target: Art; link?: Link }

// Reserve the labels for strong, nearby readings on the same side of an axis.
function sharedStrength(a: number, b: number) {
  const gap = Math.abs(a - b)
  const strength = Math.min(Math.abs(a - 0.5), Math.abs(b - 0.5))
  if ((a - 0.5) * (b - 0.5) <= 0 || strength < 0.1 || gap > 0.18) return 0
  return strength - gap / 2
}

function pairScore(source: Art, target: Art) {
  if (source.cat === target.cat) return 0
  let squared = 0
  let aligned = false
  for (let i = 0; i < 8; i++) {
    const a = source.v[i],
      b = target.v[i]
    squared += (a - b) ** 2
    if (squared > 8 * 0.32 ** 2) return 0
    if (!aligned && sharedStrength(a, b)) aligned = true
  }
  let matches = 0
  const keys = tags(target)
  for (const key of tags(source)) if (keys.includes(key)) matches++
  return aligned || matches ? 1 - Math.sqrt(squared / 8) + 0.035 * matches : 0
}

function describePair(source: Art, target: Art, ends: string[][], zh: boolean) {
  const common = source.v
    .map((x, i) => ({
      name: ends[i][Number(x > 0.5)],
      strength: sharedStrength(x, target.v[i]),
    }))
    .filter((x) => x.strength > 0)
    .sort((a, b) => b.strength - a.strength)
  const shared = common.map((x) => x.name)
  for (const key of tags(source)) {
    if (!tags(target).includes(key)) continue
    const name = label(key, zh)
    if (!shared.includes(name)) shared.push(name)
  }
  return shared.slice(0, 2)
}

/** Only caller-approved candidates can be shown. Preserve the original order as a weak prior. */
export function bridgeBatches(records: Records, zh: boolean) {
  const { positive, items, focus, seen, viewed } = records
  const { counts } = bridgeCoverage(records)
  const ends = axes(zh)
  const anchors = [
    ...new Map(positive.filter((a) => Object.hasOwn(byId, a.id)).map((a) => [a.id, a])).values(),
  ]
  const used = new Set([...seen, ...anchors.map((a) => a.id)])
  const opened = new Set(viewed)
  const ranked: (Bridge & { score: number })[] = []
  items.forEach((target, i) => {
    if (!Object.hasOwn(byId, target.id) || used.has(target.id) || (focus && target.cat !== focus))
      return
    used.add(target.id)
    let best: Art | undefined
    let fit = 0
    for (const source of anchors) {
      const value = pairScore(source, target)
      if (value > fit) {
        best = source
        fit = value
      }
    }
    const link = best && { source: best, shared: describePair(best, target, ends, zh) }
    // Give unvisited categories an edge without sacrificing a good visual match.
    const score =
      fit +
      0.1 / (counts.get(target.cat)! + 1) -
      (0.1 * i) / items.length -
      (opened.has(target.id) ? 0.12 : 0)
    ranked.push({ target, link, score })
  })
  const paired = ranked.some((x) => x.link)
  const pool = ranked.filter((x) => !paired || x.link).sort((a, b) => b.score - a.score)
  const batches: Bridge[][] = []
  while (pool.length) {
    const first = pool.shift()!
    const batch: Bridge[] = [first]
    if (pool.length) {
      // Vary destinations first, then sources. Never recycle a target within a tour.
      const differentSource = (x: Bridge) => x.link?.source.id !== first.link?.source.id
      let index = first.link
        ? pool.findIndex(
            (x) =>
              differentSource(x) &&
              x.target.cat !== first.target.cat &&
              first.score - x.score < 0.1,
          )
        : -1
      if (index < 0 && !focus) index = pool.findIndex((x) => x.target.cat !== first.target.cat)
      if (index < 0 && first.link)
        index = pool.findIndex((x) => differentSource(x) && first.score - x.score < 0.1)
      batch.push(...pool.splice(Math.max(0, index), 1))
    }
    batches.push(batch)
  }
  return { paired, batches }
}
