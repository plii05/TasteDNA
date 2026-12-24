import type { Art } from './engine'
import { byId, tags } from './gallery'
import type { FeedbackEntry, FeedbackMemory } from './feedbackMemory'
import { timeWeight, type LearnedFeed } from './feedbackRank'

// Keep an explicit dislike from simultaneously becoming an implicit recent like.
// Never propagate a hidden or muted reference to visible explanation cards.
export function availableFeedback(
  memory: FeedbackMemory,
  hidden: string[],
  muted: string[],
  now: number,
) {
  const blocked = new Set(hidden),
    silenced = new Set(muted)
  return memory.entries.filter(
    ({ id, at }) =>
      Object.hasOwn(byId, id) &&
      !blocked.has(id) &&
      !tags(byId[id]).some((k) => silenced.has(k)) &&
      timeWeight(at, now) > 0,
  )
}
export function withoutRatedViews(ids: string[], applied: FeedbackEntry[]) {
  if (!applied.length) return ids
  const rated = new Set(applied.map((entry) => entry.id))
  return ids.filter((id) => !rated.has(id))
}
export function comparePicks(original: Art[], learned: LearnedFeed) {
  const n = Math.min(10, learned.items.length)
  // Both columns start from identical candidates, with rated works out of both.
  const omitted = new Set(learned.active.map((row) => row.id))
  const before = original.filter((a) => !omitted.has(a.id)).slice(0, n)
  const after = learned.items.slice(0, n)
  const prior = new Set(before.map((a) => a.id))
  return {
    before,
    after,
    changed: after.filter((a) => !prior.has(a.id)).length,
    moved: after.filter((a, i) => before[i]?.id !== a.id).length,
  }
}
