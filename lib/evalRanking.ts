import { profile, recommend, type Art, type Vote } from './engine'
import { all, byId, chosen, personalized, vectors } from './gallery'
import { interests } from './interests'

export const algorithms = ['random', 'popular', 'single', 'pair', 'hybrid', 'multi'] as const
export const ablations = ['clip', 'pixel', 'fusion', 'behavior'] as const
export type Model = (typeof algorithms)[number] | (typeof ablations)[number]
export type RankingKey = Exclude<Model, 'popular'>

export function rng(seed: number) {
  let x = seed >>> 0
  return () => {
    x = (x + 0x6d2b79f5) >>> 0
    let v = Math.imul(x ^ (x >>> 15), x | 1)
    v ^= v + Math.imul(v ^ (v >>> 7), v | 61)
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffle<T>(items: T[], random: () => number) {
  const values = items.slice()
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[values[i], values[j]] = [values[j], values[i]]
  }
  return values
}

function mean(items: Art[], n = 8) {
  return Array.from({ length: n }, (_, k) =>
    items.length ? items.reduce((s, a) => s + a.v[k], 0) / items.length : 0.5,
  )
}

export function gap(a: number[], b: number[]) {
  let d = 0
  for (let i = 0; i < b.length; i++) d += (a[i] - b[i]) ** 2
  return Math.sqrt(d / b.length)
}

export function dot(a: number[], b: number[]) {
  let d = 0
  for (let i = 0; i < a.length; i++) d += a[i] * b[i]
  return d
}

function center(arts: Art[]) {
  const v = Array<number>(512).fill(0)
  for (const art of arts) {
    const row = vectors[art.id]
    for (let j = 0; j < v.length; j++) v[j] += row[j]
  }
  const norm = Math.hypot(...v) || 1
  return v.map((x) => x / norm)
}

function order(pool: Art[], score: (a: Art) => number) {
  return pool
    .map((a) => ({ a, s: score(a) }))
    .sort((x, y) => y.s - x.s)
    .map((row) => row.a)
}

// Greedy, diversity-aware retrieval using separate preference centers.
// Weak or small clusters fall back to one semantic center, keeping pairwise evidence.
export function multiRank(pool: Art[], target: number[], picks: Art[]) {
  const groups = interests(picks)
  const heads = groups.length
    ? groups.map((g) => ({ v: g.target, sem: center(g.ids.map((id) => byId[id])) }))
    : [{ v: target, sem: center(picks) }]
  const rows = pool.map((art) => {
    const best = Math.max(
      ...heads.map((g) => 0.58 * (1 - gap(art.v, g.v)) + 0.42 * dot(vectors[art.id], g.sem)),
    )
    return { art, score: 0.65 * best + 0.35 * (1 - gap(art.v, target)), separation: 1 }
  })
  const out: Art[] = []
  while (rows.length) {
    let high = -Infinity,
      at = 0
    for (let i = 0; i < rows.length; i++) {
      const val = rows[i].score + 0.12 * rows[i].separation
      if (val > high) {
        high = val
        at = i
      }
    }
    const [{ art }] = rows.splice(at, 1)
    out.push(art)
    for (const r of rows) r.separation = Math.min(r.separation, gap(art.v, r.art.v))
  }
  return out
}

function features(pool: Art[], positive: Art[], negative: Art[]) {
  function score(arts: Art[]) {
    const sem = center(arts),
      pix = mean(arts, 5)
    return (a: Art) => {
      const clip = dot(sem, vectors[a.id])
      const pixel = 1 - gap(a.v, pix)
      return { clip, pixel, fusion: (clip + pixel) / 2 }
    }
  }
  const plus = score(positive),
    minus = score(negative)
  const data = new Map(
    pool.map((a) => {
      const row = plus(a)
      return [a.id, { ...row, behavior: row.fusion - (negative.length ? 0.35 * minus(a).fusion : 0) }]
    }),
  )
  const sort = (name: (typeof ablations)[number]) => order(pool, (a) => data.get(a.id)![name])
  return {
    clip: sort('clip'),
    pixel: sort('pixel'),
    fusion: sort('fusion'),
    behavior: sort('behavior'),
  }
}

/** No future answers, favorites, popularity, or snapshot vector enter model fitting. */
export function rankModels(pool: Art[], votes: Vote[], seed: number): Record<RankingKey, Art[]> {
  const ids = new Set(chosen(votes))
  const picks = [...ids].map((id) => byId[id])
  const negative = new Set(
    votes.flatMap((v) =>
      v.choice === 'a' ? [v.b] : v.choice === 'b' ? [v.a] : v.choice === 'none' ? [v.a, v.b] : [],
    ),
  )
  const target = profile(all, votes, [], [])
  const seen = new Set(votes.flatMap((v) => [v.a, v.b]))
  const available = pool.filter((art) => !seen.has(art.id))
  return {
    random: shuffle(available, rng(seed)),
    single: recommend(available, mean(picks), [], 0),
    pair: recommend(available, target, [], 0),
    hybrid: personalized(available, target, picks, [], 0.35),
    multi: multiRank(available, target, picks),
    ...features(
      available,
      picks,
      [...negative].filter((id) => !ids.has(id)).map((id) => byId[id]),
    ),
  }
}
