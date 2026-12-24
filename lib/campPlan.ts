import type { Art } from './engine'
import { byId } from './gallery'
import { islandCover, islandDistance, islandOf } from './islands'

export type Goal = 'balance' | 'familiar' | 'explore'
type Pair = [string, string]
export type Lesson = { pick: Pair; quiz: Pair; axis: number; high: boolean }

// Freeze both the topic and direction for reviews, including last week's card.
const topics = [1, 2, 0, 3, 4, 1, 2]
const higher = [true, false, true, true, true, false, true]
const subject = ['nature', 'space', 'art', 'architecture', 'design', 'fashion', 'photo']
const minimumGap = 24

// Compare the same rounded catalogue percentiles the learner will see. The
// preference pick is subjective and is never involved in the answer key.
function rank(a: Art, axis: number) {
  return Math.round(a.v[axis] * 100)
}
export function answerIndex(day: Lesson): number {
  const [a, b] = day.quiz.map((id) => (Object.hasOwn(byId, id) ? byId[id] : undefined))
  if (!a || !b || !Number.isInteger(day.axis) || day.axis < 0 || day.axis > 4) return -1
  const diff = rank(a, day.axis) - rank(b, day.axis)
  if (!Number.isFinite(diff) || diff === 0) return -1
  return (day.high ? diff > 0 : diff < 0) ? 0 : 1
}

type Candidate = {
  art: Art
  zone: number
  seen: boolean
  familiar: number
  novelty: number
  uses: number
  jitter: number
}
const framed = (a: Art) => Math.min(1, Math.abs(Math.log(a.w / a.h / 1.33)))
function exposure(c: Candidate) {
  return c.uses * 40 + (c.seen ? 12 : 0)
}

// Two shortlists keep pair comparisons bounded. Always include the extrema so
// a small, filtered library can still supply a valid example when one exists.
function discrimination(pool: Candidate[], axis: number, gap: number, zoneUse: number[]) {
  const ranked = pool.map((c) => ({ c, p: rank(c.art, axis) }))
  const min = Math.min(...ranked.map((x) => x.p))
  const max = Math.max(...ranked.map((x) => x.p))
  if (max - min < minimumGap) return
  function shortlist(direction: -1 | 1) {
    const edge = direction === 1 ? max : min
    const rows = ranked
      .map(({ c, p }) => {
        // Minimize near-grey items for temperature and very dark scenes for
        // detail and symmetry. Keep some topical variation across the week.
        const v = c.art.v
        const weak =
          axis === 1 ? Math.max(0, 0.5 - v[0]) * 6 : axis > 2 ? Math.max(0, 0.28 - v[2]) * 7 : 0
        const cost =
          exposure(c) +
          Math.abs(p - 50 - (direction * gap) / 2) * 0.043 +
          weak +
          0.5 * framed(c.art) +
          0.11 * zoneUse[c.zone] +
          0.65 * c.jitter
        return { c, p, cost }
      })
      .sort((a, b) => a.cost - b.cost)
    const edgeRow = rows.find((r) => r.p === edge)!
    return [...rows.slice(0, 28), edgeRow]
  }
  const lows = shortlist(-1),
    highs = shortlist(1)
  let best = Infinity
  let result: [Candidate, Candidate] | undefined
  for (const left of lows)
    for (const right of highs) {
      if (right.p - left.p < minimumGap) continue
      const a = left.c.art,
        b = right.c.art
      // Prefer the same subject area and control for the four other axes.
      let cost =
        left.cost +
        right.cost +
        (a.cat === b.cat ? 0 : 1.35) +
        Math.abs(right.p - left.p - gap) * 0.023
      for (let i = 0; i < 5; i++) if (axis !== i) cost += 1.9 * (a.v[i] - b.v[i]) ** 2
      if (cost < best) {
        best = cost
        result = [left.c, right.c]
      }
    }
  return result
}

function select(pool: Candidate[], cost: (c: Candidate) => number) {
  let best = Infinity
  let result = pool[0]
  for (const c of pool) {
    const value = exposure(c) + 0.6 * framed(c.art) + cost(c)
    if (value < best) {
      best = value
      result = c
    }
  }
  return result
}

function preference(
  pool: Candidate[],
  day: number,
  goal: Goal,
  zoneUse: number[],
  personal: boolean,
) {
  const first = select(
    pool,
    (c) =>
      (c.art.cat === subject[day] ? -0.95 : 0) +
      c.jitter * 1.6 +
      (goal === 'explore' ? -3 * c.novelty : -3 * c.familiar) +
      (personal && goal !== 'explore' ? 0.09 : 0.44) * zoneUse[c.zone],
  )
  // A balanced pair crosses from a familiar visual region into a less visited
  // one. The other goals keep both sides close to home or seek new regions.
  const mate = select(
    pool.filter((c) => c !== first),
    (c) => {
      const gap = Math.abs(first.art.v[topics[day]] - c.art.v[topics[day]])
      const anchor = goal === 'familiar' ? -3 * c.familiar : -3 * c.novelty
      return (
        anchor +
        1.1 * c.jitter +
        Math.abs(gap - 0.61) * 2.3 +
        (first.art.cat === c.art.cat ? -0.87 : 0) +
        (first.zone === c.zone && goal !== 'familiar' ? 1.16 : 0) +
        (goal === 'familiar' && personal ? 0.09 : 0.37) * zoneUse[c.zone]
      )
    },
  )
  return [first, mate] as const
}

