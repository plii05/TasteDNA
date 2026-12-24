import {
  blankCount as blank,
  dateShift as shift,
  pulseModes as modes,
  rankingExperiment,
  varietyExperiment,
  type Experiment,
} from './pulseTypes'
import type { Counter, Day, Mode, Reason, Step, Subject } from './pulseTypes'

// Event totals and people are intentionally separate. One participant can view many works.
export type Totals = Counter & {
  people: number
  exposed: number
  openers: number
  savers: number
  converters: number
}
export type PulseSummary = {
  experiment: Experiment
  from: string
  to: string
  span: number
  totals: Totals
  steps: Record<Step, number>
  completed: number
  quickExposed: number
  funnel: [number, number, number, number]
  modes: Partial<Record<Mode, Totals>>
  trend: (Totals & { date: string })[]
  feedback: Record<Reason, number>
  retention: { day: number; eligible: number; returned: number }[]
  arms: Partial<Record<'A' | 'B', Totals>>
  effect: { diff: number; low: number; high: number } | null
}

const empty = (): Totals => ({
  ...blank(),
  people: 0,
  exposed: 0,
  openers: 0,
  savers: 0,
  converters: 0,
})

function add(target: Counter, counts: Counter) {
  target.views += counts.views
  target.opens += counts.opens
  target.saves += counts.saves
  target.both += counts.both
}

function participant(target: Totals, counts: Counter) {
  add(target, counts)
  target.people++
  if (counts.views) target.exposed++
  if (counts.opens) target.openers++
  if (counts.saves) target.savers++
  if (counts.both) target.converters++
}

// Independent participant-level proportions. Wilson limits remain informative at 0 and 1.
function wilson(group: Totals) {
  const n = group.exposed
  const p = group.savers / n
  const z = 1.959963984540054
  const center = (group.savers + (z * z) / 2) / (n + z * z)
  const radius = (z * Math.sqrt(n * p * (1 - p) + (z * z) / 4)) / (n + z * z)
  return { p, low: Math.max(0, center - radius), high: Math.min(1, center + radius) }
}

// Newcombe 95% score interval for p(B) minus p(A), without continuity correction.
function difference(A: Totals, B: Totals) {
  const a = wilson(A),
    b = wilson(B)
  const diff = b.p - a.p
  return {
    diff,
    low: Math.max(-1, diff - Math.hypot(b.p - b.low, a.high - a.p)),
    high: Math.min(1, diff + Math.hypot(b.high - b.p, a.p - a.low)),
  }
}

/** One row per participant with one snapshot per observed date, including their earliest day.
 * Filter here, after determining first visit. No subject IDs, histories or event times are emitted.
 */
export function summarize(
  subjects: Subject[],
  asOf: string,
  span: number,
  minPeople = 1,
  experiment: Experiment = rankingExperiment,
): PulseSummary | null {
  if (!Number.isSafeInteger(span) || span < 1 || !Number.isSafeInteger(minPeople) || minPeople < 1)
    throw new RangeError('Invalid observation window or minimum cohort size')
  if (shift(asOf, 0) !== asOf) throw new RangeError('Invalid observation date')
  const from = shift(asOf, 1 - span)
  const totals = empty()
  const steps: Record<Step, number> = {
    visit: 0,
    start: 0,
    complete: 0,
    register: 0,
    quick: 0,
    feed: 0,
    advisor: 0,
    camp: 0,
    practice: 0,
    submit: 0,
    report: 0,
  }
  const feedback: Record<Reason, number> = { fit: 0, fresh: 0, repetitive: 0, miss: 0, other: 0 }
  const retention = [1, 7, 30].map((day) => ({ day, eligible: 0, returned: 0 }))
  const trend = new Map<string, Totals>()
  const groups: Partial<Record<Mode, Totals>> = {}
  const arms: PulseSummary['arms'] = {}
  let completed = 0,
    quickExposed = 0

  for (const subject of subjects) {
    const days = subject.days
      .filter((d) => d.date >= from && d.date <= asOf)
      .sort((a, b) => a.date.localeCompare(b.date))
    if (!days.length) continue

    const seen = new Set<Step>()
    const activity = blank(),
      trial = blank()
    const breakdown: Partial<Record<Mode, Counter>> = {}
    let finished = false,
      converted = false
    let lastFeedback: Reason | undefined
    let arm: Subject['arm'] | undefined
    for (const d of days) {
      for (const step of d.steps) {
        if (step === 'complete' && seen.has('start')) finished = true
        seen.add(step)
      }
      const day = blank()
      for (const m of modes) {
        const counts = d.counts[m]
        if (!counts?.views) continue
        add(day, counts)
        add((breakdown[m] ??= blank()), counts)
      }
      // Daily snapshots do not resolve the time of each exposure within the day.
      if (day.views && seen.has('quick')) converted = true
      add(activity, day)
      if (experiment === varietyExperiment) {
        arm = subject.arm
        add(trial, d.trial)
      } else if (d.rank3) {
        if (arm && d.rank3.arm !== arm) throw new RangeError('Inconsistent ranking assignment')
        arm = d.rank3.arm
        add(trial, d.rank3.counts)
      }
      lastFeedback = d.feedback ?? lastFeedback
      const point = trend.get(d.date) ?? empty()
      participant(point, day)
      trend.set(d.date, point)
    }
    for (const step of seen) steps[step]++
    if (finished) completed++
    if (converted) quickExposed++
    if (lastFeedback) feedback[lastFeedback]++
    participant(totals, activity)
    for (const m of modes) {
      const counts = breakdown[m]
      if (counts) participant((groups[m] ??= empty()), counts)
    }
    if (arm && trial.views) participant((arms[arm] ??= empty()), trial)

    // An existing visitor is not a new member every time the date filter changes.
    if (subject.days.some((d) => d.date < from)) continue
    for (const cell of retention) {
      const target = shift(days[0].date, cell.day)
      if (target >= asOf) continue
      cell.eligible++
      if (days.some((d) => d.date === target)) cell.returned++
    }
  }
  if (totals.people < minPeople) return null
  for (const m of modes) if ((groups[m]?.exposed ?? 0) < minPeople) delete groups[m]
  for (const arm of ['A', 'B'] as const) if ((arms[arm]?.exposed ?? 0) < minPeople) delete arms[arm]

  return {
    experiment,
    from,
    to: asOf,
    span,
    totals,
    steps,
    completed,
    quickExposed,
    funnel: [totals.people, totals.exposed, totals.openers, totals.converters],
    modes: groups,
    trend: [...trend]
      .filter(([, v]) => v.people >= minPeople)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({ date, ...v })),
    feedback,
    retention: retention.filter((v) => v.eligible >= minPeople),
    arms,
    effect: arms.A && arms.B ? difference(arms.A, arms.B) : null,
  }
}

