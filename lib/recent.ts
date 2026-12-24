import type { Entry } from './archive'

const halfLife = 90 * 24 * 60 * 60 * 1000

/** Keep the latest snapshot per local day, then weight by elapsed time since the newest. */
export function recentPreference(
  history: Entry[],
  now: number,
): { target: number[]; count: number } | null {
  if (!Number.isFinite(now)) return null
  const daily = new Map<string, { at: number; target: number[] }>()
  for (const { at, target } of history) {
    if (at === null || at > now) continue
    const date = new Date(at)
    if (!Number.isFinite(date.getTime())) continue
    const day = [date.getFullYear(), date.getMonth(), date.getDate()].join('/')
    const previous = daily.get(day)
    if (!previous || at >= previous.at) daily.set(day, { at, target })
  }
  if (daily.size < 2) return null
  const rows = [...daily.values()].sort((a, b) => b.at - a.at)
  const newest = rows[0].at
  const total = Array<number>(8).fill(0)
  let mass = 0
  for (const { at, target } of rows) {
    const weight = 2 ** ((at - newest) / halfLife)
    mass += weight
    for (let i = 0; i < total.length; i++) total[i] += target[i] * weight
  }
  return { target: total.map((n) => n / mass), count: daily.size }
}