function valid(day: Lesson, i: number, allowed: Set<string>) {
  if (
    day?.axis !== topics[i] ||
    day.high !== higher[i] ||
    !Array.isArray(day.pick) ||
    !Array.isArray(day.quiz) ||
    day.pick.length !== 2 ||
    day.quiz.length !== 2
  )
    return false
  const ids = [...day.pick, ...day.quiz]
  if (new Set(ids).size !== 4 || !ids.every((id) => allowed.has(id))) return false
  return (
    Math.abs(rank(byId[day.quiz[0]], day.axis) - rank(byId[day.quiz[1]], day.axis)) >= minimumGap
  )
}

export function buildCamp(
  items: Art[],
  likes: string[],
  seen: string[],
  goal: Goal,
  seed: number,
): Lesson[] {
  return fixCamp([], items, likes, seen, goal, seed)
}

// A saved schedule is stable when preferences, recency, or language change.
// Reserve intact days before repairing any damaged lesson. The caller can
// invalidate only answers belonging to the replaced lessons. An empty result
// means a seven-topic course cannot be graded reliably with the current pool.
export function fixCamp(
  plan: Lesson[],
  items: Art[],
  likes: string[],
  seen: string[],
  goal: Goal,
  seed: number,
): Lesson[] {
  const allowed = new Set(items.map((a) => a.id).filter((id) => Object.hasOwn(byId, id)))
  if (allowed.size < 4) return []
  const kept = topics.map((_, i) => valid(plan[i], i, allowed))
  if (kept.every(Boolean) && plan.length === topics.length) return plan
  const available = [...allowed].sort().map((id) => byId[id])
  const liked = new Set(likes),
    visited = new Set([...seen, ...likes])
  const zones = Array.from({ length: 8 }, () => ({ count: 0, seen: 0, liked: [] as Art[] }))
  for (const art of available) {
    const z = zones[islandOf(art)]
    z.count++
    if (visited.has(art.id)) z.seen++
    if (liked.has(art.id)) z.liked.push(art)
  }
  const peak = Math.max(1, ...zones.map((z) => z.liked.length))
  const personal = zones.some((z) => z.liked.length)
  const centers = zones.map((z) => islandCover(z.liked)).filter((a): a is Art => !!a)
  const candidates: Candidate[] = available.map((art) => {
    const zone = islandOf(art),
      z = zones[zone]
    const distance = Math.min(1, ...centers.map((a) => islandDistance(a, art)))
    return {
      art,
      zone,
      seen: visited.has(art.id),
      uses: 0,
      jitter: 0,
      familiar: z.liked.length / peak + (1 - distance) * 1.65,
      novelty: 1 - z.seen / z.count + (z.seen === 0 ? 0.62 : 0) + distance * 0.65,
    }
  })
  const table = new Map(candidates.map((c) => [c.art.id, c]))
  const zoneUse = zones.map(() => 0)
  const reserve = (day: Lesson) => {
    for (const id of [...day.pick, ...day.quiz]) {
      const c = table.get(id)!
      c.uses++
      zoneUse[c.zone]++
    }
  }
  kept.forEach((ok, i) => {
    if (ok) reserve(plan[i])
  })

  const result: Lesson[] = []
  for (const [i, axis] of topics.entries()) {
    if (kept[i]) {
      result.push(plan[i])
      continue
    }
    // A day-specific sequence keeps repairs independent of preceding rerolls.
    let state = ((Number.isSafeInteger(seed) ? seed : 0) + 1 + Math.imul(i + 1, 0x9e3779b9)) >>> 0
    const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
    for (const c of candidates) c.jitter = random()
    // The first pair is a cool shoreline and a warm mountain scene. Keep
    // both optional so a filter never needs to admit a suppressed work.
    const opener =
      goal === 'balance' && seed === 0 && i === 0 && !personal && candidates.length > 30
        ? [table.get('n61169'), table.get('n61071')]
        : []
    const gap = i < 5 ? 72 : 50
    const featured =
      opener.length === 2 && opener.every((c) => c && !c.seen && !c.uses)
        ? discrimination(
            candidates.filter((c) => !opener.includes(c)),
            axis,
            gap,
            zoneUse,
          )
        : undefined
    const quiz = featured ?? discrimination(candidates, axis, gap, zoneUse)
    if (!quiz) return []
    const pick = featured
      ? [opener[0]!, opener[1]!]
      : preference(
          candidates.filter((c) => !quiz.includes(c)),
          i,
          goal,
          zoneUse,
          personal,
        )
    const order = (a: Candidate, b: Candidate, flip: boolean): Pair =>
      flip ? [b.art.id, a.art.id] : [a.art.id, b.art.id]
    const lesson = {
      axis,
      high: higher[i],
      pick: order(pick[0], pick[1], !featured && random() < 0.5),
      quiz: order(quiz[0], quiz[1], random() < 0.5),
    }
    reserve(lesson)
    result.push(lesson)
  }
  // Limit the advantage of always tapping the same side. Never reorder
  // previously seen pairs when fixing only part of an existing plan.
  const right = result.filter((d) => answerIndex(d) === 1).length
  const majority = right > 3 ? 1 : 0
  let flips = Math.max(right, 7 - right) - 4
  for (let i = 6; i >= 0 && flips > 0; i--) {
    const lesson = result[i]
    if (!kept[i] && answerIndex(lesson) === majority) {
      lesson.quiz = [lesson.quiz[1], lesson.quiz[0]]
      flips--
    }
  }
  return result
}
