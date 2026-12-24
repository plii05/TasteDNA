import type { Art } from './engine'
import type { Entry } from './archive'
import { byId, tags, vectors } from './gallery'
import { nearestClipScores } from './clipScores'

export const routes = ['taste', 'examples', 'recent', 'discovery'] as const
export type Route = (typeof routes)[number]
export type Focus = 'auto' | 'steady' | 'now'
export type RankInput = {
  pool: Art[]
  target: number[]
  positive: Art[]
  exclude: string[]
  muted?: string[]
  diversity: number
  recentIds?: string[]
  history?: Entry[]
  now?: number
  focus?: Focus
}
export type Evidence = {
  source: Route
  ranks: Record<Route, number>
  // The actual score terms, prior to the final redundancy penalty.
  contributions: Record<Route, number>
  before: number
  place: number
  novelty: number
  penalty: number
  repeated: boolean
}
const clamp = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0)
const valid = (v: number[]) =>
  v.length === 8 && v.every((x) => Number.isFinite(x) && x >= 0 && x <= 1)
const DAY = 86400000
function distance(a: number[], b: number[]) {
  let d = 0
  for (let i = 0; i < 8; i++) d += (a[i] - b[i]) ** 2
  return Math.sqrt(d / 8)
}
const empty = () => ({ taste: 0, examples: 0, recent: 0, discovery: 0 })
const unique = (items: Art[]) => [...new Map(items.map((a) => [a.id, a])).values()]
const mean = (items: Art[]) =>
  Array.from({ length: 8 }, (_, i) => items.reduce((s, a) => s + a.v[i], 0) / items.length)

// Keep the last observation of each local calendar day, never a future
// measurement. The time decay is absolute, so an old snapshot cannot stay new.
export function historySignal(history: Entry[], now: number) {
  if (!Number.isFinite(now)) return null
  const days = new Map<string, Entry>()
  for (const e of history) {
    if (
      e.at === null ||
      !Number.isFinite(e.at) ||
      e.at > now ||
      now - e.at > 30 * DAY ||
      !valid(e.target)
    )
      continue
    const key = new Date(e.at).toDateString()
    if ((days.get(key)?.at ?? -1) <= e.at) days.set(key, e)
  }
  if (!days.size) return null
  const target = Array(8).fill(0) as number[]
  let mass = 0
  for (const e of days.values()) {
    const w = 2 ** ((e.at! - now) / (7 * DAY))
    mass += w
    for (let k = 0; k < 8; k++) target[k] += e.target[k] * w
  }
  return { target: target.map((v) => v / mass), days: days.size, mass }
}

// Convert independently retrieved lists to comparable rank scores. Ties share
// their midrank and a constant signal has no effect on the order.
function positions(values: number[]) {
  const ordered = values.map((_, i) => i).sort((i, j) => values[j] - values[i])
  const rank: number[] = []
  for (let i = 0; i < ordered.length;) {
    let j = i + 1
    while (j < ordered.length && values[ordered[i]] === values[ordered[j]]) j++
    for (let k = i; k < j; k++) rank[ordered[k]] = (i + j + 1) / 2
    i = j
  }
  return rank
}
function credit(place: number, n: number) {
  const q = (place - 1) / Math.max(1, n - 1)
  return 0.65 * (1 - q) + 0.35 / (1 + q * 9)
}

