// Shared wire format for the opt-in study. No IDs, links, captions or raw events.
export const steps = [
  'visit',
  'start',
  'complete',
  'register',
  'quick',
  'feed',
  'advisor',
  'camp',
  'practice',
  'submit',
  'report',
] as const
export type Step = (typeof steps)[number]
export const pulseModes = [
  'personal',
  'comfort',
  'explore',
  'surprise',
  'gems',
  'opposite',
  'custom',
] as const
export type Mode = (typeof pulseModes)[number]
export const reasons = ['fit', 'fresh', 'repetitive', 'miss', 'other'] as const
export type Reason = (typeof reasons)[number]
export type Counter = { views: number; opens: number; saves: number; both: number }
export type Day = {
  date: string
  steps: Step[]
  counts: Partial<Record<Mode, Counter>>
  // v2 variety trial is retained verbatim for old clients. Never reuse it for ranking.
  trial: Counter
  rank3?: { arm: 'A' | 'B'; counts: Counter }
  feedback?: Reason
}
export type Subject = { arm: 'A' | 'B'; days: Day[] }
export const blankCount = (): Counter => ({ views: 0, opens: 0, saves: 0, both: 0 })
export const pulseDate = (at = Date.now()) => new Date(at + 28800000).toISOString().slice(0, 10)
export const dateShift = (day: string, delta: number) =>
  new Date(Date.parse(day + 'T00:00:00Z') + delta * 86400000).toISOString().slice(0, 10)
export const armFor = (token: string) =>
  parseInt(token.slice(0, 2), 16) % 2 ? ('B' as const) : ('A' as const)
// Distinct, independent bytes from the same random browser capability. The
// first byte is reserved for historical variety assignment, even on migrated days.
export const rankingArmFor = (token: string) => armFor(token.slice(2))
export const rankingExperiment = 'ranking-v3' as const
export const varietyExperiment = 'variety-v2' as const
export type Experiment = typeof rankingExperiment | typeof varietyExperiment
function check(value: unknown): asserts value {
  if (!value) throw new Error('Invalid study data')
}
function object(value: unknown, fields: readonly string[]) {
  check(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).every((k) => fields.includes(k)),
  )
  return value as Record<string, unknown>
}
const keys = ['views', 'opens', 'saves', 'both'] as const
function counter(value: unknown) {
  const obj = object(value, keys)
  const clean = blankCount()
  for (const k of keys) {
    const n = obj[k]
    check(typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100000)
    clean[k] = n
  }
  const { both, saves, opens, views } = clean
  check(both <= opens && both <= saves && opens <= views && saves <= views)
  return clean
}
export function validateSubject(input: unknown, today: string, token?: string): Subject {
  const raw = object(input, ['arm', 'days'])
  check(raw.arm === 'A' || raw.arm === 'B')
  check(Array.isArray(raw.days) && raw.days.length <= 90)
  let last = ''
  let rankArm = token ? rankingArmFor(token) : undefined
  const days: Day[] = []
  for (const entry of raw.days) {
    const d = object(entry, ['date', 'steps', 'counts', 'trial', 'rank3', 'feedback'])
    const date = d.date
    check(
      typeof date === 'string' &&
        /^\d{4}-\d\d-\d\d$/.test(date) &&
        dateShift(date, 0) === date &&
        date > last &&
        date <= today,
    )
    last = date
    check(
      Array.isArray(d.steps) &&
        d.steps[0] === 'visit' &&
        d.steps.length <= steps.length &&
        d.steps.every((s) => steps.includes(s)) &&
        new Set(d.steps).size === d.steps.length,
    )
    const counts: Day['counts'] = {}
    const source = object(d.counts, pulseModes)
    for (const mode of pulseModes)
      if (Object.hasOwn(source, mode)) counts[mode] = counter(source[mode])
    const trial = counter(d.trial)
    const personal = counts.personal ?? blankCount()
    check(keys.every((k) => trial[k] <= personal[k]))
    const row: Day = { date, steps: d.steps.slice(), counts, trial }
    if (Object.hasOwn(d, 'rank3')) {
      const rank = object(d.rank3, ['arm', 'counts'])
      check(rank.arm === 'A' || rank.arm === 'B')
      rankArm ??= rank.arm
      check(rank.arm === rankArm)
      const current = counter(rank.counts)
      check(current.views > 0 && d.steps.includes('feed'))
      // Both trials are disjoint subsets of personal. Ordinary activity left
      // after removing both trials must itself form a possible counter.
      const remaining = blankCount()
      for (const k of keys) remaining[k] = personal[k] - trial[k] - current[k]
      counter(remaining)
      row.rank3 = { arm: rank.arm, counts: current }
    }
    if (d.feedback !== undefined) {
      check(reasons.some((r) => r === d.feedback))
      row.feedback = d.feedback as Reason
    }
    if (date >= dateShift(today, -89)) days.push(row)
  }
  return { arm: raw.arm, days }
}
