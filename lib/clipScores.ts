import catalog from './art.json'
const width = 512
const maxRows = catalog.length

// No user's preferences, clicks or final rankings are cached. Each cell holds a
// single gallery-to-gallery similarity. Compute only requested pairs, in float64.
type Cache = { rows: Map<number[], number>; similarities: Float64Array; snapshots: Float64Array }
let cache: Cache | undefined

// The benchmark exercises cold and warm paths in the same JS process.
export function clearSimilarityCache() {
  cache = undefined
}

function acquire() {
  return (cache ??= {
    rows: new Map(),
    snapshots: new Float64Array(maxRows * width),
    similarities: new Float64Array((maxRows * (maxRows + 1)) / 2).fill(NaN),
  })
}

function row(table: Cache, vector: number[]) {
  // Imported gallery vectors are dense and normalized. Never coerce custom
  // dimensions or assign slots beyond the fixed budget.
  if (vector.length !== width) return -1
  const index = table.rows.get(vector)
  if (index === undefined) {
    if (table.rows.size === maxRows) return -1
    // Sparse arrays need reduce's original hole-skipping semantics.
    for (let k = 0; k < width; k++) if (!Number.isFinite(vector[k])) return -1
    const n = table.rows.size
    table.rows.set(vector, n)
    table.snapshots.set(vector, n * width)
    return n
  }
  // Public vectors are mutable. Verify once per participating vector, not once
  // per lookup. A changed value invalidates both orientations of each pair.
  const offset = index * width
  for (let i = 0; i < width; i++) {
    if (vector[i] !== table.snapshots[offset + i]) {
      for (let k = i; k < width; k++) if (!Number.isFinite(vector[k])) return -1
      table.similarities.fill(NaN)
      table.snapshots.set(vector, offset)
      break
    }
  }
  return index
}

export function nearestClipScores(candidates: number[][], examples: number[][]): number[] {
  if (!candidates.length) return []
  if (!examples.length) return candidates.map(() => -Infinity)
  const table = acquire()
  const refs = examples.map((v) => row(table, v))
  const slots = candidates.map((v) => row(table, v))
  return candidates.map((candidate, i) => {
    let best = -Infinity
    const a = slots[i]
    for (let j = 0; j < examples.length; j++) {
      const b = refs[j],
        example = examples[j]
      let score = 0
      if (a < 0 || b < 0) {
        score = example.reduce((sum, v, k) => sum + v * candidate[k], 0)
      } else {
        const key = a < b ? (b * (b + 1)) / 2 + a : (a * (a + 1)) / 2 + b
        const cached = table.similarities[key]
        if (Number.isNaN(cached)) {
          for (let k = 0; k < width; k++) score += example[k] * candidate[k]
          table.similarities[key] = score
        } else score = cached
      }
      best = Math.max(best, score)
    }
    return best
  })
}
