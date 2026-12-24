// All preference labels here are simulated. The photos are the real bundled gallery.
import { nextPair, profile, type Art, type Vote } from '../lib/engine'
import { all, byId, categories, chosen, personalized, proto, vectors } from '../lib/gallery'
import { dot, gap, rankModels, rng, shuffle, type Model } from '../lib/evalRanking'
import { listMetrics, mean, round, pairedCI, type Metrics } from '../lib/evalMetrics'
import { interests } from '../lib/interests'
import { discover } from '../lib/discovery'

export const SEED = 721930
export const N = 96,
  PANEL = 192
export const steps = [5, 10, 20, 30] as const
export const policies = ['adaptive', 'randomPair', 'contrast', 'uncertain'] as const
export const styles = ['visual', 'semantic', 'mixed'] as const
type Policy = (typeof policies)[number]
type Kind = (typeof styles)[number]
export type Strategy = Model | 'comfort' | 'explore'
const concepts = Object.keys(proto).slice(0, 24)
const rounds = Math.max(...steps)
const cycles = Math.ceil(rounds / categories.length)
const domains = categories.map((cat) => all.filter((a) => a.cat === cat))
if (domains.flat().length !== all.length) throw Error('Unknown gallery domain')
for (const rows of domains) {
  // Each pool needs enough distinct pairs even when its domain is drawn first
  // in every cycle. Each holdout must also admit same-domain pairing.
  if (rows.length % 4 || rows.length / 4 < cycles * 2)
    throw Error('Each domain must split into four equal quarters with enough training pairs')
}
// Keep the original 1:1:2 split and top-eighth definition of relevance when
// categories have different numbers of images.
export const sampling = {
  works: all.length,
  domains: categories.length,
  train: all.length / 4,
  retest: all.length / 4,
  heldOut: all.length / 2,
  probes: all.length / 4,
  relevant: Math.round(all.length / 16),
}
const keys = <T extends object>(x: T) => Object.keys(x) as (keyof T)[]
const record = <K extends string | number, V>(ks: readonly K[], f: (k: K) => V) =>
  Object.fromEntries(ks.map((k) => [k, f(k)])) as Record<K, V>

// No fitted model's scores are used as labels. These three rules intentionally
// cover different assumptions, but share the catalog features with rankers.
export function simulator(seed: number, kind: Kind) {
  const rnd = rng(seed)
  const ideal = Array.from({ length: 5 }, () => rnd())
  const weights = Array.from({ length: 5 }, () => 0.1 + rnd() ** 2)
  const [first, second] = shuffle(concepts, rnd)
  const pixel = (a: Art) => -ideal.reduce((s, v, k) => s + weights[k] * Math.abs(v - a.v[k]), 0)
  const topic = (a: Art) =>
    dot(vectors[a.id], proto[first]) + 0.35 * dot(vectors[a.id], proto[second])
  // Different latent utility scales, standardized for simulation only.
  function z(f: (a: Art) => number) {
    const values = all.map(f)
    const m = mean(values),
      sd = Math.sqrt(mean(values.map((x) => (x - m) ** 2))) || 1
    return values.map((v) => (v - m) / sd)
  }
  const v = z(pixel),
    s = z(topic)
  const utility = new Map(
    all.map((a, i) => {
      const u = kind === 'visual' ? v[i] : kind === 'semantic' ? s[i] : Math.max(v[i], s[i])
      return [a.id, u + 0.38 * (rnd() + rnd() + rnd() - 1.5)]
    }),
  )
  const score = (a: Art) => utility.get(a.id)!
  const decide = (a: Art, b: Art): Vote => ({
    a: a.id,
    b: b.id,
    choice: score(a) > score(b) ? 'a' : 'b',
  })
  return { score, decide }
}

export function split(seed: number) {
  const rand = rng(seed)
  const train: Art[] = [],
    repeat: Art[] = [],
    test: Art[] = []
  for (const domain of domains) {
    const rows = shuffle(domain, rand)
    const n = rows.length / 4
    train.push(...rows.slice(0, n))
    repeat.push(...rows.slice(n, 2 * n))
    test.push(...rows.slice(2 * n))
  }
  return { train, repeat, test }
}
export function referencePanel() {
  const wins = new Map(all.map((a) => [a.id, 0]))
  for (let i = 0; i < PANEL; i++) {
    const { decide } = simulator(SEED + 100000 + i, styles[i % 3])
    const rand = rng(SEED + 200000 + i)
    for (const domain of domains) {
      const rows = shuffle(domain, rand)
      for (let j = 0; j < rows.length; j += 2) {
        const v = decide(rows[j], rows[j + 1])
        const id = v.choice === 'a' ? v.a : v.b
        wins.set(id, wins.get(id)! + 1)
      }
    }
  }
  return wins
}

type Decide = ReturnType<typeof simulator>['decide']
export function training(pool: Art[], seed: number, decide: Decide, policy: Policy) {
  const votes: Vote[] = []
  const random = rng(seed)
  const order = Array.from({ length: cycles }, () => shuffle(categories, random)).flat()
  let remaining = pool
  for (let i = 0; i < rounds; i++) {
    let pair: [Art, Art]
    if (policy === 'adaptive') pair = nextPair(pool, votes, [], seed)
    else {
      const items = shuffle(
        remaining.filter((a) => a.cat === order[i]),
        random,
      )
      pair = [items[0], items[1]]
      if (policy !== 'randomPair') {
        const target = profile(pool, votes, [], [])
        let best = -Infinity
        for (const [n, a] of items.entries())
          for (const b of items.slice(n + 1)) {
            const val =
              policy === 'contrast'
                ? gap(a.v, b.v)
                : -Math.abs(gap(a.v, target) ** 2 - gap(b.v, target) ** 2)
            if (val > best) {
              best = val
              pair = [a, b]
            }
          }
      }
    }
    if (!pair.every((a) => remaining.includes(a))) throw Error('Repeated training image')
    votes.push(decide(...pair))
    remaining = remaining.filter((a) => !pair.includes(a))
  }
  return votes
}

