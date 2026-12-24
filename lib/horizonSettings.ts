import { byId, categories } from './gallery'
import type { Art } from './engine'
import { eligible } from './recipes'
import { horizon, type HorizonInput } from './horizon'

export type HorizonPrefs = Pick<HorizonInput, 'ratio' | 'suppress' | 'focus'>
export const horizonKey = 'tastedna.horizon.v1'
export const standard: HorizonPrefs = { ratio: 0, suppress: false }
export const suggested: HorizonPrefs = { ratio: 'auto', suppress: true }
export const exploring = (x: HorizonPrefs) => x.ratio !== 0 || x.suppress
export const samePlan = (a: HorizonPrefs, b: HorizonPrefs) =>
  a.ratio === b.ratio && a.suppress === b.suppress && a.focus === b.focus
export function readHorizon(raw: string | null): HorizonPrefs {
  try {
    const x = JSON.parse(raw || 'null')
    if (!x || !['auto', 0, 1, 2, 3].includes(x.ratio) || typeof x.suppress !== 'boolean')
      return standard
    return {
      ratio: x.ratio,
      suppress: x.suppress,
      ...(x.ratio !== 0 && categories.includes(x.focus) ? { focus: x.focus } : {}),
    }
  } catch {
    return standard
  }
}
export function visibleIds(ids: string[], hidden: string[], muted: string[]) {
  const unique = Array.from(new Set(ids.slice().reverse())).reverse()
  return eligible(
    unique.filter((id) => Object.hasOwn(byId, id)).map((id) => byId[id]),
    hidden,
    muted,
  ).map((a) => a.id)
}
export function exploreFeed(
  items: Art[],
  positive: Art[],
  visits: string[],
  sample: string[],
  hidden: string[],
  muted: string[],
  prefs: HorizonPrefs,
) {
  const viewed = visibleIds([...visits, ...sample], hidden, muted)
  const likes = eligible(positive, hidden, muted)
  return {
    viewed,
    likes,
    ranking: horizon({ items, positive: likes, viewed: viewed.slice(-40), ...prefs }),
  }
}
