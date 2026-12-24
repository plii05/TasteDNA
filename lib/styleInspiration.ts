import { normalizeHex, oklab } from './colorMatch'
import { byId } from './gallery'
import { visualAxes, type InsightSignals } from './insightSignals'
import type { Visual } from './reference'
import catalogue from './reference-index.json'

type Pick = { id: string; axis: number; from: number; to: number; hex: string }
type Chip = { hex: string; lab: number[]; weight: number }
const library: Record<string, Visual> = catalogue
// Only public, fixed catalogue measurements are cached across queries.
const measured = new Map<string, { axes: number[]; colors: Chip[] }>()

function work(id: string) {
  let entry = measured.get(id)
  if (!entry) {
    const visual = library[id]
    entry = {
      axes: visualAxes([visual]),
      colors: visual.palette.map(({ hex, weight }) => ({ hex, weight, lab: oklab(hex) })),
    }
    measured.set(id, entry)
  }
  return entry
}

// Symmetric, area-weighted nearest swatches. A small matching accent alone
// cannot compensate for a large area of unrelated colour in either palette.
function paletteDistance(profile: Chip[], colors: Chip[]) {
  let best = Infinity
  let hex = profile[0].hex
  const gaps = colors.map(() => Infinity)
  let distance = 0
  for (const chip of profile) {
    let nearest = Infinity
    const [l, a, b] = chip.lab
    for (const [i, { lab }] of colors.entries()) {
      const gap = Math.hypot(l - lab[0], a - lab[1], b - lab[2])
      gaps[i] = Math.min(gaps[i], gap)
      nearest = Math.min(nearest, gap)
      if (gap < best) {
        best = gap
        hex = chip.hex
      }
    }
    distance += nearest * chip.weight
  }
  for (const [i, color] of colors.entries()) distance += gaps[i] * color.weight
  return { distance: distance / 2, hex }
}

export function inspiration(
  s: InsightSignals,
  visible: string[],
  excluded: string[],
  mode: 'echo' | 'stretch',
  limit = 24,
): Pick[] {
  if (
    !(s.count > 0) ||
    !Number.isFinite(limit) ||
    limit < 1 ||
    s.axes.length !== 5 ||
    s.axes.some((n) => !Number.isFinite(n) || n < 0 || n > 100)
  )
    return []
  const profile = s.palette
    .filter((c) => normalizeHex(c.hex) && Number.isFinite(c.share) && c.share > 0)
    .map(({ hex, share }) => ({ hex, weight: share, lab: oklab(normalizeHex(hex)) }))
  const total = profile.reduce((sum, chip) => sum + chip.weight, 0)
  if (!total || !Number.isFinite(total)) return []
  for (const chip of profile) chip.weight /= total

  const blocked = new Set(excluded.map((id) => id.replace(/^local-sample-/, '')))
  const pool: { pick: Pick; loss: number }[] = []
  const stretch = mode === 'stretch'
  // Sorting IDs upfront fixes ties and keeps prefixes stable across page sizes.
  for (const id of [...new Set(visible)].sort()) {
    if (blocked.has(id) || !Object.hasOwn(library, id) || !Object.hasOwn(byId, id)) continue
    const { axes, colors } = work(id)
    const gaps = axes.map((n, i) => Math.abs(n - s.axes[i]))
    const delta = stretch ? Math.max(...gaps) : Math.min(...gaps)
    if (stretch && delta < 20) continue
    const axis = gaps.indexOf(delta)
    // Stretch targets one conspicuous change while preserving the other four
    // axes. A 0.10 mean OKLab gap costs seven percentile points in either mode.
    if (stretch) gaps[axis] = 2 * (delta - 42)
    const { distance, hex } = paletteDistance(profile, colors)
    pool.push({
      pick: { id, axis, from: s.axes[axis], to: axes[axis], hex },
      loss: Math.hypot(...gaps) / Math.sqrt(5) + 70 * distance,
    })
  }

  // Discourage repeating subjects and explanations within the last few picks;
  // never fill a sparse list from hidden or excluded works.
  const picks: Pick[] = []
  while (pool.length && picks.length < Math.floor(limit)) {
    const recent = picks.slice(-3)
    let best = Infinity
    let next = 0
    for (const [i, { pick, loss }] of pool.entries()) {
      if (loss >= best) continue
      let cost = loss
      for (const previous of recent) {
        if (byId[previous.id].cat === byId[pick.id].cat) cost += 3
        if (previous.axis === pick.axis) cost += 2
        if (previous.hex === pick.hex) cost += 1
      }
      if (cost < best) {
        best = cost
        next = i
      }
    }
    picks.push(pool.splice(next, 1)[0].pick)
  }
  return picks
}