export function rankV3(input: RankInput) {
  const {
    pool,
    positive,
    exclude,
    muted = [],
    history = [],
    recentIds = [],
    focus = 'auto',
  } = input
  const variety = clamp(input.diversity)
  const blocked = new Set(exclude)
  const silent = new Set(muted)
  const visible = (a: Art) =>
    !!a && Object.hasOwn(byId, a.id) && !tags(a).some((tag) => silent.has(tag))
  const liked = unique(positive.filter(visible))
  // Positive works are legitimate examples but must never be re-recommended.
  for (const p of positive) blocked.add(p.id)
  const eligible = unique(pool.filter((a) => visible(a) && !blocked.has(a.id)))
  const recent = [...new Set(recentIds.slice().reverse())]
    .filter((id) => Object.hasOwn(byId, id) && !blocked.has(id) && visible(byId[id]))
    .slice(0, 8)
    .map((id) => byId[id])
  const now = input.now ?? Date.now()
  const snapshots = historySignal(history, now)
  const strength = clamp(recent.length / 5 + (snapshots?.mass ?? 0) / 4)
  const recentShare =
    focus === 'steady' || (!recent.length && !snapshots)
      ? 0
      : focus === 'now'
        ? 0.64
        : 0.1 + 0.28 * strength
  const recentSet = new Set(recent.map((x) => x.id))
  const historyPart = snapshots ? (recent.length ? Math.min(0.45, 0.15 * snapshots.mass) : 1) : 0
  const recentMass = recent.reduce((s, _, i) => s + 2 ** (-i / 3), 0)
  const session = recentMass
    ? Array.from(
        { length: 8 },
        (_, axis) => recent.reduce((s, a, i) => s + a.v[axis] * 2 ** (-i / 3), 0) / recentMass,
      )
    : null
  const trend =
    session || snapshots
      ? Array.from(
          { length: 8 },
          (_, i) =>
            (session?.[i] ?? 0) * (1 - historyPart) + (snapshots?.target[i] ?? 0) * historyPart,
        )
      : null
  const steady = valid(input.target)
    ? input.target.slice()
    : liked.length
      ? mean(liked)
      : (Array(8).fill(0.5) as number[])
  const blended = steady.map((x, i) => x * (1 - recentShare) + (trend?.[i] ?? x) * recentShare)
  const newTags = new Set(liked.flatMap(tags))
  const knownCats = new Set(liked.map((a) => a.cat))
  const embeddings = eligible.map((a) => vectors[a.id])
  const semantic = liked.length
    ? nearestClipScores(
        embeddings,
        liked.map((a) => vectors[a.id]),
      )
    : []
  const short =
    recentShare && recent.length
      ? nearestClipScores(
          embeddings,
          recent.map((a) => vectors[a.id]),
        )
      : []
  const visual = eligible.map((a) => 1 - distance(a.v, steady))
  const trendScores = eligible.map((a, i) => {
    if (!trend || !recentShare) return 0
    const semanticShare = short.length ? 0.47 * (1 - historyPart) : 0
    return (1 - semanticShare) * (1 - distance(a.v, trend)) + semanticShare * (short[i] ?? 0)
  })
  const exampleScores = eligible.map((a, i) => {
    if (!liked.length) return 0
    let gap = 1
    for (const b of liked) gap = Math.min(gap, distance(a.v, b.v))
    return 0.62 * semantic[i] + 0.38 * (1 - gap)
  })
  const novelty = eligible.map(
    (a) =>
      0.55 * (knownCats.has(a.cat) ? 0 : 1) +
      (0.45 * tags(a).filter((tag) => !newTags.has(tag)).length) / Math.max(1, tags(a).length),
  )
  const retrieval = {
    taste: positions(visual),
    examples: positions(exampleScores),
    recent: positions(trendScores),
    discovery: positions(
      eligible.map((a, i) => 0.78 * (1 - distance(a.v, blended)) + 0.22 * novelty[i]),
    ),
  }
  // With sparse evidence rely more on actual examples. Exploration is
  // taste-constrained, so novelty alone cannot win the first page.
  const explore = variety * 0.24
  const refShare = liked.length ? (liked.length <= 3 ? 0.5 : 0.32) : 0
  const long = (1 - recentShare) * (1 - explore)
  const weights = {
    taste: long * (1 - refShare),
    examples: long * refShare,
    recent: recentShare * (1 - explore),
    discovery: explore,
  }
  const n = eligible.length
  const candidates = eligible
    .map((a, i) => {
      const ranks = empty(),
        contributions = empty()
      let score = 0,
        source: Route = 'taste',
        best = -Infinity
      for (const r of routes) {
        const rank = retrieval[r][i]
        ranks[r] = rank
        const factor = credit(rank, n)
        contributions[r] = weights[r] * factor
        score += contributions[r]
        // Label the strongest relative retrieval signal, not the largest prior.
        const strength = weights[r] ** 0.32 * factor
        if (strength > best) {
          best = strength
          source = r
        }
      }
      const repeated = !!recentShare && recentSet.has(a.id)
      if (repeated) score -= 0.34
      return { a, score, near: 0, ranks, source, contributions, novelty: novelty[i], repeated }
    })
    .sort((a, b) => b.score - a.score || a.a.id.localeCompare(b.a.id))
  const prior = new Map(candidates.map((x, i) => [x.a.id, i + 1]))
  const result: Art[] = []
  const evidence = new Map<string, Evidence>()
  const used = new Map<string, number>()
  function place(row: (typeof candidates)[number], penalty: number) {
    result.push(row.a)
    used.set(row.a.cat, (used.get(row.a.cat) ?? 0) + 1)
    const { source, ranks, contributions, repeated, novelty } = row
    evidence.set(row.a.id, {
      source,
      ranks,
      contributions,
      repeated,
      novelty,
      penalty,
      before: prior.get(row.a.id)!,
      place: result.length,
    })
  }
  // Cap expensive pair comparisons at the leading 60 placements. Rerank
  // against the entire eligible pool and append the long tail in fused order.
  const head = variety ? Math.min(60, n) : 0
  for (let k = 0; k < head; k++) {
    let top = -Infinity,
      index = 0,
      cost = 0
    for (let i = 0; i < candidates.length; i++) {
      const row = candidates[i]
      const count = used.get(row.a.cat) ?? 0
      const penalty =
        variety * (0.28 * row.near + 0.14 * Math.min(1, count / 2) + 0.045 * Math.min(4, count))
      if (row.score - penalty > top) {
        top = row.score - penalty
        cost = penalty
        index = i
      }
    }
    const row = candidates.splice(index, 1)[0]
    place(row, cost)
    for (const other of candidates) {
      const similarity = 1 - distance(row.a.v, other.a.v)
      let overlap = 0
      for (const tag of tags(row.a)) if (tags(other.a).includes(tag)) overlap++
      other.near = Math.max(
        other.near,
        0.7 * similarity ** 4 + (0.3 * overlap) / Math.max(1, tags(row.a).length),
      )
    }
  }
  for (const row of candidates) place(row, 0)
  return {
    items: result,
    evidence,
    weights,
    recent,
    steady,
    trend,
    blended,
    historyDays: snapshots?.days ?? 0,
    recentShare,
    liked,
  }
}
export type RankResult = ReturnType<typeof rankV3>
