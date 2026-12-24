import type { Art } from './engine'
import { all, byId, categories, personalized } from './gallery'
import { eligible } from './recipes'
import { rng, shuffle } from './evalRanking'
import { readFolio, type Folio } from './folio'

export type DayEntry = { day: string; id: string; note: string }
export const calendarLimit = 3660
export const dayNoteLength = 100
const two = (n: number) => String(n).padStart(2, '0')

// Store civil dates, never UTC timestamps derived from a visitor's local midnight.
export function dateKey(now: number) {
  const d = new Date(now)
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate())
}
export function validDay(s: unknown): s is string {
  if (typeof s !== 'string' || !/^(19|20|21)\d\d-\d\d-\d\d$/.test(s)) return false
  const d = new Date(s + 'T00:00:00Z')
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s
}
function verify(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid calendar entry')
}
export function readCalendar(raw: unknown): DayEntry[] {
  verify(Array.isArray(raw) && raw.length <= calendarLimit)
  const seen = new Set<string>()
  return Array.from(raw, (r: unknown) => {
    verify(
      r &&
        typeof r === 'object' &&
        !Array.isArray(r) &&
        Object.keys(r).length === 3 &&
        ['day', 'id', 'note'].every((k) => Object.hasOwn(r, k)),
    )
    const { day, id, note } = r as Record<string, unknown>
    verify(validDay(day) && !seen.has(day))
    verify(typeof id === 'string' && Object.hasOwn(byId, id))
    verify(
      typeof note === 'string' &&
        note.length <= dayNoteLength &&
        !/[\u0000-\u001f\u007f\u2028\u2029\ud800-\udfff]/u.test(note),
    )
    seen.add(day)
    return { day, id, note }
  })
}
export function putDay(entries: DayEntry[], entry: DayEntry) {
  return readCalendar([...entries.filter((r) => r.day !== entry.day), entry]).sort((a, b) =>
    b.day.localeCompare(a.day),
  )
}
export function monthDays(month: string) {
  verify(validDay(month + '-01'))
  const [y, m] = month.split('-').map(Number)
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7
  return { offset, days: Array.from({ length }, (_, i) => month + '-' + two(i + 1)) }
}
export function stepMonth(day: string, delta: number) {
  verify(validDay(day) && Number.isInteger(delta))
  const [y, m, d] = day.split('-').map(Number)
  const next = new Date(Date.UTC(y, m - 1 + delta, 1))
  if (!(next.getUTCFullYear() >= 1900 && next.getUTCFullYear() <= 2199)) return day
  const { days } = monthDays(next.toISOString().slice(0, 7))
  return days[Math.min(d, days.length) - 1]
}
type CalendarInput = { positive: Art[]; target: number[]; hidden: string[]; muted: string[] }
export type CalendarTile = { day: string; art?: Art; recorded: boolean; filtered: boolean }
export function calendarPlan(month: string, p: CalendarInput) {
  const { offset, days } = monthDays(month)
  const pool = eligible(all, p.hidden, p.muted)
  const likes = eligible(p.positive, p.hidden, p.muted)
  const liked = new Set(likes.map((a) => a.id))
  const personal = likes.length > 0
  const ranked = personal ? personalized(pool, p.target, likes, [], 0) : pool
  const seed = Number(month.replace('-', ''))
  const domains = shuffle(categories, rng(seed))
  const used = new Set<string>()
  const base = days.map((day, i) => {
    // Rotate the highlighted domain. Keep some days free of that constraint, letting
    // the visitor's strongest matches lead. Jitter varies choices across months.
    const random = rng(seed * 100 + i)
    const focus = domains[i % domains.length]
    const explore = i % 3 === 1
    let best: Art | undefined,
      score = -Infinity
    for (const [pos, a] of ranked.entries()) {
      const noise = random()
      if (used.has(a.id)) continue
      const rank = personal ? 1 - pos / ranked.length : 0
      const candidate =
        noise +
        (explore ? 0.42 : 1.8) * rank +
        (i % 4 !== 3 && a.cat === focus ? 1.25 : 0) -
        (liked.has(a.id) ? 2 : 0)
      if (candidate > score) {
        score = candidate
        best = a
      }
    }
    if (best) used.add(best.id)
    return { day, art: best }
  })
  return { base, offset, pool, personal }
}
export type Plan = ReturnType<typeof calendarPlan>
// Resolve fixed picks first. Only conflicting suggestions can move when recording a day.
// Two intentionally recorded days may feature the same work.
export function resolveMonth(
  plan: Plan,
  entries: DayEntry[],
  swaps: Record<string, string> = {},
): CalendarTile[] {
  const saved = new Map(entries.map((r) => [r.day, r.id]))
  const allowed = new Set(plan.pool.map((a) => a.id))
  const reserved = new Set<string>()
  const tiles: CalendarTile[] = plan.base.map(({ day }) => {
    const original = saved.get(day),
      swap = swaps[day]
    const id = allowed.has(swap) ? swap : original
    const art = id && allowed.has(id) ? byId[id] : undefined
    if (art) reserved.add(art.id)
    return {
      day,
      art,
      recorded: !!original,
      filtered: !!original && !allowed.has(original) && !art,
    }
  })
  for (const [i, tile] of tiles.entries()) {
    const a = plan.base[i].art
    if (tile.art || tile.filtered || !a || reserved.has(a.id)) continue
    tile.art = a
    reserved.add(a.id)
  }
  const free = plan.pool.filter((a) => !reserved.has(a.id))
  for (const tile of tiles) {
    if (!tile.art && !tile.filtered) tile.art = free.shift()
  }
  return tiles
}
export function alternatives(plan: Plan, tiles: CalendarTile[], day: string) {
  const taken = new Set(tiles.filter((t) => t.day !== day && t.art).map((t) => t.art!.id))
  return shuffle(
    plan.pool.filter((a) => !taken.has(a.id)),
    rng(Number(day.replaceAll('-', ''))),
  )
}
export function calendarFolio(
  tiles: CalendarTile[],
  zh: boolean,
  recordsOnly: boolean,
): Folio | null {
  const seen = new Set<string>()
  const works = tiles.filter((t) => {
    if (!t.art || seen.has(t.art.id) || (recordsOnly && !t.recorded)) return false
    seen.add(t.art.id)
    return true
  })
  if (!works.length) return null
  const take = recordsOnly ? 18 : 12
  const sequence =
    works.length <= take
      ? works
      : Array.from(
          { length: take },
          (_, i) => works[Math.round((i * (works.length - 1)) / (take - 1))],
        )
  const date = sequence[0].day
  const month = monthLabel(date, zh)
  const sections: Folio['sections'] = []
  const chapters = Math.min(3, Math.ceil(sequence.length / 4))
  for (let i = 0; i < chapters; i++) {
    const part = sequence.slice(
      Math.round((i * sequence.length) / chapters),
      Math.round(((i + 1) * sequence.length) / chapters),
    )
    const days = part.map((item) => Number(item.day.slice(-2)))
    const span = days[0] + (days.length > 1 ? '–' + days.at(-1) : '')
    sections.push({
      title: zh ? span + ' 日' : (days.length > 1 ? 'Days ' : 'Day ') + span,
      ids: part.map((t) => t.art!.id),
    })
  }
  // A portfolio never carries notes, profile data or the rest of the diary.
  return readFolio({
    title:
      month +
      (zh
        ? recordsOnly
          ? ' · 我的记录'
          : ' · 月历精选'
        : recordsOnly
          ? ' · My journal'
          : ' · Highlights'),
    name: '',
    bio: '',
    paper: 'white',
    layout: 'grid',
    sections,
  })
}
export function monthLabel(day: string, zh: boolean) {
  const [year, month] = day.split('-')
  return zh
    ? year + ' 年 ' + Number(month) + ' 月'
    : new Intl.DateTimeFormat('en', { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(
        new Date(day + 'T00:00:00Z'),
      )
}
export function dayLabel(day: string, zh: boolean) {
  const [, month, d] = day.split('-')
  return zh
    ? Number(month) + ' 月 ' + Number(d) + ' 日'
    : new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
        new Date(day + 'T00:00:00Z'),
      )
}
