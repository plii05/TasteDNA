import type { Art, Cat } from './engine'
import { byId, tags } from './gallery'

export type HorizonInput = {
  items: Art[]
  positive: Art[]
  /** Oldest first. A second visit refreshes an item's position in the history. */
  viewed: string[]
  ratio: 'auto' | 0 | 1 | 2 | 3
  suppress: boolean
  focus?: Cat
}

type Reason = 'sparse' | 'narrow' | 'broad' | 'balanced' | 'manual'
const PAGE = 10
const PROTECTED = 2

function plan(
  ratio: HorizonInput['ratio'],
  likes: number,
  domains: number,
): {
  quota: number
  reason: Reason
} {
  if (ratio !== 'auto') return { quota: ratio, reason: 'manual' }
  if (likes < 3) return { quota: 2, reason: 'sparse' }
  if (domains <= 4) return { quota: 3, reason: 'narrow' }
  if (domains >= 7) return { quota: 1, reason: 'broad' }
  return { quota: 2, reason: 'balanced' }
}

const domains = (page: Art[]) => new Set(page.map((a) => a.cat)).size
function distance(a: Art, b: Art) {
  let d = 0
  for (let i = 0; i < 8; i++) d += (a.v[i] - b.v[i]) ** 2
  return Math.sqrt(d / 8)
}

function overlap(a: Art, b: Art) {
  if (!Object.hasOwn(byId, a.id) || !Object.hasOwn(byId, b.id)) return 0
  const left = tags(a),
    right = tags(b)
  let n = 0
  for (const tag of left) if (right.includes(tag)) n++
  return n / Math.max(1, left.length, right.length)
}

function similar(a: Art, b: Art) {
  if (a.cat !== b.cat) return false
  const gap = distance(a, b)
  return gap < 0.06 || (gap < 0.14 && overlap(a, b) >= 2 / 3)
}

// Only spread the first page. Prefer a fresh near-copy over an actual repeat
// if the pool runs out. Stable partitioning keeps v3.1 order in the long tail.
function suppressRepeats(items: Art[], visits: Map<string, number>) {
  const head: Art[] = [],
    rest: Art[] = [],
    viewed: Art[] = []
  for (const a of items) {
    if (visits.has(a.id)) viewed.push(a)
    else if (head.length < PAGE && !head.some((b) => similar(a, b))) head.push(a)
    else rest.push(a)
  }
  viewed.sort((a, b) => visits.get(a.id)! - visits.get(b.id)!)
  // With too few distinct works, fit deferred copies into the latest
  // compatible gap. Keep the first result and the fresh/seen boundary intact.
  while (head.length < PAGE && rest.length) {
    const a = rest.shift()!
    let slot = head.length
    while (slot > 0 && (similar(a, head[slot - 1]) || (head[slot] && similar(a, head[slot]))))
      slot--
    head.splice(slot || head.length, 0, a)
  }
  return head.concat(rest, viewed)
}

// Match an individual example on both axes and tags. A pooled union of tags
// would eventually give every new work full credit for prolific collectors.
function affinity(a: Art, examples: Art[]) {
  let best = 0
  for (const b of examples) {
    const visual = Math.max(0, 1 - distance(a, b) / 0.4)
    best = Math.max(best, 0.7 * visual + 0.3 * overlap(a, b))
  }
  return best
}

