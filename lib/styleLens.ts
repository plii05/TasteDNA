import type { Art, Cat } from './engine'
import { all, byId } from './gallery'
import { edits } from './edits'
import { eligible } from './recipes'
import { points } from './evidence'
import { bookLimit } from './book'

/** Resolve IDs through the gallery first. Every chart, thumbnail and outgoing
 * action uses the same canonical works after visibility and deduplication. */
export function lensSources(positive: Art[], focus: Art[], hidden: string[], muted: string[]) {
  const pool = eligible(all, hidden, muted)
  const visible = new Set(pool.map((a) => a.id))
  const select = (rows: Art[]) =>
    [...new Set(rows.map((a) => a.id))].filter((id) => visible.has(id)).map((id) => byId[id])
  const picks = select(positive)
  const selection = select(focus)
  const examples =
    selection.length || picks.length
      ? []
      : edits.flatMap((entry) => {
          const works = select(entry.ids.map((id) => byId[id]))
          if (works.length !== entry.ids.length) return []
          return [{ entry, works }]
        })
  return { pool, picks, selection, examples }
}

const means = (works: Art[]) =>
  Array.from({ length: 8 }, (_, i) => works.reduce((sum, a) => sum + a.v[i], 0) / works.length)

/** Mean of the visible catalog for each represented field, weighted by
 * the actual number of picks in that field. Swapping within a field keeps
 * this reference fixed. Deltas are always computed from the displayed points. */
export function lensReport(source: Art[], pool: Art[]) {
  const visible = new Map(pool.map((a) => [a.id, a]))
  const works = [...new Set(source.map((a) => a.id))].flatMap((id) => visible.get(id) ?? [])
  if (!works.length) return null
  const groups = new Map<Cat, number[]>()
  for (const a of works)
    if (!groups.has(a.cat)) {
      groups.set(a.cat, means(pool.filter((row) => row.cat === a.cat)))
    }
  const exact = means(works)
  const metrics = exact.map((value, i) => {
    const mean = points(value)
    const baseline = points(works.reduce((sum, a) => sum + groups.get(a.cat)![i], 0) / works.length)
    const delta = mean - baseline
    return { i, mean, baseline, delta }
  })
  const lead = metrics.reduce((best, next) =>
    Math.abs(next.delta) > Math.abs(best.delta) ? next : best,
  ).i
  return { works, metrics, lead, exact }
}
type Report = NonNullable<ReturnType<typeof lensReport>>

/** Pick a real near-average example, then look for a contrasting work in the
 * same field. The other seven axes should change as little as possible.
 * Exclude existing picks even when working with a temporary search selection. */
export function lensPair(
  report: Report,
  pool: Art[],
  axis: number,
  requested: string,
  avoid: Art[],
) {
  const { works, exact } = report
  const exclude = new Set([...works, ...avoid].map((a) => a.id))
  const others = pool.filter((a) => !exclude.has(a.id))
  const distance = (art: Art) => Math.abs(art.v[axis] - exact[axis])
  const candidates = works.slice().sort((a, b) => distance(a) - distance(b))
  const series = (a: Art) =>
    others.filter((b) => a.cat === b.cat && Math.abs(points(b.v[axis]) - points(a.v[axis])) >= 15)
  const reference =
    works.find((a) => a.id === requested) ??
    candidates.find((a) => series(a).length) ??
    candidates[0]
  const contrast = (b: Art) => {
    const gap = b.v[axis] - reference.v[axis]
    const drift = b.v.reduce((sum, v, i) => (i === axis ? sum : sum + (v - reference.v[i]) ** 2), 0)
    const counter = report.metrics[axis].delta * gap < 0
    return Math.sqrt(drift / 7) - Math.abs(gap) * 0.28 - (counter ? 0.16 : 0)
  }
  const options = series(reference)
    .map((a) => ({ a, cost: contrast(a) }))
    .sort((a, b) => a.cost - b.cost)
    .map((row) => row.a)
  return { reference, options }
}

/** This experiment only returns a new array. Never change a saved collection. */
export function tryLensSwap(works: Art[], reference: Art, replacement?: Art) {
  if (
    !replacement ||
    reference.cat !== replacement.cat ||
    works.some((a) => a.id === replacement.id)
  )
    return works
  return works.map((a) => (a.id === reference.id ? replacement : a))
}

/** When the source outgrows a book, keep the chosen work in its own place
 * among a contiguous window of prints. Show exactly what is sent to the editor. */
export function lensBook(works: Art[], current: Art) {
  const index = works.findIndex((a) => a.id === current.id)
  const first = Math.max(0, Math.min(index - Math.floor(bookLimit / 2), works.length - bookLimit))
  return works.slice(first, first + bookLimit).map((a) => a.id)
}
