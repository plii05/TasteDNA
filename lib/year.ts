import type { AppState } from './archive'
import { readFolio } from './folio'
import { dateKey, validDay } from './calendar'
import type { Art } from './engine'
import { all, axes, byId, category } from './gallery'
import { eligible } from './recipes'
import { selectionReport, type SelectionReport } from './tasteReport'
import { tasteTrend } from './tasteTrend'
import { sharedPalette } from './visualSet'

type Source = Pick<AppState, 'history' | 'calendar' | 'hidden' | 'muted'>
type Day = { day: string; calendar?: string; snapshot: string[] }
const exampleIds = [
  'g9367027',
  'n61021',
  'r136510',
  'p7523',
  'a20015',
  'r111654',
  'l24854',
  'n61032',
  'f13887',
  'r141639',
  'g141146',
  'n61023',
]

// A snapshot may still contain last year's saves. Count its visible works once,
// and distinguish dates represented in the archive from visits to the site.
function archive(state: Source, now: number, visible: Set<string>) {
  const today = dateKey(now)
  const days = new Map<string, Day>()
  for (const { day, id } of state.calendar ?? []) {
    if (validDay(day) && day <= today && visible.has(id))
      days.set(day, { day, calendar: id, snapshot: [] })
  }
  const history = state.history.filter(
    (e) => e.kind !== 'previous' && e.at !== null && e.at > 0 && e.effective > 0,
  )
  for (const { entry, at } of tasteTrend(history, now).days) {
    const day = dateKey(at)
    const snapshot = entry.ids.filter((id) => visible.has(id))
    if (validDay(day) && snapshot.length) days.set(day, { ...days.get(day), day, snapshot })
  }
  return Array.from(days.values()).sort((a, b) => a.day.localeCompare(b.day))
}
function uniqueWorks(days: Day[]) {
  const ids = new Set<string>()
  for (const day of days) {
    if (day.calendar) ids.add(day.calendar)
    for (const id of day.snapshot) ids.add(id)
  }
  return Array.from(ids, (id) => byId[id])
}
const mean = (works: Art[], i: number) => works.reduce((sum, a) => sum + a.v[i], 0) / works.length

// Representative rather than a claim that the user ranked these works.
function closest(works: Art[]) {
  if (!works.length) return []
  const center = works[0].v.map((_, i) => mean(works, i))
  return works
    .map((a) => ({ a, d: a.v.reduce((sum, v, i) => sum + (v - center[i]) ** 2, 0) }))
    .sort((a, b) => a.d - b.d)
    .map((row) => row.a)
}
function cover(works: Art[], example: boolean) {
  if (example) return works.slice(0, 3)
  const order = closest(works)
  const picks: Art[] = []
  for (const a of order) {
    if (!picks.some((b) => b.cat === a.cat)) picks.push(a)
    if (picks.length === 3) return picks
  }
  return [...picks, ...order.filter((a) => !picks.includes(a))].slice(0, 3)
}

// Keep the first appearance in the year, give every active month a turn,
// then preserve chronological order in the handoff to the portfolio editor.
function highlights(months: Art[][]) {
  const seen = new Set<string>()
  const buckets = months.map((works) =>
    closest(
      works.filter((a) => {
        if (seen.has(a.id)) return false
        seen.add(a.id)
        return true
      }),
    ),
  )
  const selected = new Set<string>()
  for (let i = 0; i < 12 && selected.size < 12; i++) {
    for (const group of buckets) {
      if (group[i]) selected.add(group[i].id)
      if (selected.size === 12) break
    }
  }
  return Array.from(seen).filter((id) => selected.has(id))
}

