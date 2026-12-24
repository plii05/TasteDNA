import type { Art } from './engine'
import { byId, vectors } from './gallery'
import { oklab } from './colorMatch'
import { reasons, type FeedbackEntry, type Reason } from './feedbackMemory'

const DAY = 86_400_000
export const HALF_LIFE_DAYS = 30
export const MAX_AGE_DAYS = 180
const MAX_DRIVERS = 4

export function timeWeight(at: number, now: number) {
  const age = now - at
  if (
    !Number.isSafeInteger(at) ||
    at <= 0 ||
    !Number.isFinite(age) ||
    age < 0 ||
    age > MAX_AGE_DAYS * DAY
  )
    return 0
  return 2 ** (-age / (DAY * HALF_LIFE_DAYS))
}

export type FeedbackDriver = { id: string; reason: Reason; value: number }
export type FeedbackEvidence = {
  before: number
  after: number
  score: number
  drivers: FeedbackDriver[]
  driverCount: number
  other: number
}

// A reason only votes locally. In particular, a negative example is not a vote
// in favor of everything on the opposite end of a feature axis.
const sq = (x: number) => x * x
const near = (squareDistance: number, radius: number) =>
  sq(Math.max(0, 1 - squareDistance / sq(radius)))

// Palettes are in order of area. Compare both directions: one shared accent
// cannot substitute for matching the dominant colors. Lightness has its own
// feedback channel, so reduce its effect on this color comparison.
function paletteFit(left: number[][], right: number[][]) {
  let sum = 0,
    mass = 0
  for (let i = 0; i < left.length; i++) {
    const [l, x, y] = left[i]
    let d = Infinity
    for (const color of right) {
      d = Math.min(d, sq((l - color[0]) * 0.42) + sq(x - color[1]) + sq(y - color[2]))
    }
    sum += near(d, 0.135) / (1 + i)
    mass += 1 / (1 + i)
  }
  return mass ? sum / mass : 0
}

// All gallery embeddings are already unit vectors. Each pair is visited once
// per pass, with one dot product shared by subject and overall even when both
// were marked. Avoid re-validating all candidate vectors for every source.
function cosine(a: number[], b: number[]) {
  if (!a || !b) return 0
  let dot = 0
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i]
  return dot
}

function affinity(reason: Reason, a: Art, b: Art, clip: number, colors: Map<Art, number[][]>) {
  const u = a.v,
    v = b.v
  switch (reason) {
    case 'color': {
      const left = colors.get(a)!,
        right = colors.get(b)!
      const fit = (paletteFit(left, right) + paletteFit(right, left)) / 2
      const raw = sq(fit) * (0.5 + 0.5 * near((sq(u[0] - v[0]) + sq(u[1] - v[1])) / 2, 0.49))
      // Ignore weak overlaps from common background swatches.
      return Math.max(0, (raw - 0.25) / 0.75)
    }
    case 'light':
      return near(sq(u[2] - v[2]), 0.24)
    case 'layout': {
      const aspect = Math.log(a.w / a.h) - Math.log(b.w / b.h)
      return near(0.42 * sq(u[3] - v[3]) + 0.42 * sq(u[4] - v[4]) + 0.16 * sq(aspect / 2), 0.31)
    }
    case 'mood':
      return near(0.2 * sq(u[5] - v[5]) + 0.15 * sq(u[6] - v[6]) + 0.65 * sq(u[7] - v[7]), 0.28)
    case 'subject':
    case 'overall': {
      const content = sq(Math.max(0, Math.min(1, (clip - 0.56) / 0.28)))
      const subject = 0.85 * content + (a.cat === b.cat ? 0.15 : 0)
      if (reason === 'subject') return subject
      let d = 0
      for (let axis = 0; axis < 8; axis++) d += sq(u[axis] - v[axis])
      return 0.56 * subject + 0.44 * near(d / 8, 0.4)
    }
  }
}

