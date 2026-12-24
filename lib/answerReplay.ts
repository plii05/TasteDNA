import type { Vote } from './engine'
import { all, byId, chosen } from './gallery'
import { rankModels } from './evalRanking'

export const replayModels = ['single', 'pair', 'hybrid', 'multi'] as const
export const replayPrefixes = [5, 10, 15] as const
export type ReplayModel = (typeof replayModels)[number]
export type ReplayPrefix = (typeof replayPrefixes)[number]

type Side = 'a' | 'b'
type Reason = 'non_decisive' | 'training_overlap' | 'repeated'
type Forecast = { a: number; b: number; pick: Side; hit: boolean }
type Score = { hits: number; total: number; accuracy: number | null }
type Pair = { round: number; a: string; b: string; choice: Side }

export type ReplayResult = {
  format: 'TasteDNA/test-replay'
  version: 1
  seed: number
  status: 'ok' | 'no_training' | 'no_pairs'
  prefix: ReplayPrefix
  votes: Vote[]
  poolSize: number
  positiveCount: number
  excluded: { round: number; reason: Reason }[]
  order: Record<ReplayModel, string[]>
  rows: (Pair & { predictions: Record<ReplayModel, Forecast> })[]
  scores: Record<ReplayModel, Score>
}

function perModel<T>(get: (key: ReplayModel) => T) {
  return Object.fromEntries(replayModels.map((key) => [key, get(key)])) as Record<ReplayModel, T>
}

/**
 * Replay one completed test in question order with a single frozen training prefix.
 * Every shown training image, even if skipped, is excluded from all candidate lists.
 * Later choices never enter the rankings. Position 1 means the highest-ranked image.
 */
export function replayAnswers(input: Vote[], prefix: ReplayPrefix = 10): ReplayResult {
  if (
    !replayPrefixes.includes(prefix) ||
    !Array.isArray(input) ||
    input.length !== 20 ||
    !Array.from(input).every(
      (v) =>
        v &&
        typeof v.a === 'string' &&
        typeof v.b === 'string' &&
        Object.hasOwn(byId, v.a) &&
        Object.hasOwn(byId, v.b) &&
        v.a !== v.b &&
        ['a', 'b', 'both', 'none', 'skip'].includes(v.choice),
    )
  )
    throw new RangeError('Expected a complete TasteDNA test and a supported training split')

  const seed = 7041
  const votes = input.map(({ a, b, choice }) => ({ a, b, choice }))
  const train = votes.slice(0, prefix)
  const trained = new Set(train.flatMap(({ a, b }) => [a, b]))
  const positiveCount = new Set(chosen(train)).size
  const pool = all.filter((art) => !trained.has(art.id))
  const seen = new Set<string>()
  const excluded: ReplayResult['excluded'] = []
  const eligible: Pair[] = []

  for (let i = prefix; i < votes.length; i++) {
    const { a, b, choice } = votes[i]
    const round = i + 1
    if (choice !== 'a' && choice !== 'b') excluded.push({ round, reason: 'non_decisive' })
    else if (trained.has(a) || trained.has(b)) excluded.push({ round, reason: 'training_overlap' })
    else if (seen.has(a) || seen.has(b)) excluded.push({ round, reason: 'repeated' })
    else eligible.push({ round, a, b, choice })
    // A photo in an earlier skipped or rejected pair is also a repeat.
    seen.add(a)
    seen.add(b)
  }

  const status = !positiveCount ? 'no_training' : !eligible.length ? 'no_pairs' : 'ok'
  const ranking = status === 'ok' ? rankModels(pool, train, seed) : null
  const order = perModel((key) => (ranking ? ranking[key].map((art) => art.id) : []))
  const rows = !ranking
    ? []
    : eligible.map((pair) => ({
        ...pair,
        predictions: perModel<Forecast>((key) => {
          const a = order[key].indexOf(pair.a) + 1
          const b = order[key].indexOf(pair.b) + 1
          if (!a || !b) throw new RangeError('Held-out image missing from ranking')
          const pick = a < b ? 'a' : 'b'
          return { a, b, pick, hit: pick === pair.choice }
        }),
      }))
  const scores = perModel((key) => {
    const hits = rows.filter((row) => row.predictions[key].hit).length
    return { hits, total: rows.length, accuracy: rows.length ? hits / rows.length : null }
  })
  return {
    format: 'TasteDNA/test-replay',
    version: 1,
    seed,
    status,
    prefix,
    votes,
    poolSize: pool.length,
    positiveCount,
    excluded,
    order,
    rows,
    scores,
  }
}
