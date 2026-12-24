import { differences, type Entry } from './archive'
import { axes, byId, style } from './gallery'
import { boardColors } from './poster'

type Dated = Entry & { at: number }

function summarize(entries: Dated[]) {
  const frequencies = new Map<string, { name: string; cn: string; count: number }>()
  const samples = new Map<string, number>()
  for (const entry of entries) {
    const [name, cn] = style(entry.target)
    const current = frequencies.get(name)
    frequencies.set(name, { name, cn, count: (current?.count ?? 0) + 1 })
    for (const id of new Set(entry.ids))
      if (Object.hasOwn(byId, id)) samples.set(id, (samples.get(id) ?? 0) + 1)
  }
  // One vote per snapshot for styles, one sample per distinct artwork for colors.
  const styles = [...frequencies.values()].sort((a, b) => b.count - a.count)
  const works = [...samples].sort((a, b) => b[1] - a[1]).map(([id]) => byId[id])
  const first = entries[0],
    last = entries[entries.length - 1]
  return {
    count: entries.length,
    first,
    last,
    works,
    styles,
    changes: first.at === last.at ? [] : differences(first, last),
    differentScopes: [...first.cats].sort().join() !== [...last.cats].sort().join(),
  }
}

export function retrospect(history: Entry[]) {
  const dated = history
    .filter(
      (entry): entry is Dated => entry.at !== null && Number.isFinite(new Date(entry.at).getTime()),
    )
    .sort((a, b) => a.at - b.at)
  const groups = new Map<number, Dated[]>()
  for (const row of dated) {
    const year = new Date(row.at).getFullYear()
    if (!groups.has(year)) groups.set(year, [])
    groups.get(year)!.push(row)
  }
  const years = [...groups].reverse().map(([year, rows]) => {
    const months = Array.from({ length: 12 }, (_, month) => {
      const entries = rows.filter((row) => new Date(row.at).getMonth() === month)
      if (!entries.length) return null
      const summary = summarize(entries)
      return { ...summary, month, colors: boardColors(summary.works) }
    })
    return {
      year,
      ...summarize(rows),
      months,
      coverage: months.filter(Boolean).length,
    }
  })
  return { years, unknown: history.length - dated.length }
}

export type YearReview = ReturnType<typeof retrospect>['years'][number]
export type Period = ReturnType<typeof summarize>

export function monthName(month: number, zh: boolean) {
  return zh
    ? month + 1 + ' 月'
    : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][month]
}

export function commonStyles({ styles }: Period, zh: boolean) {
  const top = styles[0]
  const tied = styles.filter((st) => st.count === top.count)
  const labels = tied.map((st) => (zh ? st.cn : st.name))
  return { labels, count: top.count }
}

export function shiftText(period: Period, zh: boolean) {
  if (!period.changes.length)
    return zh
      ? '需要两个不同时间的记录才能比较。'
      : 'A comparison needs records from two different times.'
  const { index, delta } = period.changes[0]
  const label = axes(zh)[index][Number(delta > 0)]
  if (!delta) return zh ? '首尾记录的八项偏好取整后相同。' : 'All eight rounded scores stayed the same.'
  const n = Math.abs(delta)
  return zh
    ? '首尾对比，向「' + label + '」移动 ' + n + ' 点。'
    : 'First to last, ' +
        n +
        ' ' +
        (n === 1 ? 'point' : 'points') +
        ' toward ' +
        label.toLowerCase() +
        '.'
}