// Purely synthetic cohorts for the example view. Never merge these rows into recorded data.
export function sampleSubjects(asOf: string): Subject[] {
  let seed = 2817
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const choose = <T>(options: T[]) => options[Math.floor(random() * options.length)]
  const reasons: Reason[] = ['fit', 'fit', 'fit', 'fresh', 'fresh', 'repetitive', 'miss', 'other']
  function simulate(views: number, variant: boolean) {
    const c = blank()
    for (let i = 0; i < views; i++) {
      c.views++
      const opened = random() < (variant ? 0.23 : 0.21)
      const saved = random() < (opened ? 0.27 : 0.018)
      if (opened) c.opens++
      if (saved) c.saves++
      if (opened && saved) c.both++
    }
    return c
  }
  const subjects: Subject[] = []
  for (let age = 55; age >= 0; age--) {
    const arrivals = 9 + Math.floor(10 * random())
    for (let person = 0; person < arrivals; person++) {
      const arm = random() < 0.5 ? 'A' : 'B'
      const days: Day[] = []
      let ready = false
      for (let offset = 0; offset <= age; offset++) {
        if (offset && random() >= 0.026 + 0.3 / Math.pow(offset, 0.59)) continue
        const steps: Step[] = ['visit']
        const d: Day = { date: shift(asOf, offset - age), steps, counts: {}, trial: blank() }
        if (!offset && random() < 0.19) steps.push('register')
        if (random() < (ready ? 0.14 : 0.49)) {
          steps.push('start')
          if (random() < 0.72) {
            steps.push('complete')
            ready = true
          }
        }
        if (!ready && random() < 0.58) {
          steps.push('quick')
          ready = true
        }
        if (ready && random() < 0.84) {
          steps.push('feed')
          if (random() < 0.93) {
            const first = simulate(3 + Math.floor(random() * 12), arm === 'B')
            d.counts.personal = first
            d.rank3 = { arm, counts: { ...first } }
            if (random() < 0.45)
              d.counts[choose(modes.slice(1))] = simulate(2 + Math.floor(random() * 10), false)
            if (random() < 0.22) d.feedback = choose(reasons)
          }
        }
        if (random() < 0.2) steps.push('advisor')
        if (random() < 0.26) {
          steps.push('camp')
          if (random() < 0.58) {
            steps.push('practice')
            if (random() < 0.51) steps.push('submit')
            if (random() < 0.28) steps.push('report')
          }
        }
        days.push(d)
      }
      subjects.push({ arm: person % 2 ? 'A' : 'B', days })
    }
  }
  return subjects
}

// Keep trends (event rates) separate from the browser-level trial outcome.
// Omitted arms stay absent from the file, including any interval that could
// reveal a suppressed group. All values here are aggregate and non-identifying.
export function rankingCSV(stats: PulseSummary, source: 'demo' | 'mine' | 'group') {
  if (stats.experiment !== rankingExperiment) throw new Error('Unexpected experiment')
  const rows = [
    'source,simulated,experiment,from,to,arm,ranking,variety,exposed_browsers,saving_browsers,browser_save_rate,views,opens,click_rate,b_minus_a,ci95_low,ci95_high',
  ]
  for (const arm of ['A', 'B'] as const) {
    const counts = stats.arms[arm]
    if (!counts?.exposed) continue
    const effect = arm === 'B' && stats.arms.A ? stats.effect : null
    rows.push(
      [
        source,
        source === 'demo',
        stats.experiment,
        stats.from,
        stats.to,
        arm,
        arm === 'A' ? 'legacy' : 'multi-source',
        0.35,
        counts.exposed,
        counts.savers,
        (counts.savers / counts.exposed).toFixed(6),
        counts.views,
        counts.opens,
        (counts.opens / counts.views).toFixed(6),
        effect?.diff.toFixed(6),
        effect?.low.toFixed(6),
        effect?.high.toFixed(6),
      ].join(','),
    )
  }
  return rows.length > 1 ? rows.join('\r\n') : ''
}
