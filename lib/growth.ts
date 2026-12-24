import { tasteBoards, type AppState } from './archive'
import { all, categories, chosen } from './gallery'
import { type Art } from './engine'
import { eligible } from './recipes'
import { rng } from './evalRanking'
import { tasteTrend } from './tasteTrend'

/** Current coverage counts distinct confirmed works, never trial clicks or historic picks. */
export function growthMap(state: AppState, now: number) {
  const confirmed = new Set([
    ...chosen(state.done?.votes ?? []),
    ...tasteBoards(state.boards).flatMap((b) => b.ids),
  ])
  const available = eligible(all, state.hidden, state.muted ?? [])
  const visible = new Set(available.map((a) => a.id))
  const picks = available.filter((a) => confirmed.has(a.id))
  const groups = categories.map((cat) => ({
    cat,
    works: available.filter((a) => a.cat === cat),
    picks: picks.filter((a) => a.cat === cat),
  }))
  const covered = groups.filter((g) => g.picks.length).length
  // Recommend a domain that can actually support the exercise. Avoid an empty
  // practice when hidden items leave one or two categories nearly depleted.
  const capable = groups.filter((g) => g.works.length >= 2)
  const complete = capable.filter((g) => g.works.length >= 6)
  const suggested = (complete.length ? complete : capable).sort(
    (a, b) => a.picks.length - b.picks.length,
  )[0]?.cat
  const valid = state.history.filter(
    (e) =>
      e.kind !== 'previous' &&
      e.effective > 0 &&
      e.at !== null &&
      e.at > 0 &&
      e.ids.some((id) => visible.has(id)),
  )
  const days = tasteTrend(valid, now).days.map((d) => d.at)
  const milestones = [picks.length >= 3, covered >= 4, days.length >= 2]
  return { groups, picks, covered, suggested, days, milestones }
}

export const points = (a: Art, axis: number) => Math.round(a.v[axis] * 100)

/** Prefer a dimension on which the viewer's current examples are close together. */
export function suggestedAxis(picks: Art[]) {
  if (picks.length < 3) return 2
  const spreads = picks[0].v.map((_, axis) => {
    const values = picks.map((a) => points(a, axis))
    return Math.max(...values) - Math.min(...values)
  })
  return spreads.indexOf(Math.min(...spreads))
}
export type Pair = [Art, Art]
export function practicePairs(
  works: Art[],
  picks: Art[],
  axis: number,
  seed: number,
  avoid: string[] = [],
): Pair[] {
  if (!Number.isInteger(axis) || axis < 0 || axis > 7) return []
  const known = new Set(picks.map((a) => a.id))
  const skip = new Set(avoid)
  const random = rng(seed)
  const candidates = [...new Map(works.map((a) => [a.id, a])).values()]
  const pairs: Pair[] = []
  // Build pairs with a visible gap on the chosen axis and limit differences
  // on the rest. Give unseen works a head start without assuming a large pool.
  while (pairs.length < 3 && candidates.length > 1) {
    let best = -Infinity
    let match: Pair | undefined
    for (let i = 0; i < candidates.length - 1; i++) {
      const a = candidates[i]
      for (let j = i + 1; j < candidates.length; j++) {
        const b = candidates[j]
        const gap = Math.abs(points(a, axis) - points(b, axis))
        if (!gap) continue
        const other =
          a.v.reduce((sum, x, k) => (k === axis ? sum : sum + Math.abs(x - b.v[k])), 0) / 7
        const cost = [a, b].reduce(
          (sum, w) => sum + (known.has(w.id) ? 18 : 0) + (skip.has(w.id) ? 150 : 0),
          0,
        )
        // Similar aspect ratios let the pair fill equal viewing spaces without cropping.
        const formatGap = Math.min(1, Math.abs(Math.log(a.w / a.h / (b.w / b.h))))
        const score =
          Math.min(70, gap) +
          Math.min(gap, 25) * 3 -
          48 * other -
          30 * formatGap -
          cost +
          random() * 25
        if (score > best) {
          best = score
          match = [a, b]
        }
      }
    }
    if (!match) break
    const [a, b] = match
    pairs.push(random() < 0.5 ? [a, b] : [b, a])
    candidates.splice(candidates.indexOf(a), 1)
    candidates.splice(candidates.indexOf(b), 1)
  }
  return pairs
}

export function recap(pairs: Pair[], answers: string[], axis: number) {
  const picks: Art[] = []
  let high = 0
  for (const [i, pair] of pairs.entries()) {
    const pick = pair.find((a) => a.id === answers[i])
    if (!pick) continue
    picks.push(pick)
    if (points(pick, axis) > points(pair[0] === pick ? pair[1] : pair[0], axis)) high++
  }
  return {
    picks,
    high,
    low: picks.length - high,
    complete: pairs.length > 0 && picks.length === pairs.length,
  }
}
