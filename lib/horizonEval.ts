// Offline paired replay. The app consumes only the aggregate JSON.
import reference from '../docs/feedback-eval.json'
import { mean, pairedCI, round } from './evalMetrics'
import { assess } from './evalV3'
import { cases, feedbackFixture } from './feedbackEval'
import { learnFeed } from './feedbackRank'
import { horizon } from './horizon'
import { rankV3 } from './rankV3'

type Scenario = (typeof cases)[number]
const { design } = reference
const { profiles, candidates, relevant, depth, seedBase, seedStride, fixedTime, diversity } = design
const openedRanks = [1, 4, 7]
const bootstrapSeed = seedBase + 10

export function horizonReplay(index: number) {
  const { seed, input, scenarios } = feedbackFixture(index)
  const base = rankV3(input).items
  const pool = input.pool.map((a) => a.id)
  if (seed !== seedBase + index * seedStride || pool.length !== candidates)
    throw Error('Mismatched v3.1 fixture')
  const run = (scenario: Scenario) => {
    const { feedback, truth } = scenarios[scenario]
    if (feedback.length !== 6 || truth.length !== relevant) throw Error('Unexpected feedback panel')
    const learned = learnFeed(base.slice(), feedback.slice().reverse(), input.now).items
    const explore = (viewed: string[]) =>
      horizon({
        items: learned.slice(),
        positive: input.positive,
        viewed,
        ratio: 'auto',
        suppress: true,
      })

    const before = assess(learned, pool, truth)
    const fresh = explore([])
    const after = assess(fresh.items, pool, truth)
    const changed = after.top.filter((id) => !before.top.includes(id)).length

    // Stress test repeat suppression separately. Freeze the v3.1 list and
    // mark known positions, without updating the learner or scoring relevance.
    const viewed = openedRanks.map((rank) => before.top[rank - 1])
    const revisit = explore(viewed)
    const repeatRate = (top: string[]) => top.filter((id) => viewed.includes(id)).length / depth
    const returning = revisit.items.slice(0, depth).map((a) => a.id)
    if (new Set(returning).size !== depth || returning.some((id) => !pool.includes(id)))
      throw Error('Invalid revisit list')
    return {
      baseline: before.scores,
      adaptive: after.scores,
      changed,
      quota: fresh.quota,
      inserted: fresh.inserted,
      revisit: { before: repeatRate(before.top), after: repeatRate(returning) },
    }
  }
  return { seed, steady: run('steady'), shift: run('shift'), noisy: run('noisy') }
}

export function summarizeHorizon(runs: ReturnType<typeof horizonReplay>[], scenario: Scenario) {
  if (!runs.length || new Set(runs.map((r) => r.seed)).size !== runs.length)
    throw Error('Expected distinct paired profiles')
  const rows = runs.map((r) => r[scenario])
  const average = (get: (row: (typeof rows)[number]) => number) => round(mean(rows.map(get)))
  const scores = (version: 'baseline' | 'adaptive') => ({
    ndcg: average((r) => r[version].ndcg),
    hitRate: average((r) => r[version].hitRate),
    precision: average((r) => r[version].precision),
    domains: average((r) => r[version].domains),
  })
  const counts = { better: 0, tied: 0, worse: 0 }
  for (const row of rows) {
    const delta = row.adaptive.ndcg - row.baseline.ndcg
    counts[Math.abs(delta) < 1e-12 ? 'tied' : delta > 0 ? 'better' : 'worse']++
  }
  return {
    baseline: scores('baseline'),
    adaptive: scores('adaptive'),
    changed: average((r) => r.changed),
    quota: average((r) => r.quota),
    inserted: average((r) => r.inserted),
    ndcgChange: pairedCI(
      rows.map((r) => r.adaptive.ndcg),
      rows.map((r) => r.baseline.ndcg),
      bootstrapSeed,
    ),
    counts,
    revisit: {
      before: average((r) => r.revisit.before),
      after: average((r) => r.revisit.after),
    },
  }
}

export function horizonBenchmark() {
  const runs = Array.from({ length: profiles }, (_, i) => horizonReplay(i))
  return {
    format: 'TasteDNA/horizon-evaluation',
    version: '3.2.0',
    simulated: true,
    design: {
      profiles,
      candidates,
      relevant,
      depth,
      feedback: 6,
      seedBase,
      seedStride,
      fixedTime,
      diversity,
      bootstrapSeed,
      openedRanks,
      baseline:
        'v3.1 feedbackFixture and learnFeed after six ratings. Same held-out works for both rankings.',
      adaptive:
        'v3.2 with automatic exploration, repeat suppression on, no domain focus and no opens in the held-out set.',
      labels: design.labels,
      steady: design.steady,
      shift: design.shift,
      noisy: design.noisy,
      metrics:
        'Means over profiles. Hit rate counts lists with a match, precision counts the share of matches and domains counts distinct categories in the top ten.',
      changed:
        'New works in the top ten compared with v3.1. Quota and inserted count planned and actual exploration slots.',
      ndcgChange:
        'v3.2 minus v3.1, paired 95% percentile bootstrap with 2000 profile resamples. Counts compare unrounded NDCG@10.',
      revisit:
        'Separate repeat test. Mark v3.1 ranks 1, 4 and 7 as opened, keep the learned order fixed, and compare the fraction of top-ten slots with those IDs.',
      limitations:
        'Synthetic ratings and shared visual features. Fixed opens do not model natural browsing. Results cannot establish user satisfaction.',
    },
    scenarios: {
      steady: summarizeHorizon(runs, 'steady'),
      shift: summarizeHorizon(runs, 'shift'),
      noisy: summarizeHorizon(runs, 'noisy'),
    },
  }
}
