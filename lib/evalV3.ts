// Offline simulation only. Do not import this module into a client bundle.
import { simulator, split, styles } from '../scripts/simulate'
import type { Entry } from './archive'
import { profile, type Art } from './engine'
import { binaryRanking, mean, pairedCI, round } from './evalMetrics'
import { dot, rng, shuffle } from './evalRanking'
import { all, byId, chosen, personalized, vectors } from './gallery'

export const scenarios = ['cold', 'steady', 'shift'] as const
export type Scenario = (typeof scenarios)[number]
export const profiles = 96
export const seedBase = 300900
const clock = Date.UTC(2026, 11, 22, 4)
const depth = 10
const diversity = 0.35
const methods = ['classic', 'fusion'] as const
const metrics = ['ndcg', 'precision', 'hitRate', 'diversity', 'domains'] as const
type Metric = (typeof metrics)[number]
type Measure = Record<Metric, number>
type Input = {
  pool: Art[]
  target: number[]
  positive: Art[]
  exclude: string[]
  muted: string[]
  diversity: number
  recentIds: string[]
  history: Entry[]
  now: number
}
export type Ranker = (args: Input) => { items: Art[] }

const ids = (rows: Art[]) => rows.map((a) => a.id)
type Judge = ReturnType<typeof simulator>
const favorites = (pool: Art[], judge: Judge, n: number) =>
  pool
    .slice()
    .sort((a, b) => judge.score(b) - judge.score(a))
    .slice(0, n)

// Each non-cold seed sees exactly the same historical test choices in the steady and
// shift scenarios. Only the source of recent opens and future labels changes.
export function fixture(index: number, scenario: Scenario) {
  const seed = seedBase + index * 97
  const kind = styles[index % styles.length]
  const past = simulator(seed + 1, kind)
  const current = scenario === 'shift' ? simulator(seed + 2, kind) : past
  const partitions = split(seed + 3)
  const train = shuffle(partitions.train, rng(seed + 4))
  const browse = shuffle(partitions.repeat, rng(seed + 5))
  const candidates = shuffle(partitions.test, rng(seed + 6))
  const old = scenario !== 'cold'
  const selected = favorites(train.slice(0, 12), past, 3)
  const hidden = old
    ? train
        .slice(132, 144)
        .sort((a, b) => past.score(a) - past.score(b))
        .slice(0, 3)
    : []
  const history: Entry[] = []
  const seen = [...hidden, ...selected]
  if (old)
    for (const [day, age] of [28, 16, 4].entries()) {
      const start = 12 + day * 40
      const shown = train.slice(start, start + 40)
      const votes = Array.from({ length: 20 }, (_, i) =>
        past.decide(shown[i * 2], shown[i * 2 + 1]),
      )
      seen.push(...shown)
      history.push({
        kind: 'test',
        effective: 20,
        cats: [],
        at: clock - age * 86400000,
        ids: [...chosen(votes), ...ids(selected)],
        target: profile(all, votes, ids(selected), ids(hidden)),
      })
    }

  // Click simulation: take the favorite of each of eight disjoint six-work panels.
  // Neither the browse pool nor any past test item can become a future candidate.
  const recent = old
    ? Array.from({ length: 8 }, (_, i) => favorites(browse.slice(i * 6, i * 6 + 6), current, 1)[0])
    : []
  const last = history.at(-1)
  const input: Input = {
    pool: [...candidates, ...seen],
    target: last?.target ?? profile(all, [], ids(selected), []),
    positive: last ? last.ids.map((id) => byId[id]) : selected,
    exclude: ids(seen),
    muted: [],
    diversity,
    recentIds: ids(recent),
    history,
    now: clock,
  }
  // Only the simulator constructs labels. Neither ranking function receives them.
  const truth = ids(favorites(candidates, current, Math.round(candidates.length / 8)))
  return { input, seed, kind, truth, candidates: ids(candidates) }
}

