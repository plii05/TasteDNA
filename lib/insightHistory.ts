import { dateKey, validDay } from './calendar'
import type { PersonalPhoto } from './photoTypes'

export type HistorySelection = {
  a: string
  b: string
  first: PersonalPhoto[]
  second: PersonalPhoto[]
  manual: boolean
}
export type Interval = 'month' | 'day'
export type Side = 'A' | 'B'
export type Grouping = Map<string, Side | null>
export type ImportBucket = { key: string; photos: PersonalPhoto[] }

// Use the same local civil day as the calendar. Sample art has no import history.
export function importPeriods(photos: PersonalPhoto[], interval: Interval): ImportBucket[] {
  const groups = new Map<string, PersonalPhoto[]>()
  for (const photo of photos) {
    if (photo.id.startsWith('local-sample-') || !Number.isFinite(photo.at) || photo.at <= 0)
      continue
    const day = dateKey(photo.at)
    if (!validDay(day)) continue
    const key = interval === 'month' ? day.slice(0, 7) : day
    const group = groups.get(key)
    if (group) group.push(photo)
    else groups.set(key, [photo])
  }
  return [...groups.keys()].sort().map((key) => ({ key, photos: groups.get(key)! }))
}

export function historySummary(photos: PersonalPhoto[]) {
  const days = importPeriods(photos, 'day')
  return {
    days: days.length,
    months: new Set(days.map(({ key }) => key.slice(0, 7))).size,
    first: days[0]?.key ?? '',
    last: days.at(-1)?.key ?? '',
  }
}

// When the earlier selector passes the later one, pick the latest valid period.
// Recompute from current rows so changing the scope cannot reveal filtered photos.
export function dateSelection(
  buckets: ImportBucket[],
  a?: string,
  b?: string,
): HistorySelection | null {
  if (buckets.length < 2) return null
  const left = buckets.slice(0, -1).find((row) => row.key === a) ?? buckets[0]
  const right = buckets.find((row) => row.key === b && row.key > left.key) ?? buckets.at(-1)!
  return { a: left.key, b: right.key, first: left.photos, second: right.photos, manual: false }
}

// One assignment per ID. Selecting the same side again removes it from the
// comparison only. This never changes a photo, favorite, album or import date.
export function alternating(photos: PersonalPhoto[]): Grouping {
  return new Map(photos.map((p, i) => [p.id, i % 2 === 0 ? 'A' : 'B']))
}
export function assign(groups: Grouping, id: string, side: Side): Grouping {
  return new Map(groups).set(id, groups.get(id) === side ? null : side)
}
export function manualSelection(photos: PersonalPhoto[], groups: Grouping): HistorySelection {
  const first = photos.filter((photo) => groups.get(photo.id) === 'A')
  const second = photos.filter((photo) => groups.get(photo.id) === 'B')
  return { a: 'A', b: 'B', first, second, manual: true }
}

// A timeline click compares the selected period with the preceding populated
// period. The first period pairs with the next populated one.
export function adjacentPeriods(periods: ImportBucket[], key: string) {
  const position = periods.findIndex((row) => row.key === key)
  if (periods.length < 2 || position < 0) return null
  const b = Math.max(1, position)
  return { a: periods[b - 1].key, b: periods[b].key }
}