type Row = { metrics: Metrics; ids: string[] }
export function simulate(i: number, pop: Map<string, number>) {
  const seed = SEED + 97 * i
  const kind = styles[i % 3]
  const user = simulator(seed + 1, kind)
  const { train, repeat, test } = split(seed + 2)
  const truth = new Set(
    [...test]
      .sort((a, b) => user.score(b) - user.score(a))
      .slice(0, sampling.relevant)
      .map((a) => a.id),
  )
  const probes = Array.from({ length: test.length / 2 }, (_, j) =>
    user.decide(test[2 * j], test[2 * j + 1]),
  )
  const popular = [...test].sort((a, b) => pop.get(b.id)! - pop.get(a.id)!)
  const runs = record(policies, (p) => training(train, seed + 3, user.decide, p))
  const independent = training(repeat, seed + 4, user.decide, 'adaptive')
  const results = record(steps, (n) => {
    const votes = runs.adaptive.slice(0, n)
    const likes = chosen(votes).map((id) => byId[id])
    const vector = profile(all, votes, [], [])
    const base = rankModels(test, votes, seed + 5)
    const orders = {
      ...base,
      popular,
      comfort: discover(base.hybrid, vector, likes, 'comfort', [], seed),
      explore: discover(base.hybrid, vector, likes, 'explore', [], seed),
    }
    const models = record(keys(orders), (k) => {
      const rows = orders[k]
      if (
        rows.length !== test.length ||
        new Set(rows).size !== test.length ||
        !rows.every((a) => test.includes(a))
      )
        throw Error('Test pool mismatch')
      return {
        ids: rows.slice(0, 10).map((a) => a.id),
        metrics: listMetrics(rows, truth, probes, votes),
      }
    })
    const active = record(policies, (p) => {
      if (p === 'adaptive') return models.hybrid.metrics
      const v = runs[p].slice(0, n)
      const ranking = personalized(
        test,
        profile(all, v, [], []),
        chosen(v).map((id) => byId[id]),
        [],
        0.35,
      )
      return listMetrics(ranking, truth, probes, v)
    })
    const replica = independent.slice(0, n)
    const vector2 = profile(all, replica, [], [])
    const ranking2 = personalized(
      test,
      vector2,
      chosen(replica).map((id) => byId[id]),
      [],
      0.35,
    )
    const topIds = new Set(models.hybrid.ids)
    const overlap = ranking2.slice(0, 10).filter((a) => topIds.has(a.id)).length
    return {
      models,
      active,
      clusters: interests(likes).length,
      stability: 1 - gap(vector, vector2),
      jaccard: overlap / (20 - overlap),
    }
  })
  return { i, kind, seed, results, truth: [...truth], train: runs.adaptive }
}
type Run = ReturnType<typeof simulate>
function aggregate(rows: Row[], vs: Row[], seed: number) {
  const m = record(keys(rows[0].metrics), (k) => round(mean(rows.map((x) => x.metrics[k]))))
  const toNdcg = (row: Row) => row.metrics.ndcg
  return {
    ...m,
    coverage: round(new Set(rows.flatMap((x) => x.ids)).size / all.length),
    ci: pairedCI(rows.map(toNdcg), vs.map(toNdcg), seed),
  }
}
export function summarize(runs: Run[]) {
  const first = runs[0]
  return record(steps, (n) => {
    const rows = runs.map((x) => x.results[n])
    const vs = rows.map((r) => r.models.hybrid)
    const models = record(keys(rows[0].models), (k) =>
      aggregate(
        rows.map((row) => row.models[k]),
        vs,
        SEED + n,
      ),
    )
    const active = record(policies, (p) => ({
      accuracy: round(mean(rows.map((r) => r.active[p].accuracy))),
      ndcg: round(mean(rows.map((r) => r.active[p].ndcg))),
      ci: pairedCI(
        rows.map((r) => r.active[p].ndcg),
        vs.map((r) => r.metrics.ndcg),
        SEED + n,
      ),
    }))
    return {
      models,
      active,
      splitCount: rows.filter((r) => r.clusters > 1).length,
      stability: round(mean(rows.map((r) => r.stability))),
      jaccard: round(mean(rows.map((r) => r.jaccard))),
      example: {
        i: first.i,
        kind: first.kind,
        seed: first.seed,
        truth: first.truth,
        picks: chosen(first.train.slice(0, n)),
        top: record(keys(models), (k) => first.results[n].models[k].ids),
      },
    }
  })
}
export function runExperiments() {
  const pop = referencePanel()
  const runs = Array.from({ length: N }, (_, i) => simulate(i, pop))
  const report = {
    version: 1,
    source: 'simulation',
    seed: SEED,
    profiles: N,
    referenceProfiles: PANEL,
    sampling,
    steps,
    cohorts: {
      all: summarize(runs),
      ...record(styles, (k) => summarize(runs.filter((r) => r.kind === k))),
    },
  }
  return { report, runs }
}
