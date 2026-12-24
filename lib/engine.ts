/** Local, deterministic recommendation engine. All eight visual axes run from 0 to 1. */
export type Cat =
  'fashion' | 'space' | 'architecture' | 'photo' | 'art' | 'design' | 'nature' | 'life'
export type Art = {
  id: string
  cat: Cat
  url: string
  credit: string
  title?: string
  source?: string
  license?: string
  palette: string[]
  /** Saturation, warmth, brightness, complexity, symmetry, modernity, industrial character, energy. */
  v: number[]
  w: number
  h: number
}
export type Vote = { a: string; b: string; choice: 'a' | 'b' | 'both' | 'none' | 'skip' }

const N = 8
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const axes = (init: number): number[] => Array(N).fill(init)

function squared(x: number[], y: number[]) {
  let d = 0
  for (let i = 0; i < N; i++) d += (x[i] - y[i]) ** 2
  return d
}

const distance = (x: number[], y: number[]) => Math.sqrt(squared(x, y) / N)

/** A display index, not a probability. Rank with unrounded distances instead. */
export function match(art: Art, target: number[]): number {
  return Math.round(100 * clamp(1 - distance(art.v, target)))
}

/**
 * Fit a regularized Bradley–Terry model with utility -||image - target||².
 * A decisive vote supplies both a relative comparison and a weak positive anchor.
 * Both/neither move the anchor towards/away from the shown features, without
 * inventing a winner. Explicit saves and dismissals carry more weight. Refit
 * on every edit so that undo and replay never leave a residual signal.
 */
export function profile(
  items: Art[],
  votes: Vote[],
  likes: string[],
  dislikes: string[],
): number[] {
  const lookup = new Map(items.map((item) => [item.id, item.v]))
  const comparisons: { winner: number[]; loser: number[] }[] = []
  let mass = 1.6
  const prior = axes(mass / 2)
  function anchor(v: number[] | undefined, weight: number) {
    if (!v) return
    mass += Math.abs(weight)
    for (let i = 0; i < N; i++) prior[i] += weight > 0 ? weight * v[i] : -weight * (1 - v[i])
  }
  for (const { a, b, choice } of votes) {
    if (choice === 'skip' || a === b) continue
    const x = lookup.get(a),
      y = lookup.get(b)
    if (!x || !y) continue
    if (choice === 'both' || choice === 'none') {
      const weight = choice === 'both' ? 0.65 : -0.42
      anchor(x, weight)
      anchor(y, weight)
    } else {
      const [winner, loser] = choice === 'a' ? [x, y] : [y, x]
      anchor(winner, 0.3)
      comparisons.push({ winner, loser })
    }
  }
  const hidden = new Set(dislikes)
  for (const id of new Set(likes)) if (!hidden.has(id)) anchor(lookup.get(id), 1.6)
  for (const id of hidden) anchor(lookup.get(id), -1.2)

  const target = prior.map((x) => x / mass)
  // σ'(x) ≤ 1/4, so the negative log likelihood curvature is bounded by
  // the sum of squared contrasts plus the ridge penalty.
  let curvature = mass
  for (const { winner, loser } of comparisons) curvature += squared(winner, loser)
  for (let pass = 0; pass < 64 && comparisons.length; pass++) {
    const gradient = target.map((x, i) => prior[i] - mass * x)
    for (const { winner, loser } of comparisons) {
      const margin = squared(loser, target) - squared(winner, target)
      const error = 1 / (1 + Math.exp(margin))
      for (let i = 0; i < N; i++) gradient[i] += 2 * error * (winner[i] - loser[i])
    }
    let step = 0
    for (let i = 0; i < N; i++) {
      const prev = target[i]
      target[i] = clamp(prev + gradient[i] / curvature)
      step = Math.max(step, Math.abs(prev - target[i]))
    }
    if (step < 1e-7) break
  }
  return target
}

/** Greedy maximal marginal relevance. First retrieve the closest item,
 * then penalize redundancy with the closest previously ranked item.
 * Cached nearest distances reduce a full ranking from cubic to quadratic. */
