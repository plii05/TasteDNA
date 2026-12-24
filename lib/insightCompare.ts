import { visualAxes } from './insightSignals'
import type { Visual } from './reference'
import reference from './reference-index.json'

const visuals: Record<string, Visual> = reference
export type CompareSource = 'selected' | 'saved' | 'catalog'

// Keep the reference set explicit. The caller supplies visible positive votes,
// visible saves or the visible gallery, never the model's eight preference scores.
function usable(ids: string[]) {
  return [...new Set(ids)].filter((id) => Object.hasOwn(visuals, id))
}

export function comparison(axes: number[], ids: string[]) {
  const works = usable(ids)
  const target = works.length ? visualAxes(works.map((id) => visuals[id])) : []
  const diff = target.map((score, i) => Math.abs(axes[i] - score))
  const valid =
    target.length === 5 &&
    axes.length === 5 &&
    axes.every((n) => Number.isFinite(n) && n >= 0 && n <= 100)
  return {
    count: works.length,
    axes: target,
    closest: valid ? diff.indexOf(Math.min(...diff)) : -1,
    gap: valid ? diff.indexOf(Math.max(...diff)) : -1,
  }
}

// Show real low/middle/high works, including when several works share a rounded
// rank. Only catalogue IDs and their public pixel measurements enter the cache.
const ranks = new Map<string, number[]>()
export function axisEvidence(ids: string[], axis: number) {
  if (!Number.isInteger(axis) || axis < 0 || axis > 4) return []
  const rows = usable(ids)
    .map((id) => {
      let row = ranks.get(id)
      if (!row) {
        row = visualAxes([visuals[id]])
        ranks.set(id, row)
      }
      return { id, value: row[axis] }
    })
    .sort((a, b) => a.value - b.value || a.id.localeCompare(b.id))
  if (rows.length <= 3) return rows
  return [rows[0], rows[Math.floor((rows.length - 1) / 2)], rows[rows.length - 1]]
}
