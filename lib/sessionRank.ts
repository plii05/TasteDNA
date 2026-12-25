import type { Art } from './engine'
import { categories } from './gallery'

export type Arm = 'A' | 'B' | 'warmup'
export type Response = 'more' | 'skip' | 'less'
export type Act = Response | 'view' | 'open' | 'save' | 'unsave'
export type Choice = {
  art: Art
  before: number
  prediction: number
  exploration: number
  penalty: number
  seen: boolean
  opened: boolean
  saved: boolean
  response?: Response
}
export type Round = { arm: Arm; picks: Choice[] }
export const roundLimit = 7
export const batchSize = 6
const dimension = 8 + categories.length
const features = (a: Art) => [
  ...a.v.map((x) => (x - 0.5) * 1.3),
  ...categories.map((c) => Number(c === a.cat)),
]
const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0)

// A decision overrides weak interaction signals. Passive exposure never trains the model.
export function reward(row: Choice) {
  if (row.response === 'less') return -1
  if (row.response === 'skip') return -0.12
  if (row.response === 'more' || row.saved) return 1
  if (row.opened) return 0.18
  return 0
}

// Weighted ridge regression, updated by the Sherman–Morrison identity.
// Refit from completed batches. Changing a response leaves no stale contribution.
export function learn(rounds: Round[]) {
  const inverse = Array.from({ length: dimension }, (_, i) =>
    Array.from({ length: dimension }, (_, j) => Number(i === j) / 2),
  )
  const rhs = Array<number>(dimension).fill(0)
  const product = (x: number[]) => inverse.map((row) => dot(row, x))
  let observations = 0
  rounds.forEach(({ picks }, k) => {
    const w = 2 ** (-(rounds.length - 1 - k) / 3)
    for (const pick of picks) {
      const y = reward(pick)
      if (!pick.seen || !y) continue
      observations++
      const x = features(pick.art)
      const v = product(x),
        rate = w / (1 + w * dot(x, v))
      for (let i = 0; i < dimension; i++) {
        rhs[i] += w * x[i] * y
        for (let j = 0; j < dimension; j++) inverse[i][j] -= rate * v[i] * v[j]
      }
    }
  })
  const coefficients = product(rhs)
  return (a: Art) => {
    const x = features(a)
    return {
      prediction: Math.max(-1, Math.min(1, dot(x, coefficients))),
      exploration: observations ? 0.14 * Math.sqrt(Math.max(0, dot(x, product(x)))) : 0,
    }
  }
}

// The base sequence is frozen at launch. Both arms draw from the same remaining
// candidates. B explores only the first 72, so tail items cannot leap to the top.
export function nextBatch(base: Art[], past: Round[], arm: Arm): Round {
  const picks: Choice[] = []
  if (past.length >= roundLimit) return { arm, picks }
  const used = new Set(past.flatMap((r) => r.picks.map((p) => p.art.id)))
  const estimate = learn(past)
  const candidates: Choice[] = []
  for (const art of base) {
    if (used.has(art.id)) continue
    used.add(art.id)
    candidates.push({
      art,
      before: candidates.length + 1,
      ...estimate(art),
      penalty: 0,
      seen: false,
      opened: false,
      saved: false,
    })
    if (candidates.length === 72) break
  }
  const adapt = arm === 'B' && past.some((r) => r.picks.some((p) => p.seen && reward(p)))
  while (candidates.length && picks.length < batchSize) {
    let best = -Infinity,
      place = 0
    if (adapt)
      candidates.forEach((row, i) => {
        const a = row.art
        row.penalty = picks.reduce((max, p) => {
          const d = a.v.reduce((s, v, j) => s + (v - p.art.v[j]) ** 2, 0)
          return Math.max(max, 0.09 * Number(a.cat === p.art.cat) + 0.13 * Math.exp(-4 * d))
        }, 0)
        const score =
          0.54 / (1 + (row.before - 1) / 16) + 0.72 * row.prediction + row.exploration - row.penalty
        if (score > best) {
          best = score
          place = i
        }
      })
    picks.push(candidates.splice(place, 1)[0])
  }
  return { arm, picks }
}

