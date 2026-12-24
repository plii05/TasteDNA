// Offline replay only. UI imports the generated summary, never the simulator.
import { split } from '../scripts/simulate'
import { profile, type Art, type Vote } from './engine'
import { mean, pairedCI, round } from './evalMetrics'
import { dot, rng, shuffle } from './evalRanking'
import { assess } from './evalV3'
import type { FeedbackEntry, Reason } from './feedbackMemory'
import { learnFeed } from './feedbackRank'
import { all, byId, chosen, proto, vectors } from './gallery'
import { rankV3, type RankInput } from './rankV3'

const clock = Date.UTC(2026, 11, 23)
const day = 86400000
const profiles = 64
const seedBase = 310123
const stride = 101
const steps = [0, 1, 3, 6] as const
const count = steps.at(-1)!
const depth = 10
const facets = ['color', 'light', 'layout', 'mood', 'subject'] as const
type Facet = (typeof facets)[number]
export const cases = ['steady', 'shift', 'noisy'] as const
type Scenario = (typeof cases)[number]
const topics = Object.keys(proto).slice(24, 49)
const ids = (rows: Art[]) => rows.map((a) => a.id)

// Model latent preferences with two independent, directed attributes, one
// dominant. A user's utility never reads base ranks, learner scores, similarity
// to feedback works or labels from any other user. Standardize on train only.
function judge(seed: number, train: Art[]) {
  const rand = rng(seed)
  const [first, second] = shuffle([...facets], rand)
  const sign = () => (rand() < 0.5 ? 1 : -1)
  const warmth = sign(),
    symmetry = sign(),
    modernity = sign()
  const topic = proto[topics[Math.floor(rand() * topics.length)]]
  const raw: Record<Facet, (a: Art) => number> = {
    color: (a) => a.v[0] + 0.7 * warmth * a.v[1],
    light: (a) => a.v[2],
    layout: (a) => a.v[3] + 0.7 * symmetry * a.v[4],
    mood: (a) => a.v[7] + 0.5 * modernity * a.v[5],
    subject: (a) => dot(vectors[a.id], topic),
  }
  function criterion(k: Facet) {
    const x = train.map(raw[k]),
      m = mean(x),
      sd = Math.sqrt(mean(x.map((v) => (v - m) ** 2))) || 1
    const direction = sign()
    return (a: Art) => (direction * (raw[k](a) - m)) / sd
  }
  const primary = criterion(first),
    secondary = criterion(second)
  const preferences = new Map(
    all.map((a) => {
      const x = primary(a),
        y = 0.65 * secondary(a)
      const score = x + y + 0.5 * (rand() + rand() + rand() - 1.5)
      const reason = Math.abs(x) >= Math.abs(y) ? first : second
      return [a.id, { score, reason }]
    }),
  )
  const score = (a: Art) => preferences.get(a.id)!.score
  const reason = (a: Art) => preferences.get(a.id)!.reason
  const sort = (pool: Art[]) => pool.slice().sort((a, b) => score(b) - score(a))
  return { score, reason, sort }
}

type Judge = ReturnType<typeof judge>
type Observation = { id: string; at: number; reason: Reason; direction: 1 | -1 }

// Obtain three distinctly positive and three distinctly negative reactions.
// Each is the first matching work in an independent recommendation pool.
// Balancing the sample is deliberate, not an estimate of actual user behavior.
function observations(shown: Art[], current: Judge, seed: number) {
  const rand = rng(seed),
    used = new Set<string>()
  const initial = rand() < 0.5 ? 1 : -1
  const result: Observation[] = []
  for (let i = 0; i < count; i++) {
    const direction = (i % 2 ? -initial : initial) as 1 | -1
    const selected = shown.find((a) => !used.has(a.id) && current.score(a) * direction > 0.5)
    if (!selected) throw Error('Feedback panel lacks sufficient positive or negative observations')
    used.add(selected.id)
    result.push({
      id: selected.id,
      at: clock - (count - 1 - i) * day,
      direction,
      reason: rand() < 0.25 ? 'overall' : current.reason(selected),
    })
  }
  return result
}

function marks(rows: Observation[], flipped: number[] = []): FeedbackEntry[] {
  return rows.map(({ id, at, reason, direction }, i) => ({
    id,
    at,
    marks: { [reason]: flipped.includes(i) ? -direction : direction },
  }))
}

