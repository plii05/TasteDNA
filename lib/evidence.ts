import { profile, type Art, type Vote } from './engine'
import { all } from './gallery'

export type Comparison = {
  round: number
  choice: Vote['choice']
  a: Art
  b: Art
  key: string
}

// Display rules for an informal sensitivity check, not statistical significance.
export const gapPoints = 10
export const minPairs = 8
export const minContrasts = 4
export const points = (score: number) => Math.round(100 * score)

export function auditSession(votes: Vote[], items: Art[] = all) {
  const lookup = new Map(items.map((x) => [x.id, x]))
  const rows: Comparison[] = []
  votes.forEach((vote, index) => {
    const a = lookup.get(vote.a)
    const b = lookup.get(vote.b)
    if (!a || !b || a === b) return
    const key = JSON.stringify([a.id, b.id].sort())
    rows.push({ a, b, choice: vote.choice, key, round: index + 1 })
  })
  const answered = rows.filter((row) => row.choice !== 'skip')
  const groups = new Set(answered.map((row) => row.key))
  // Isolate the test. Board saves and later dismissals would otherwise mask the
  // effect of an individual comparison. Remove repeats in either order as one.
  const refit = (omit?: string) =>
    profile(
      items,
      answered
        .filter((row) => row.key !== omit)
        .map(({ a, b, choice }) => ({ a: a.id, b: b.id, choice })),
      [],
      [],
    )
  return {
    rows,
    pairs: groups.size,
    test: answered.length ? refit() : null,
    estimates: groups.size >= minPairs ? Array.from(groups, refit) : [],
  }
}

export function axisEvidence(audit: ReturnType<typeof auditSession>, axis: number) {
  const examples: (Comparison | null)[] = [null, null]
  const counts = [0, 0]
  const strength = [0, 0]
  const contrasts = new Set<string>()
  for (const row of audit.rows) {
    // Only a decisive pick can be read as a preference for one side over the other.
    if (row.choice !== 'a' && row.choice !== 'b') continue
    const a = points(row.a.v[axis]),
      b = points(row.b.v[axis])
    const diff = row.choice === 'a' ? a - b : b - a
    const gap = Math.abs(diff)
    if (gap < gapPoints) continue
    const direction = Number(diff > 0)
    contrasts.add(row.key)
    counts[direction]++
    if (gap > strength[direction]) {
      strength[direction] = gap
      examples[direction] = row
    }
  }
  const estimates = audit.estimates.map((vector) => points(vector[axis]))
  const range =
    contrasts.size >= minContrasts && estimates.length
      ? { min: Math.min(...estimates), max: Math.max(...estimates) }
      : null
  return { counts, examples, range, contrasts: contrasts.size }
}