type Month = { number: number; days: number; works: Art[]; cover?: Art }
function monthShift(months: Month[]) {
  const active = months.filter((m) => m.works.length)
  if (active.length < 2) return null
  const first = active[0],
    last = active[active.length - 1]
  const shift = first.works[0].v
    .map((_, i) => {
      const a = Math.round(mean(first.works, i) * 100),
        b = Math.round(mean(last.works, i) * 100)
      return { i, a, b, delta: b - a }
    })
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0]
  return { ...shift, first: first.number, last: last.number }
}
export function yearReport(state: Source, now: number, requested?: number) {
  const visible = new Set(eligible(all, state.hidden, state.muted ?? []).map((a) => a.id))
  const days = archive(state, now, visible)
  const current = new Date(now).getFullYear()
  const years = Array.from(new Set([current, ...days.map((d) => Number(d.day.slice(0, 4)))])).sort(
    (a, b) => b - a,
  )
  const year =
    requested !== undefined && years.includes(requested)
      ? requested
      : Number(days.at(-1)?.day.slice(0, 4) ?? current)
  const records = days.filter((d) => d.day.startsWith(year + '-'))
  const example = !(state.calendar?.length || state.history.length)
  const works = example
    ? exampleIds.filter((id) => visible.has(id)).map((id) => byId[id])
    : uniqueWorks(records)
  const months: Month[] = Array.from({ length: 12 }, (_, i) => {
    const days = records.filter((d) => Number(d.day.slice(5, 7)) === i + 1)
    const items = uniqueWorks(days)
    return { number: i + 1, days: days.length, works: items, cover: closest(items)[0] }
  })
  const palette = sharedPalette(
    works.map((a) => ({
      raw: [],
      layout: [],
      palette: a.palette.map((hex) => ({ hex, weight: 1 })),
    })),
  )
  return {
    year,
    years,
    example,
    works,
    months,
    palette,
    analysis: selectionReport(works),
    cover: cover(works, example),
    shift: monthShift(months),
    picks: example ? works.map((a) => a.id) : highlights(months.map((m) => m.works)),
    dates: records.length,
    calendar: records.filter((r) => r.calendar).length,
    snapshots: records.filter((r) => r.snapshot.length).length,
    active: months.filter((m) => m.days > 0).length,
  }
}
export type YearReport = ReturnType<typeof yearReport>
export function yearWords(a: SelectionReport, z: boolean) {
  if (a.works.length < 3) return a.domains.map((d) => category(d.cat, z)).join(' · ')
  const terms = a.rows.flatMap((r) => (r.side === null ? [] : [axes(z)[r.i][r.side]]))
  return terms.slice(0, 2).join(' · ') || (z ? '多种风格' : 'A mix of styles')
}

// The public collection carries month labels only, never daily notes or record timestamps.
export function yearFolio(report: YearReport, zh: boolean) {
  const { picks, months, example, year } = report
  if (!picks.length) return null
  const month = (id: string) => months.find((m) => m.works.some((a) => a.id === id))?.number
  const label = (n: number) =>
    zh ? n + ' 月' : new Date(2020, n - 1, 1).toLocaleString('en', { month: 'short' })
  const chapterNames = zh ? ['初见', '回声', '余韵'] : ['First sight', 'Echoes', 'Afterglow']
  const count = Math.ceil(picks.length / 4)
  const sections = Array.from({ length: count }, (_, i) => {
    const ids = picks.slice(
      Math.ceil((i * picks.length) / count),
      Math.ceil(((i + 1) * picks.length) / count),
    )
    const start = month(ids[0]),
      end = month(ids[ids.length - 1])
    const dates =
      start && end ? (start === end ? label(start) : label(start) + ' – ' + label(end)) : ''
    return { title: dates ? dates + ' · ' + chapterNames[i] : chapterNames[i], ids }
  })
  return readFolio({
    title: example
      ? zh
        ? '四季之间 · 馆藏选辑'
        : 'Between seasons · Gallery picks'
      : zh
        ? year + ' · 这一年的目光'
        : year + ' · A year in pictures',
    name: '',
    bio: '',
    layout: 'mosaic',
    paper: 'white',
    coverStyle: 'type',
    sections,
  })
}