export function recommend(
  items: Art[],
  target: number[],
  exclude: string[],
  explore: number,
): Art[] {
  const blocked = new Set(exclude)
  const pool = items
    .filter((x) => !blocked.has(x.id))
    .map((art) => ({
      art,
      relevance: 1 - distance(art.v, target),
      nearest: 1,
    }))
  if (explore <= 0) return pool.sort((a, b) => b.relevance - a.relevance).map((x) => x.art)
  const d = 0.75 * clamp(explore)
  const ranked: Art[] = []
  while (pool.length) {
    let index = 0,
      best = -Infinity
    for (let i = 0; i < pool.length; i++) {
      const { relevance, nearest } = pool[i]
      const score = (1 - d) * relevance + d * nearest
      if (score > best) {
        best = score
        index = i
      }
    }
    const { art } = pool.splice(index, 1)[0]
    ranked.push(art)
    for (const x of pool) x.nearest = Math.min(x.nearest, distance(art.v, x.art.v))
  }
  return ranked
}

function randomSource(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

const key = (a: string, b: string) => JSON.stringify(a < b ? [a, b] : [b, a])

/**
 * Compare within a domain where possible. Balance exposure across selected
 * categories and cycle through fresh images before reusing a small collection.
 * On retakes the last completed test only affects which photos are shown,
 * never the fitted target. Both sessions already travel with the backup.
 */
export function nextPair(
  items: Art[],
  votes: Vote[],
  cats: Cat[],
  seed: number,
  previous: Vote[] = [],
): [Art, Art] {
  let pool = items.filter((x) => !cats.length || cats.includes(x.cat))
  if (pool.length < 2) pool = items
  if (pool.length < 2) throw new RangeError('The test requires two distinct images.')
  const lastTest = new Set(previous.flatMap(({ a, b }) => [a, b]))
  const round = votes.length
  const rand = randomSource(seed ^ Math.imul(round + 1, 0x9e3779b9))
  const target = profile(items, votes, [], [])
  const history = new Set(votes.map(({ a, b }) => key(a, b)))
  const recent = new Set(votes.slice(-2).flatMap(({ a, b }) => [a, b]))
  const lookup = new Map(items.map((x) => [x.id, x]))
  const exposure = new Map<string, number>()
  const categories = new Map<Cat, number>()
  const contrast = axes(0.5)
  for (const { a, b, choice } of votes) {
    const x = lookup.get(a),
      y = lookup.get(b)
    if (!x || !y) continue
    for (const { id, cat } of [x, y]) {
      exposure.set(id, (exposure.get(id) ?? 0) + 1)
      categories.set(cat, (categories.get(cat) ?? 0) + 1)
    }
    if (choice === 'a' || choice === 'b') {
      for (let i = 0; i < N; i++) contrast[i] += (x.v[i] - y.v[i]) ** 2
    }
  }
  const entries = pool.map((art) => ({
    art,
    loss: squared(art.v, target),
    seen: exposure.get(art.id) ?? 0,
    prior: Number(lastTest.has(art.id)),
    inCat: categories.get(art.cat) ?? 0,
  }))
  let best = -Infinity
  let pair: [Art, Art] | undefined
  for (let i = 0; i < entries.length; i++) {
    const x = entries[i],
      a = x.art
    for (let j = i + 1; j < entries.length; j++) {
      const y = entries[j],
        b = y.art
      if (a.id === b.id) continue
      const separation = distance(a.v, b.v)
      const fit = 1 - Math.sqrt((x.loss + y.loss) / (2 * N))
      const p = 1 / (1 + Math.exp(x.loss - y.loss))
      const uncertainty = 4 * p * (1 - p)
      let spread = 0
      for (let k = 0; k < N; k++) spread += (a.v[k] - b.v[k]) ** 2 / contrast[k]
      const information = uncertainty * Math.sqrt(spread / N)
      let value: number
      if (round < 6)
        value = separation + 0.18 * rand() // broad contrasts
      else if (round < 12)
        value = 0.7 * fit + information // preferred area, under-sampled axes
      else if (round < 16)
        value = fit + 0.45 * uncertainty + 0.2 * information // close calls
      else value = 1 - uncertainty + 0.4 * fit + 0.3 * separation // test strong predictions

      // Keep confidence checks on previously unseen pairs. No target labels
      // are attached to them, so users are free to contradict earlier choices.
      const penalty =
        (history.has(key(a.id, b.id)) ? 1000 : 0) +
        (a.cat !== b.cat ? 250 : 0) +
        (Number(recent.has(a.id)) + Number(recent.has(b.id))) * 60 +
        (x.inCat + y.inCat) * 6 +
        (x.seen + y.seen) * 8 +
        (x.prior + y.prior) * 3
      const score = value - penalty + rand() * 0.04
      if (score > best) {
        best = score
        pair = [a, b]
      }
    }
  }
  if (!pair) throw new RangeError('The test requires two distinct images.')
  return rand() < 0.5 ? pair : [pair[1], pair[0]]
}
