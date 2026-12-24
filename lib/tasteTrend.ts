import { differences, type Entry } from './archive'
import { axes } from './gallery'

export type TrendSpan = 0 | 30 | 90
type Day = { entry: Entry; index: number; at: number; date: number; count: number }

// Treat local dates as civil days. Midnight-to-midnight can be 23 or 25 hours apart.
function localDate(at: number) {
  const d = new Date(at)
  const date = new Date(0)
  date.setUTCFullYear(d.getFullYear(), d.getMonth(), d.getDate())
  return date.getTime() / 86400000
}

export function sameLocalDate(a: Entry, b: Entry) {
  return a.at !== null && b.at !== null && localDate(a.at) === localDate(b.at)
}

export function tasteTrend(history: Entry[], now = Date.now(), span: TrendSpan = 0) {
  const grouped = new Map<number, Day>()
  let skipped = 0
  history.forEach((entry, index) => {
    const { at } = entry
    const date = at === null ? NaN : localDate(at)
    if (at === null || !Number.isFinite(now) || at > now || !Number.isFinite(date)) {
      skipped++
      return
    }
    const previous = grouped.get(date)
    // Equal timestamps use the last saved item, matching recentPreference.
    if (!previous || previous.at <= at) {
      grouped.set(date, { entry, index, at, date, count: (previous?.count ?? 0) + 1 })
    } else previous.count++
  })
  const ordered = [...grouped.values()].sort((a, b) => a.at - b.at)
  const newest = ordered.at(-1)
  const days = !span || !newest ? ordered : ordered.filter((day) => newest.date - day.date < span)
  const edits = days.reduce((sum, day) => sum + day.count - 1, 0)
  const scopesDiffer = new Set(days.map((day) => [...day.entry.cats].sort().join())).size > 1
  const first = days[0]?.entry
  const last = newest?.entry
  const comparable = days.length > 1
  const traits =
    first && last && comparable
      ? differences(first, last)
          .map((change) => {
            const values = days.map((day) => Math.round(day.entry.target[change.index] * 100))
            const min = Math.min(...values),
              max = Math.max(...values)
            return { ...change, values, min, max, spread: max - min }
          })
          .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.spread - a.spread)
      : []
  const picks = days.map((day) => new Set(day.entry.ids))
  const latest = comparable ? [...picks[picks.length - 1]] : []
  // A work held in a board may appear every day without being picked again.
  const common = latest.filter((id) => picks.every((set) => set.has(id)))
  const newIds = latest.filter((id) => !picks[0].has(id))
  return { days, traits, common, newIds, scopesDiffer, skipped, edits, totalDays: ordered.length }
}

export type Trend = ReturnType<typeof tasteTrend>

export function trendText({ traits, days, scopesDiffer, totalDays }: Trend, zh: boolean) {
  if (!traits.length) {
    if (totalDays > days.length)
      return zh
        ? '这段时间只有一天有记录，换个更长的范围再看。'
        : 'This range has only one recorded day. Try a longer period.'
    return zh
      ? '至少需要两个不同日期的记录，才能比较跨日变化。'
      : 'Save records on at least two different dates to compare days.'
  }
  const largest = traits[0]
  const step = Math.abs(largest.delta)
  const ends = axes(zh)[largest.index]
  const toward = ends[Number(largest.delta > 0)]
  const noun = step === 1 ? 'point' : 'points'
  let message = zh
    ? '首尾两天的八项偏好取整后相同。'
    : 'All eight rounded scores match on the first and last days.'
  if (step) {
    message = zh
      ? `共有 ${days.length} 天的记录。首尾变化最大的是「${ends.join(' / ')}」，从 ${largest.start} 到 ${largest.end}，向「${toward}」移动 ${step} 点。`
      : `Across ${days.length} recorded days, the largest first-to-last shift was ${step} ${noun} toward ${toward.toLowerCase()}, from ${largest.start} to ${largest.end}.`
  } else if (largest.spread) {
    message += zh
      ? `期间「${ends.join(' / ')}」波动最大，最低 ${largest.min} 点，最高 ${largest.max} 点。`
      : ` The widest range was ${largest.min}–${largest.max} on the ${ends.join(' / ')} scale.`
  }
  return (
    message +
    (scopesDiffer
      ? zh
        ? '测试领域有变化，选题也会影响分数。'
        : ' Category coverage changed and may affect the scores.'
      : '')
  )
}

export function trendSummary(history: Entry[], zh: boolean, now = Date.now()) {
  return trendText(tasteTrend(history, now), zh)
}