export function record(round: Round, id: string, act: Act): Round {
  const current = round.picks.find((p) => p.art.id === id)
  if (!current || (act === 'view' && current.seen) || (act === 'unsave' && !current.saved))
    return round
  const row = { ...current, seen: true }
  if (act === 'open') row.opened = true
  if (act === 'save' || act === 'unsave') row.saved = act === 'save'
  if (act === 'skip' || act === 'more' || act === 'less')
    row.response = row.response === act ? undefined : act
  return { ...round, picks: round.picks.map((p) => (p === current ? row : p)) }
}

export function measures(rounds: Round[]) {
  const shown = rounds.flatMap((r) => r.picks).filter((p) => p.seen)
  const views = shown.length
  const rate = (n: number) => (views ? n / views : null)
  const opens = shown.filter((p) => p.opened).length
  const saves = shown.filter((p) => p.saved).length
  const fromOpen = shown.filter((p) => p.saved && p.opened).length
  const skips = shown.filter((p) => p.response === 'skip').length
  const negatives = shown.filter((p) => p.response === 'less').length
  const positives = shown.filter((p) => p.response === 'more').length
  let pairs = 0,
    spread = 0
  for (let i = 0; i < shown.length; i++)
    for (let j = 0; j < i; j++) {
      pairs++
      spread += Math.sqrt(
        shown[i].art.v.reduce((s, x, k) => s + (x - shown[j].art.v[k]) ** 2, 0) / 8,
      )
    }
  return {
    views,
    opens,
    saves,
    fromOpen,
    skips,
    negatives,
    positives,
    openRate: rate(opens),
    saveRate: rate(saves),
    openAndSaveRate: opens ? fromOpen / opens : null,
    skipRate: rate(skips),
    negativeRate: rate(negatives),
    categories: new Set(shown.map((p) => p.art.cat)).size,
    diversity: pairs ? spread / pairs : null,
  }
}

// Reorder only B's actually viewed works by their original remaining-pool positions.
// This is an order diagnostic on a selected subset, not a counterfactual estimate.
export function replay(rounds: Round[]) {
  let base = 0,
    adaptive = 0,
    compared = 0
  const gain = (p: Choice) => Number(p.response === 'more' || (p.saved && !p.response))
  const dcg = (picks: Choice[]) => picks.reduce((sum, p, i) => sum + gain(p) / Math.log2(i + 2), 0)
  for (const r of rounds) {
    if (r.arm !== 'B') continue
    const viewed = r.picks.filter((p) => p.seen)
    const ideal = dcg(viewed.slice().sort((a, b) => gain(b) - gain(a)))
    if (!ideal || viewed.length < 2 || viewed.every(gain)) continue
    base += dcg(viewed.slice().sort((a, b) => a.before - b.before)) / ideal
    adaptive += dcg(viewed) / ideal
    compared++
  }
  return {
    compared,
    base: compared ? base / compared : null,
    adaptive: compared ? adaptive / compared : null,
  }
}

// No IDs, embeddings, timestamps, queries or profile information in the export.
export function report(rounds: Round[], poolSize: number) {
  const total = measures(rounds)
  return {
    format: 'TasteDNA/local-session-v1',
    scope: 'one local session, descriptive only',
    poolSize,
    replay: replay(rounds),
    coverage: poolSize ? total.views / poolSize : null,
    total,
    A: measures(rounds.filter((r) => r.arm === 'A')),
    B: measures(rounds.filter((r) => r.arm === 'B')),
    batches: rounds.map((r, i) => ({ number: i + 1, arm: r.arm, ...measures([r]) })),
  }
}

// One calibration batch, then three independently randomized AB/BA pairs.
export function schedule(random: () => number = Math.random): Arm[] {
  const order: Arm[] = ['warmup']
  for (let i = 1; i < roundLimit; i += 2)
    if (random() < 0.5) order.push('A', 'B')
    else order.push('B', 'A')
  return order
}
