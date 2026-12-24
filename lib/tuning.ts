import { nearestClipScores } from './clipScores'
import type { Art } from './engine'
import { byId, tags, vectors } from './gallery'

/** Null axes follow the selected profile, even when the recommendation basis changes. */
export type Tune = { axes: (number | null)[]; anchor: string }
export const tunePresets: { zh: string; en: string; axes: Tune['axes'] }[] = [
  { zh: '晨光留白', en: 'Morning light', axes: [22, null, 87, 14, null, null, null, 20] },
  { zh: '暖调胶片', en: 'Warm film', axes: [46, 83, 40, null, null, 12, null, null] },
  { zh: '霓虹夜色', en: 'After dark', axes: [92, 25, 15, null, null, 85, null, 89] },
]

export function readTune(raw: unknown, hidden: string[] = [], muted: string[] = []): Tune {
  const input = raw && typeof raw === 'object' ? (raw as Partial<Tune>) : {}
  const values = Array.isArray(input.axes) && input.axes.length === 8 ? input.axes : []
  const axes = Array.from({ length: 8 }, (_, i) => {
    const n = values[i]
    return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100 ? n : null
  })
  const id = input.anchor
  const anchor =
    typeof id === 'string' &&
    Object.hasOwn(byId, id) &&
    !hidden.includes(id) &&
    !tags(byId[id]).some((tag) => muted.includes(tag))
      ? id
      : ''
  return { axes, anchor }
}

export const tuned = (t: Tune) => !!t.anchor || t.axes.some((x) => x !== null)

export function setAxis(t: Tune, target: number[], axis: number, value: number | null): Tune {
  const axes = t.axes.map((x, i) =>
    i !== axis ? x : value === Math.round(100 * target[i]) ? null : value,
  )
  return readTune({ ...t, axes })
}

// Use the mean rank of ties so a constant signal cannot disturb another signal.
function ranks(losses: number[]) {
  const order = losses.map((_, i) => i).sort((i, j) => losses[i] - losses[j])
  const result: number[] = []
  for (let i = 0; i < order.length;) {
    let j = i + 1
    while (j < order.length && losses[order[j]] === losses[order[i]]) j++
    for (let k = i; k < j; k++) result[order[k]] = (i + j - 1) / 2
    i = j
  }
  return result
}

/** Modify order only, after explicit exclusions, filters and discovery mode are applied.
 * Use ranks rather than adding distances of different scales to the existing order. */
export function rerank(base: Art[], target: number[], t: Tune): Art[] {
  if (!tuned(t) || base.length < 2) return base
  const chosen = t.axes.map((x, i) => (x === null ? target[i] : x / 100))
  const weights = chosen.map((x, i) => Math.abs(x - target[i]))
  const shift = Math.max(...weights)
  const cost = base.map((_, i) => i)
  if (shift > 0) {
    const distances = base.map((art) =>
      weights.reduce((sum, w, i) => sum + w * (art.v[i] - chosen[i]) ** 2, 0),
    )
    // A small slider nudge has less influence than a deliberate change in direction.
    ranks(distances).forEach((place, i) => (cost[i] += place * 4 * shift))
  }
  if (t.anchor) {
    const similarities = nearestClipScores(
      base.map((a) => vectors[a.id]),
      [vectors[t.anchor]],
    )
    ranks(similarities.map((s) => -s)).forEach((place, i) => (cost[i] += place * 2))
    // Show alternatives first, retaining the selected reference in the same candidate set.
    const self = base.findIndex((a) => a.id === t.anchor)
    if (self !== -1) cost[self] = Infinity
  }
  return base
    .map((a, i) => ({ a, loss: cost[i] }))
    .sort((x, y) => x.loss - y.loss)
    .map((x) => x.a)
}

export function tuneDifference(before: Art[], after: Art[]) {
  const n = Math.min(6, before.length, after.length)
  const originals = new Set(before.slice(0, n).map((a) => a.id))
  const top = after.slice(0, n)
  const fresh = top.filter((a) => !originals.has(a.id)).length
  const moved = top.filter((a, i) => before[i].id !== a.id).length
  return { n, fresh, moved }
}
