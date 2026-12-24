import type { Art } from './engine'
import { islandCover, islandDistance, islandOf, nearWorks } from './islands'

function bucket() {
  return { liked: [] as Art[], visited: [] as Art[], fresh: [] as Art[] }
}

/** The caller supplies only eligible works. Every count uses this same set of IDs. */
export function exploreStats(items: Art[], likes: string[], seen: string[]) {
  const zones = Array.from({ length: 8 }, (_, id) => ({ id, all: [] as Art[], ...bucket() }))
  const total = bucket()
  const picked = new Set(likes)
  const opened = new Set(seen)
  const counted = new Set<string>()
  for (const art of items) {
    if (counted.has(art.id)) continue
    counted.add(art.id)
    const zone = zones[islandOf(art)]
    zone.all.push(art)
    if (picked.has(art.id)) {
      zone.liked.push(art)
      total.liked.push(art)
    }
    const group = picked.has(art.id) || opened.has(art.id) ? 'visited' : 'fresh'
    zone[group].push(art)
    total[group].push(art)
  }
  const peak = Math.max(...zones.map((z) => z.liked.length))
  const favorites = zones.filter((z) => peak > 0 && z.liked.length === peak).map((z) => z.id)
  const unexplored = zones.filter((z) => z.all.length && !z.visited.length).map((z) => z.id)
  return { zones, ...total, favorites, unexplored }
}

const byId = (a: Art, b: Art) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
const squared = (a: Art, b: Art) => islandDistance(a, b) ** 2

// Shortlist real works near the one-third and two-thirds points on the visual
// journey. Among those pairs, minimizing squared hop lengths avoids one large
// jump. At most 16 × 16 pairs are needed, even with the full gallery visible.
function connectingWorks(first: Art, last: Art, available: Art[]) {
  if (available.length < 2) return available
  const candidates = available.map((art) => ({
    art,
    left: squared(first, art),
    right: squared(art, last),
  }))
  function closest(t: number) {
    const cost = (c: (typeof candidates)[number]) => (1 - t) * c.left + t * c.right
    return candidates
      .slice()
      .sort((a, b) => cost(a) - cost(b))
      .slice(0, 16)
  }
  const early = closest(1 / 3)
  const late = closest(2 / 3)
  let best = Infinity
  let pair: Art[] = []
  for (const a of early) {
    for (const b of late) {
      if (a.art.id === b.art.id) continue
      const cost = a.left + squared(a.art, b.art) + b.right
      if (cost < best) {
        best = cost
        pair = [a.art, b.art]
      }
    }
  }
  return pair
}

/** Up to four new works. A chosen starting work is context, never a stop. */
export function exploreRoute(
  items: Art[],
  likes: string[],
  seen: string[],
  start: Art | undefined,
  variant: number,
): Art[] {
  const turn = Number.isSafeInteger(variant) && variant > 0 ? variant : 0
  const { zones, fresh, favorites, unexplored } = exploreStats(items, likes, seen)
  const pool = fresh.filter((a) => a.id !== start?.id).sort(byId)
  if (pool.length < 2) return pool

  // Resolve the anchor from the eligible catalog. A hidden start, an unknown
  // favorite or a merely viewed work should never steer the preference model.
  const favorite = favorites.length ? favorites[turn % favorites.length] : undefined
  const anchor =
    items.find((a) => a.id === start?.id) ??
    (favorite === undefined ? undefined : islandCover(zones[favorite].liked))
  let first: Art
  if (anchor) {
    const near = nearWorks(anchor, pool, 8)
    first = near[turn % near.length]
  } else {
    const openings = zones
      .filter((z) => z.fresh.length && (!unexplored.length || !z.visited.length))
      .sort((a, b) => b.fresh.length - a.fresh.length)
    const zone = openings[turn % openings.length]
    const cover = islandCover(zone.fresh)!
    const works = [cover, ...nearWorks(cover, zone.fresh, 7)]
    first = works[Math.floor(turn / openings.length) % works.length]
  }

  // Prefer a representative in a nearby untouched region. For sparse filters
  // or a fully visited map, relax the region rule but never the unseen rule.
  const rest = pool.filter((a) => a.id !== first.id)
  const entry = islandOf(first)
  const source = anchor ? islandOf(anchor) : entry
  const destinations = zones.flatMap(({ id, fresh }) => {
    const group = fresh.filter((a) => a.id !== start?.id && a.id !== first.id)
    const art = islandCover(group)
    if (!art) return []
    const priority = id === entry ? 3 : id === source ? 2 : unexplored.includes(id) ? 0 : 1
    return [{ art, priority, d: islandDistance(first, art) }]
  })
  destinations.sort((a, b) => a.priority - b.priority || a.d - b.d)
  const options = destinations.filter((d) => d.priority === destinations[0].priority)
  const last = options[turn % options.length].art
  const middle = connectingWorks(
    first,
    last,
    rest.filter((a) => a.id !== last.id),
  )
  return [first, ...middle, last]
}
