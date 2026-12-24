import type { Art, Cat } from './engine'
import { jointSelection } from './friends'
import { eligible } from './recipes'

export type Balance = 'you' | 'both' | 'peer'
export type DuoQuery = {
  left: number[]
  right: number[]
  focus: number | null
  balance: Balance
  domain: Cat | ''
}
export const groupSize = 6

// The chosen axis counts four times for ranking. The displayed eight-trait
// similarity still uses the unweighted, original profile.
function distance(a: number[], b: number[], focus: number | null) {
  const total = a.reduce((s, value, i) => s + (i === focus ? 4 : 1) * (value - b[i]) ** 2, 0)
  return Math.sqrt(total / (a.length + (focus === null ? 0 : 3)))
}

export function duoPicks(
  pool: Art[],
  { left, right, focus, balance, domain }: DuoQuery,
  hidden: string[],
  muted: string[],
  seen: string[],
) {
  const available = eligible(pool, [...hidden, ...seen], muted).filter(
    (a) => !domain || a.cat === domain,
  )
  const remaining = available.length
  // Keep the original readers' shared selection intact as the default.
  if (focus === null && balance === 'both')
    return { works: jointSelection(available, left, right, []), remaining }
  const ranked = available.map((art) => {
    const a = distance(art.v, left, focus)
    const b = distance(art.v, right, focus)
    const cost =
      balance === 'you'
        ? 0.8 * a + 0.2 * b
        : balance === 'peer'
          ? 0.2 * a + 0.8 * b
          : 0.6 * Math.max(a, b) + 0.2 * (a + b)
    return { art, cost, nearest: 1 }
  })
  const works: Art[] = []
  while (ranked.length && works.length < groupSize) {
    let best = Infinity,
      index = 0
    ranked.forEach((r, i) => {
      const value = r.cost - 0.16 * r.nearest
      if (value < best) {
        best = value
        index = i
      }
    })
    const { art } = ranked.splice(index, 1)[0]
    works.push(art)
    for (const r of ranked) r.nearest = Math.min(r.nearest, distance(art.v, r.art.v, null))
  }
  return { works, remaining }
}
