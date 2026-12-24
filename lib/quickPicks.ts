import type { Art } from './engine'

export type Pick = 'save' | 'skip' | 'hide'
export type Picks = {
  deck: Art[]
  target: number[]
  answers: Pick[]
  review: boolean
}
export type PickEvent =
  | { type: 'choose'; value: Pick }
  | { type: 'edit'; index: number; value: Pick }
  | { type: 'undo' | 'review' | 'resume' }

// Keep the recommendation order for fresh photos and recycle the oldest
// choices only if the current filters leave too few unseen candidates.
export function startPicks(items: Art[], target: number[], seen: string[]): Picks {
  const previous = new Map(seen.map((id, i) => [id, i]))
  const deck = [...new Map(items.map((item) => [item.id, item])).values()]
    .sort((a, b) => (previous.get(a.id) ?? -1) - (previous.get(b.id) ?? -1))
    .slice(0, 10)
  return { deck, target: [...target], answers: [], review: false }
}

export function updatePicks(state: Picks, event: PickEvent): Picks {
  const { answers, deck, review } = state
  const n = answers.length
  switch (event.type) {
    case 'choose':
      if (review || n >= deck.length) return state
      return { ...state, answers: [...answers, event.value], review: n + 1 === deck.length }
    case 'edit':
      if (!review || !Number.isInteger(event.index) || event.index < 0 || event.index >= n) return state
      return { ...state, answers: answers.map((x, i) => (i === event.index ? event.value : x)) }
    case 'undo':
      return n ? { ...state, answers: answers.slice(0, -1), review: false } : state
    case 'review':
      return n ? { ...state, review: true } : state
    case 'resume':
      return n === deck.length ? state : { ...state, review: false }
  }
}

export function pickSummary({ answers, deck }: Picks) {
  const saved: string[] = [],
    hidden: string[] = []
  answers.forEach((answer, index) => {
    if (answer === 'save') saved.push(deck[index].id)
    if (answer === 'hide') hidden.push(deck[index].id)
  })
  return { saved, hidden, skipped: answers.length - saved.length - hidden.length }
}

export function pickHistory({ answers, deck }: Picks, seen: string[]) {
  const reviewed = deck.slice(0, answers.length).map((a) => a.id)
  return [...seen.filter((id) => !reviewed.includes(id)), ...reviewed]
}

// Calculate on the displayed 0–100 scale to keep the labels consistent
// with the values readers can check. Equal gaps have no "largest" contrast.
export function pickEvidence(item: Art, target: number[]) {
  const traits = target
    .map((x, i) => {
      const basis = Math.round(x * 100)
      const photo = Math.round(item.v[i] * 100)
      return { i, basis, photo, gap: Math.abs(basis - photo) }
    })
    .sort((l, r) => l.gap - r.gap)
  const first = traits[0],
    last = traits[traits.length - 1]
  return first.gap === last.gap ? [first] : [first, last]
}

export function pickSwipe(x: number, y: number): Pick | null {
  if (Math.abs(x) < 55 || Math.abs(x) < 1.5 * Math.abs(y)) return null
  return x < 0 ? 'hide' : 'save'
}