export function assess(rows: Art[], candidates: string[], truth: string[]) {
  const pool = new Set(candidates)
  if (
    pool.size !== candidates.length ||
    rows.length !== pool.size ||
    new Set(ids(rows)).size !== pool.size ||
    rows.some((a) => !pool.has(a.id)) ||
    truth.some((id) => !pool.has(id)) ||
    new Set(truth).size !== truth.length
  )
    throw new Error('Candidate sets must agree and contain distinct holdout works')
  const list = rows.slice(0, depth)
  const top = ids(list)
  const { ndcg, precision, hitRate } = binaryRanking(top, new Set(truth), depth)
  const gaps: number[] = []
  for (const [i, a] of list.entries())
    for (const b of list.slice(0, i)) gaps.push(1 - dot(vectors[a.id], vectors[b.id]))
  const scores: Measure = {
    ndcg,
    precision,
    hitRate,
    diversity: mean(gaps),
    domains: new Set(list.map((a) => a.cat)).size,
  }
  return { top, scores }
}
export function replay(i: number, scenario: Scenario, rank: Ranker) {
  const { seed, kind, input, truth, candidates } = fixture(i, scenario)
  const classic = assess(
    personalized(input.pool, input.target, input.positive, input.exclude, input.diversity),
    candidates,
    truth,
  )
  const fusion = assess(rank(input).items, candidates, truth)
  return { seed, kind, truth, recent: input.recentIds, classic, fusion }
}

type Replay = ReturnType<typeof replay>
export function summarizeV3(runs: Replay[], seed: number) {
  if (!runs.length || new Set(runs.map((run) => run.seed)).size !== runs.length)
    throw Error('Expected one observation per seed')
  const average = (side: (typeof methods)[number]) =>
    Object.fromEntries(
      metrics.map((k) => [k, round(mean(runs.map((row) => row[side].scores[k])))]),
    ) as Measure
  const counts = { better: 0, tied: 0, worse: 0 }
  for (const row of runs) {
    const d = row.fusion.scores.ndcg - row.classic.scores.ndcg
    counts[Math.abs(d) < 1e-12 ? 'tied' : d > 0 ? 'better' : 'worse']++
  }
  return {
    classic: average('classic'),
    fusion: average('fusion'),
    ndcgChange: pairedCI(
      runs.map((row) => row.fusion.scores.ndcg),
      runs.map((row) => row.classic.scores.ndcg),
      seed,
    ),
    counts,
    runs,
  }
}
export function benchmarkV3(rank: Ranker) {
  const byScenario = (scenario: Scenario) =>
    summarizeV3(
      Array.from({ length: profiles }, (_, i) => replay(i, scenario, rank)),
      seedBase + scenarios.indexOf(scenario),
    )
  return {
    format: 'TasteDNA/ranking-evaluation',
    version: 3,
    simulated: true,
    dataSource: 'Bundled artwork and simulated preferences',
    arms: { classic: 'v2.9 personalized', fusion: 'v3.0 rankV3' },
    design: {
      seedBase,
      seedStride: 97,
      fixedTime: new Date(clock).toISOString(),
      profiles,
      profilesPerKind: profiles / styles.length,
      kinds: styles,
      works: all.length,
      candidates: all.length / 2,
      relevant: Math.round(all.length / 16),
      depth,
      diversity,
      labels:
        'Top eighth by the simulator on a stratified half-gallery holdout. Training and browsing each use a separate quarter.',
      cold: 'Three selected works from a 12-work panel.',
      steady:
        'Three past tests of 20 choices, three favorites, three hides and eight subsequent opens under a stable preference.',
      shift:
        'Same old profile as steady. Recent opens and holdout labels use a fresh simulated preference of the same type.',
      ndcgChange:
        'Fusion minus classic. Paired percentile bootstrap, 2000 resamples per scenario, 95% interval.',
      limitations:
        'Repeated seeds across scenarios. Simulated judgments and recommendations share image features. Offline results cannot establish real-world conversion or satisfaction.',
    },
    scenarios: {
      cold: byScenario('cold'),
      steady: byScenario('steady'),
      shift: byScenario('shift'),
    },
  }
}