function current(entries: FeedbackEntry[], now: number) {
  const latest = new Map<string, FeedbackEntry>()
  for (const row of entries) {
    if (
      !Object.hasOwn(byId, row.id) ||
      !timeWeight(row.at, now) ||
      !reasons.some((k) => row.marks[k] === 1 || row.marks[k] === -1)
    )
      continue
    if ((latest.get(row.id)?.at ?? -1) <= row.at) latest.set(row.id, row)
  }
  return [...latest.values()].sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))
}

function record(e: FeedbackEvidence, id: string, reason: Reason, value: number) {
  if (!value) return
  e.score += value
  e.driverCount++
  const drivers = e.drivers
  let pos = drivers.length
  while (pos && Math.abs(value) > Math.abs(drivers[pos - 1].value)) pos--
  if (pos >= MAX_DRIVERS) return
  if (drivers.length === MAX_DRIVERS) drivers.pop()
  drivers.splice(pos, 0, { id, reason, value })
}

/** Begin with exactly the supplied eligible ranking, never the full gallery.
 * The caller decides which memories are allowed. Rerun from scratch on changes
 * so removing a mark never leaves an inferred preference behind.
 */
export function learnFeed(base: Art[], entries: FeedbackEntry[], now: number = Date.now()) {
  const active = current(entries, now)
  const evidence = new Map<string, FeedbackEvidence>()
  if (!active.length) return { items: base, evidence, active }
  const rated = new Set(active.map((x) => x.id))
  const remaining = base.filter((a) => !rated.has(a.id))
  if (!remaining.length) return { items: remaining, evidence, active }
  const rows = remaining.map((a, i) => {
    const e: FeedbackEvidence = {
      before: i + 1,
      after: i + 1,
      score: 0,
      drivers: [],
      driverCount: 0,
      other: 0,
    }
    evidence.set(a.id, e)
    return { a, e, mass: 0, cost: i }
  })
  const colors = new Map<Art, number[][]>()
  const embeds = remaining.map((a) => vectors[a.id])
  if (active.some((x) => x.marks.color))
    for (const a of remaining) colors.set(a, a.palette.map(oklab))
  for (const { id, marks, at } of active) {
    const ref = byId[id]
    const keys = reasons.filter((k) => marks[k] === 1 || marks[k] === -1)
    // Each work has a single vote budget shared across all its marked reasons.
    const weight = timeWeight(at, now) / keys.length
    const reference = marks.subject || marks.overall ? vectors[id] : null
    if (marks.color) colors.set(ref, ref.palette.map(oklab))
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      const clip = reference ? cosine(embeds[i], reference) : 0
      for (const key of keys) {
        const value = marks[key]! * weight * affinity(key, row.a, ref, clip, colors)
        row.mass += Math.abs(value)
        record(row.e, id, key, value)
      }
    }
  }
  // Shrink toward zero by one neutral prior. Equal opposing signals cancel;
  // even a perfect single match can shift its priority by at most 18 positions.
  const window = Math.min(36, Math.max(12, remaining.length * 0.4))
  for (const row of rows) {
    const { e, mass } = row
    const scale = 1 / (1 + mass)
    e.score *= scale
    let shown = 0
    for (const driver of e.drivers) {
      driver.value *= scale
      shown += driver.value
    }
    if (e.driverCount > MAX_DRIVERS) e.other = e.score - shown
    row.cost -= window * e.score
  }
  rows.sort((x, y) => x.cost - y.cost || x.e.before - y.e.before)
  // Avoid creating runs of one category near the top. Only defer a newly
  // promoted pick, and only in favor of a nearby, originally earlier work.
  for (let i = 2; i < Math.min(20, rows.length); i++) {
    const { a, e } = rows[i]
    if (
      e.before <= i + 1 ||
      e.score <= 0 ||
      rows[i - 1].a.cat !== a.cat ||
      rows[i - 2].a.cat !== a.cat
    )
      continue
    for (let j = i + 1; j < Math.min(i + 7, rows.length); j++) {
      if (rows[j].a.cat !== a.cat && rows[j].e.before < e.before) {
        rows.splice(i, 0, rows.splice(j, 1)[0])
        break
      }
    }
  }
  const items = rows.map(({ a, e }, i) => {
    e.after = i + 1
    return a
  })
  return { items, evidence, active }
}

export type LearnedFeed = ReturnType<typeof learnFeed>
