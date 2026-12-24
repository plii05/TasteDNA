import { profile, type Vote } from './engine'
import { all, chosen } from './gallery'

export type Prior = { likes: string[]; hidden: string[] }
export type ReviewFilter = 'all' | 'edited' | Vote['choice']

/** Only the answers are editable. Original pairs and their order are fixed, even after
 * an early change that would have prompted a different pair in an adaptive run. */
export function changeAnswer(votes: Vote[], index: number, choice: Vote['choice']) {
  if (!votes[index] || votes[index].choice === choice) return votes
  return votes.map((v, i) => (i === index ? { ...v, choice } : v))
}

/** Filter on the original answer so a skipped round stays on screen as it is resolved. */
export function reviewRounds(votes: Vote[], draft: Vote[], filter: ReviewFilter) {
  return votes.flatMap((vote, i) =>
    filter === 'all' ||
    filter === vote.choice ||
    (filter === 'edited' && draft[i].choice !== vote.choice)
      ? [i]
      : [],
  )
}

/** A completed test needs its own visible pick. Board saves alone cannot qualify it. */
export function previewAnswers(votes: Vote[], draft: Vote[], prior?: Prior) {
  const { likes, hidden } = prior ?? { likes: [], hidden: [] }
  const valid = !prior || chosen(draft).some((id) => !hidden.includes(id))
  const edits = reviewRounds(votes, draft, 'edited').length
  const before = profile(all, votes, likes, hidden)
  const after = edits ? profile(all, draft, likes, hidden) : before
  return {
    valid,
    edits,
    scores: before.map((value, i) => ({
      start: Math.round(value * 100),
      end: Math.round(after[i] * 100),
    })),
  }
}
