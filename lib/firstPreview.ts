import { profile, type Art, type Cat } from './engine'
import { all, byId, tags } from './gallery'
import { firstRound, type FirstRound } from './firstPicks'
import { rankV3 } from './rankV3'

export const firstDraftKey = 'tastedna.first.draft.v1'

// A draft is scoped to the current tab. It carries no ratings, account IDs,
// profile vectors, hidden items or preference settings.
export function packFirst(round: FirstRound): string | null {
  if (!round.selected.length) return null
  return JSON.stringify({ cards: round.cards, selected: round.selected })
}

export function resumeFirst(raw: string | null, hidden: string[], muted: string[]): FirstRound {
  const initial = firstRound(hidden, muted)
  if (!raw || raw.length > 1024) return initial
  try {
    const { cards, selected } = JSON.parse(raw)
    if (
      !Array.isArray(cards) ||
      cards.length !== initial.cards.length ||
      !Array.isArray(selected) ||
      !selected.length ||
      selected.length > 3 ||
      new Set(cards).size !== cards.length ||
      new Set(selected).size !== selected.length ||
      selected.some((id) => !cards.includes(id))
    )
      return initial
    const available = new Set([...initial.cards, ...initial.queue])
    if (cards.some((id) => !available.has(id))) return initial
    for (const id of cards) available.delete(id)
    return { cards, selected, queue: [...available] }
  } catch {
    return initial
  }
}

export function rankFirst(selected: string[], hidden: string[], muted: string[]): Art[] {
  const picks = [...new Set(selected)].filter(
    (id) =>
      Object.hasOwn(byId, id) &&
      !hidden.includes(id) &&
      !tags(byId[id]).some((t) => muted.includes(t)),
  )
  if (!picks.length || picks.length > 3) return []
  return rankV3({
    pool: all,
    target: profile(all, [], picks, hidden),
    positive: picks.map((id) => byId[id]),
    exclude: [...hidden, ...picks],
    muted,
    diversity: 0.35,
  }).items
}

export type GuidedRound = FirstRound & { visited?: string[] }
export type Direction = 'similar' | 'across'

// Use only eligible, off-screen cards. A guided shuffle must not move a
// selected card, discard the rest of the queue, or recycle the previous batch
// while the requested route still has unseen options.
export function guideFirst(round: GuidedRound, ranked: Art[], direction: Direction): GuidedRound {
  const { cards, selected, queue } = round
  if (!selected.length || selected.length >= 3 || !queue.length) return round
  const eligible = new Set(queue)
  const chosen = new Set(selected.map((id) => byId[id].cat))
  const seen = new Set(round.visited)
  const needed = cards.length - selected.length
  const take = new Set<string>()
  const remainder = new Set<string>()
  // Cross-category suggestions alternate between subjects before repeating
  // one. Within each subject retain the recommendation order.
  const groups = new Map<Cat, string[]>()
  for (const { id, cat } of ranked) {
    if (!eligible.delete(id) || chosen.has(cat) !== (direction === 'similar')) continue
    if (seen.has(id)) remainder.add(id)
    else if (direction === 'similar') take.add(id)
    else {
      if (!groups.has(cat)) groups.set(cat, [])
      groups.get(cat)!.push(id)
    }
    if (take.size === needed) break
  }
  while (groups.size && take.size < needed) {
    for (const [cat, ids] of groups) {
      take.add(ids.shift()!)
      if (!ids.length) groups.delete(cat)
      if (take.size === needed) break
    }
  }
  for (const id of remainder) {
    if (take.size === needed) break
    take.add(id)
  }
  if (!take.size) return round
  const replacements = [...take]
  const outgoing: string[] = []
  const next = cards.map((id) => {
    if (selected.includes(id) || !replacements.length) return id
    outgoing.push(id)
    return replacements.shift()!
  })
  return {
    cards: next,
    selected,
    queue: [...queue.filter((id) => !take.has(id)), ...outgoing],
    visited: [...new Set([...seen, ...outgoing])],
  }
}