export function feedbackFixture(index: number) {
  const seed = seedBase + index * stride
  const { train, repeat, test } = split(seed)
  const historyPool = shuffle(train, rng(seed + 1)),
    calibration = shuffle(repeat, rng(seed + 2))
  const old = judge(seed + 3, train),
    fresh = judge(seed + 4, train)
  const likes = old.sort(historyPool.slice(0, 12)).slice(0, 3)
  const hidden = old.sort(historyPool.slice(12, 24)).slice(-3)
  const history = [24, 10].map((age, i) => {
    const panel = historyPool.slice(24 + 40 * i, 64 + 40 * i)
    const votes: Vote[] = Array.from({ length: 20 }, (_, j) => {
      const a = panel[2 * j],
        b = panel[2 * j + 1]
      return { a: a.id, b: b.id, choice: old.score(a) > old.score(b) ? 'a' : 'b' }
    })
    return {
      kind: 'test' as const,
      effective: 20,
      cats: [],
      at: clock - age * day,
      ids: [...chosen(votes), ...ids(likes)],
      target: profile(train, votes, ids(likes), ids(hidden)),
    }
  })
  const recent = Array.from(
    { length: 8 },
    (_, i) => old.sort(calibration.slice(i * 6, i * 6 + 6))[0],
  )
  const last = history.at(-1)!
  const input: RankInput = {
    pool: shuffle(test, rng(seed + 5)),
    positive: last.ids.map((id) => byId[id]),
    target: last.target,
    exclude: ids(train),
    history,
    recentIds: ids(recent),
    diversity: 0.35,
    now: clock,
  }
  // The six works are never part of the candidate universe. All methods,
  // including v3.0, must return exactly the same 304 held-out candidate IDs.
  const panel = rankV3({ ...input, pool: calibration.slice(48) }).items
  const stable = observations(panel, old, seed + 6),
    shifted = observations(panel, fresh, seed + 6)
  const flipped = shuffle(
    shifted.map((_, i) => i),
    rng(seed + 7),
  ).slice(0, 2)
  const truth = (judge: Judge) => ids(judge.sort(input.pool).slice(0, Math.round(test.length / 8)))
  const future = truth(fresh)
  return {
    seed,
    input,
    panel: ids(panel),
    scenarios: {
      steady: { truth: truth(old), feedback: marks(stable) },
      shift: { truth: future, feedback: marks(shifted) },
      noisy: { truth: future, feedback: marks(shifted, flipped) },
    },
  }
}

export function feedbackReplay(index: number) {
  const { seed, input, scenarios } = feedbackFixture(index)
  const base = rankV3(input).items
  const candidates = ids(input.pool)
  const before = new Set(ids(base.slice(0, depth)))
  const run = (scenario: Scenario) => {
    const { truth, feedback } = scenarios[scenario]
    return steps.map((step) => {
      const rows =
        step === 0 ? base : learnFeed(base.slice(), feedback.slice(0, step).reverse(), clock).items
      const { scores, top } = assess(rows, candidates, truth)
      return { ...scores, changed: top.filter((id) => !before.has(id)).length }
    })
  }
  return { seed, steady: run('steady'), shift: run('shift'), noisy: run('noisy') }
}

export function summarizeFeedback(runs: ReturnType<typeof feedbackReplay>[], scenario: Scenario) {
  if (!runs.length || new Set(runs.map((r) => r.seed)).size !== runs.length)
    throw Error('Expected distinct paired profiles')
  return steps.map((step, j) => {
    const after = runs.map((r) => r[scenario][j])
    const baseline = runs.map((r) => r[scenario][0].ndcg)
    const ndcg = after.map((row) => row.ndcg)
    const counts = { better: 0, tied: 0, worse: 0 }
    ndcg.forEach((x, i) => {
      const d = x - baseline[i]
      counts[Math.abs(d) < 1e-12 ? 'tied' : d > 0 ? 'better' : 'worse']++
    })
    const average = (key: keyof (typeof after)[number]) => round(mean(after.map((r) => r[key])))
    return {
      step,
      ndcg: average('ndcg'),
      precision: average('precision'),
      hitRate: average('hitRate'),
      domains: average('domains'),
      changed: average('changed'),
      ndcgChange: pairedCI(ndcg, baseline, seedBase + 10),
      counts,
    }
  })
}

export function feedbackBenchmark() {
  const runs = Array.from({ length: profiles }, (_, i) => feedbackReplay(i))
  return {
    format: 'TasteDNA/feedback-evaluation',
    version: '3.1.0',
    simulated: true,
    design: {
      profiles,
      candidates: all.length / 2,
      relevant: Math.round(all.length / 16),
      depth,
      steps,
      seedBase,
      seedStride: stride,
      fixedTime: new Date(clock).toISOString(),
      diversity: 0.35,
      split:
        'Per category, 25% for history, 25% for browsing and separate feedback, 50% for held-out ranking.',
      baseline:
        'Frozen rankV3 after two quizzes, three favorites, three hides and eight opens. learnFeed reranks only the unseen works.',
      labels:
        'Top eighth by independent simulated utility from two latent directed attributes plus item noise. Uses shared visual features, not ranking outputs.',
      feedback:
        'Three positive and three negative reactions, alternating signs over six days. First matching works in a separate v3 panel. One reason per work, either a dominant attribute or overall.',
      steady: 'Same preference as the past history and browsing.',
      shift: 'Fresh preference after the last eight opens.',
      noisy: 'Same shift with exactly two of six directions flipped at random per profile.',
      changed: 'Mean number of new entries in the top ten relative to no feedback.',
      ndcgChange:
        'Difference from zero feedback. Paired 95% percentile bootstrap, 2000 resamples of 64 profiles. Counts use unrounded paired NDCG.',
      limitations:
        'Synthetic balanced feedback, repeated seeds across conditions, and shared catalog attributes. Not evidence of conversion, real-world learning speed or user satisfaction.',
    },
    scenarios: {
      steady: summarizeFeedback(runs, 'steady'),
      shift: summarizeFeedback(runs, 'shift'),
      noisy: summarizeFeedback(runs, 'noisy'),
    },
  }
}