function explore(
  page: Art[],
  pool: Art[],
  likes: Art[],
  focus: Cat | undefined,
  quota: number,
  suppress: boolean,
) {
  // Track only surviving originals. An insertion must not make an original
  // singleton expendable on the next round (especially the requested focus).
  const counts = new Map<Cat, number>()
  for (const a of page) counts.set(a.cat, (counts.get(a.cat) ?? 0) + 1)
  const anchors = page.slice(0, PROTECTED)
  // Bound work even on long histories. The upstream rank already uses every
  // positive. Only an explicit category request can reach beyond eight pages.
  const examples = likes.slice(-12)
  const choices = new Map<Cat, { work: Art; score: number }>()
  for (const [i, a] of pool.entries()) {
    if (i >= 8 * PAGE && a.cat !== focus) continue
    if (a.cat !== focus && (counts.get(a.cat) ?? 0) >= 3) continue
    if (suppress && page.some((b) => similar(a, b))) continue
    const headFit = affinity(a, anchors)
    const fit = examples.length ? 0.75 * affinity(a, examples) + 0.25 * headFit : headFit
    if (fit < 0.15) continue
    const score = 0.6 / (1 + i / (2 * PAGE)) + 0.4 * fit
    if (score > (choices.get(a.cat)?.score ?? -Infinity)) choices.set(a.cat, { work: a, score })
  }

  // Each category gets at most one slot. A requested category gets the first
  // option even if already present, then unseen categories take precedence.
  const priority = (a: Art) => (a.cat === focus ? 2 : counts.has(a.cat) ? 0 : 1)
  const ordered = [...choices.values()].sort(
    (a, b) => priority(b.work) - priority(a.work) || b.score - a.score,
  )
  const inserted = new Set<string>()
  for (const { work } of ordered) {
    if (inserted.size >= quota) break
    let victim = page.length - 1
    while (victim >= PROTECTED) {
      const a = page[victim]
      if (!inserted.has(a.id) && counts.get(a.cat)! > 1) break
      victim--
    }
    if (victim < PROTECTED) break
    const [out] = page.splice(victim, 1)
    counts.set(out.cat, counts.get(out.cat)! - 1)
    const preferred = 4 + 2 * inserted.size
    let slot = preferred,
      gap = Infinity
    for (let i = PROTECTED; i <= page.length; i++) {
      if (page[i - 1].cat === work.cat || page[i]?.cat === work.cat) continue
      if (Math.abs(i - preferred) < gap) {
        gap = Math.abs(i - preferred)
        slot = i
      }
    }
    page.splice(slot, 0, work)
    inserted.add(work.id)
  }
  return inserted
}

/** Final local pass over a unique, already filtered v3.1 ranking. No retrieval. */
export function horizon({
  items: baseline,
  positive,
  viewed,
  ratio,
  suppress,
  focus,
}: HorizonInput) {
  const visits = new Map(viewed.map((id, i) => [id, i]))
  const liked = [...new Map(positive.map((a) => [a.id, a])).values()]
  const original = baseline.slice(0, PAGE)
  const domainsBefore = domains(original)
  const { quota, reason } = plan(ratio, liked.length, domainsBefore)
  const ranked = suppress ? suppressRepeats(baseline, visits) : baseline
  const page = ranked.slice(0, PAGE)
  const leading = new Set(original.map((a) => a.id))
  let inserted = new Set<string>()
  if (quota && ranked.length > PAGE) {
    // An item promoted by repeat suppression alone is never counted as an
    // exploration. Neither are previously opened items, even with suppression off.
    const pool = ranked.slice(PAGE).filter((a) => !leading.has(a.id) && !visits.has(a.id))
    inserted = explore(page, pool, liked, focus, quota, suppress)
  }
  const selected = new Set(page.map((a) => a.id))
  const items = inserted.size ? page.concat(ranked.filter((a) => !selected.has(a.id))) : ranked
  const evidence = new Map(
    baseline.map((a, i) => [
      a.id,
      {
        before: i + 1,
        after: i + 1,
        repeat: visits.has(a.id),
        explore: inserted.has(a.id),
      },
    ]),
  )
  items.forEach((a, i) => {
    evidence.get(a.id)!.after = i + 1
  })
  const repeats = (works: Art[]) => works.filter((a) => visits.has(a.id)).length
  return {
    items,
    baseline,
    quota,
    inserted: inserted.size,
    reason,
    evidence,
    domainsBefore,
    domainsAfter: domains(page),
    repeatsBefore: repeats(original),
    repeatsAfter: repeats(page),
  }
}

export type HorizonResult = ReturnType<typeof horizon>
