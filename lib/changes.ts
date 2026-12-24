import { changed, type Entry } from './archive'
import { edits } from './edits'
import type { Art, Cat } from './engine'
import { all, byId, categories } from './gallery'
import { eligible } from './recipes'

export type ShiftRecord = {
  id: string
  entry: Entry | null
  live: boolean
  works: Art[]
  sample?: [string, string]
}
export type ShiftMode = 'profile' | 'picks' | 'matched' | Cat
export type ShiftRow = { axis: number; from: number; to: number; delta: number }

// Keep same-day saves separate. A live profile identical to the most recent
// snapshot is one observation, not two independent records of the same data.
export function shiftRecords(
  history: Entry[],
  current: Entry | null,
  hidden: string[],
  muted: string[],
) {
  const allowed = new Set(eligible(all, hidden, muted).map((a) => a.id))
  const available = (ids: string[]) =>
    [...new Set(ids)].filter((id) => allowed.has(id)).map((id) => byId[id])
  const records: ShiftRecord[] = history.map((entry, i) => ({
    id: 'saved-' + i,
    entry,
    live: false,
    works: available(entry.ids),
  }))
  const last = records.at(-1)?.entry
  if (current) {
    if (
      last &&
      !changed(last, current) &&
      last.effective === current.effective &&
      scope(last) === scope(current)
    )
      records[records.length - 1].live = true
    else records.push({ id: 'live', entry: current, live: true, works: available(current.ids) })
  }
  const visible = records.filter((r) => r.works.length)
  // Examples are actual gallery selections, never attributed to a viewer.
  const samples: ShiftRecord[] = []
  for (const slug of ['morning', 'bloom', 'desert', 'citrus', 'stillness', 'noir', 'rain']) {
    const group = edits.find((e) => e.slug === slug)
    if (!group) continue
    const works = available(group.ids)
    if (works.length)
      samples.push({ id: slug, entry: null, live: false, works, sample: [group.zh, group.en] })
    if (samples.length === 3) break
  }
  return { visible, samples, omitted: records.length - visible.length }
}
function scope(entry: Entry) {
  return [...entry.cats].sort().join()
}
export function shiftBounds(records: ShiftRecord[], fromId?: string, toId?: string) {
  const toIndex = records.findIndex((r) => r.id === toId)
  const end = toIndex > 0 ? toIndex : records.length - 1
  const fromIndex = records.findIndex((r) => r.id === fromId)
  const start = fromIndex >= 0 && fromIndex < end ? fromIndex : end - 1
  return end > 0 ? { start, end, a: records[start], b: records[end] } : null
}

function mean(values: number[]) {
  return values.reduce((sum, n) => sum + n, 0) / values.length
}
function measure(works: Art[], matched: Cat[], i: number) {
  if (!matched.length) return mean(works.map((a) => a.v[i]))
  // Matched comparisons use identical category weights at both endpoints.
  return mean(matched.map((cat) => mean(works.filter((a) => a.cat === cat).map((a) => a.v[i]))))
}
export function compareShifts(a: ShiftRecord, b: ShiftRecord, requested: ShiftMode) {
  const shared = categories.filter(
    (c) => a.works.some((w) => w.cat === c) && b.works.some((w) => w.cat === c),
  )
  const hasProfiles = !!(a.entry && b.entry)
  const mode: ShiftMode =
    requested === 'profile' && hasProfiles
      ? 'profile'
      : requested === 'matched' && shared.length
        ? requested
        : (shared.find((c) => c === requested) ?? 'picks')
  const keep = (works: Art[]) =>
    works.filter((work) =>
      mode === 'matched'
        ? shared.includes(work.cat)
        : mode === 'profile' || mode === 'picks' || mode === work.cat,
    )
  const before = keep(a.works),
    after = keep(b.works)
  if (!before.length || !after.length) return null
  const old = new Set(before.map((a) => a.id)),
    recent = new Set(after.map((a) => a.id))
  const added = after.filter((a) => !old.has(a.id)),
    retained = after.filter((a) => old.has(a.id)),
    prior = before.filter((a) => !recent.has(a.id))
  const score = (r: ShiftRecord, works: Art[], i: number) =>
    Math.round(
      100 *
        (mode === 'profile' && r.entry
          ? r.entry.target[i]
          : measure(works, mode === 'matched' ? shared : [], i)),
    )
  const rows = Array.from({ length: 8 }, (_, axis) => {
    const from = score(a, before, axis),
      to = score(b, after, axis)
    return { axis, from, to, delta: to - from }
  })
  const ordered = [...rows].sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta) || x.axis - y.axis)
  return {
    before,
    after,
    added,
    retained,
    prior,
    mode,
    shared,
    rows,
    largest: ordered[0],
    smallest: ordered[7],
    scopeChanged: !!(a.entry && b.entry && scope(a.entry) !== scope(b.entry)),
    filtered: !!(
      (a.entry && a.entry.ids.length > a.works.length) ||
      (b.entry && b.entry.ids.length > b.works.length)
    ),
  }
}
export type ShiftComparison = NonNullable<ReturnType<typeof compareShifts>>
export function workScore(work: Art, axis: number) {
  return Math.round(work.v[axis] * 100)
}
// Prefer a distinctive pick at each endpoint. Choose the closest visible
// example to the selected score, not an extreme that would magnify a shift.
export function shiftPair(result: ShiftComparison, row: ShiftRow, step = 0) {
  const nearest = (pool: Art[], target: number) =>
    [...pool].sort(
      (a, b) =>
        Math.abs(workScore(a, row.axis) - target) - Math.abs(workScore(b, row.axis) - target),
    )
  const earlier = nearest(result.prior.length ? result.prior : result.before, row.from)
  const later = nearest(result.added.length ? result.added : result.after, row.to)
  return [earlier[step % earlier.length], later[step % later.length]] as const
}
