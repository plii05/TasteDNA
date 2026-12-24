import type { DayEntry } from './calendar'
import type { Showcase } from './folio'
import type { Board } from '../app/Boards'
import type { Session } from '../app/ui'
import type { Cat, Vote } from './engine'
import { profile } from './engine'
import { all, byId, categories, chosen } from './gallery'

export type Entry = {
  at: number | null
  kind: 'test' | 'manual' | 'previous'
  target: number[]
  ids: string[]
  cats: Cat[]
  effective: number
}

export type AppState = {
  muted?: string[]
  shortlist?: string[]
  showcase?: Showcase
  calendar?: DayEntry[]
  zh: boolean
  night: boolean
  draft: Session | null
  done: Session | null
  boards: Board[]
  hidden: string[]
  history: Entry[]
}

export const historyLimit = 30
export const boardLimit = 4096
type Inputs = Pick<AppState, 'done' | 'hidden' | 'boards'>

/** Existing boards and Saved keep their original meaning across upgrades. */
export function tasteBoards(boards: Board[]) {
  return boards.filter((b) => b.id === 'main' || !b.projectOnly)
}

/** An explicit save can undo a hide. Changing a board's purpose, reordering
 * existing photos or adding material to a project must not undo hidden items. */
export function hiddenAfterBoardChange(previous: Board[], next: Board[], hidden: string[]) {
  if (!hidden.length) return hidden
  const old = new Map(previous.map((b) => [b.id, b.ids]))
  const added = new Set<string>()
  for (const b of tasteBoards(next)) {
    const before = old.get(b.id)
    if (before === b.ids) continue
    const prior = new Set(before)
    for (const id of b.ids) if (!prior.has(id)) added.add(id)
  }
  const remaining = hidden.filter((id) => !added.has(id))
  return remaining.length === hidden.length ? hidden : remaining
}

// Freeze the actual inputs of a profile, including board saves and negative
// feedback. Future changes to a board must never alter an earlier result.
export function portrait({ done, hidden, boards }: Inputs) {
  const likes = [...new Set(tasteBoards(boards).flatMap((b) => b.ids))]
  const votes = done?.votes ?? []
  const ids = [...new Set([...chosen(votes), ...likes])].filter(
    (id) => Object.hasOwn(byId, id) && !hidden.includes(id),
  )
  return {
    ids,
    target: profile(all, votes, likes, hidden),
    cats: categories.filter((c) => !done?.cats.length || done.cats.includes(c)),
    effective: votes.filter((v) => v.choice !== 'skip').length,
  }
}

export function snapshot(inputs: Inputs, kind: Entry['kind'], at: number): Entry | null {
  // Older builds also saved tests where every pair was skipped or dismissed.
  // Keep those votes without turning unrelated board saves into a completed test.
  if (!inputs.done || !chosen(inputs.done.votes).length) return null
  const result = portrait(inputs)
  if (!result.ids.length || !result.effective) return null
  return { ...result, kind, at: kind === 'previous' ? null : at }
}

export function changed(a: Entry | undefined, b: Entry) {
  return (
    !a ||
    b.ids.length !== a.ids.length ||
    b.ids.some((id) => !a.ids.includes(id)) ||
    b.target.some((x, i) => Math.abs(x - a.target[i]) > 1e-6)
  )
}
export function append(history: Entry[], entry: Entry | null) {
  if (!entry || (entry.kind === 'manual' && !changed(history.at(-1), entry))) return history
  return [...history, entry].slice(-historyLimit)
}

export function migrate(old: Omit<AppState, 'history'> & { history?: Entry[] }): AppState {
  // A missing history means the v0.1 format. An empty history is intentional.
  return {
    ...old,
    history: old.history === undefined ? append([], snapshot(old, 'previous', 0)) : old.history,
  }
}

export function finish(state: AppState, session: Session, at: number): AppState {
  if (session.votes.length !== 20) return state
  const candidate = { ...state, done: session, draft: null }
  // An empty retake must not overwrite a useful profile or generate a trend.
  const visiblePick = chosen(session.votes).some((id) => !state.hidden.includes(id))
  const result = visiblePick ? snapshot(candidate, 'test', at) : null
  if (!result) return { ...state, draft: null }
  return { ...candidate, history: append(state.history, result) }
}

export function differences(a: Entry, b: Entry) {
  return b.target
    .map((v, index) => {
      const start = Math.round(a.target[index] * 100),
        end = Math.round(v * 100)
      return { index, start, end, delta: end - start }
    })
    .sort((l, r) => Math.abs(r.delta) - Math.abs(l.delta))
}

/** Revisiting answers must not discard an unrelated test in progress. */
export function revise(state: AppState, votes: Vote[], at: number): AppState {
  const old = state.done
  if (
    !old ||
    votes.length !== 20 ||
    !votes.some((v, i) => v.choice !== old.votes[i]?.choice) ||
    votes.some((v, i) => v.a !== old.votes[i]?.a || v.b !== old.votes[i]?.b)
  )
    return state
  const done = { ...old, votes }
  const result = finish(state, done, at)
  return result.done === done ? { ...result, draft: state.draft } : state
}

/** Commit a whole review in a single state update. Existing boards stay intact. */
export function applyPicks(state: AppState, saved: string[], hidden: string[]): AppState {
  const valid = (id: string) => Object.hasOwn(byId, id)
  const add = [...new Set(saved.filter(valid))]
  const dismiss = [...new Set(hidden.filter((id) => valid(id) && !add.includes(id)))]
  if (!add.length && !dismiss.length) return state
  return {
    ...state,
    hidden: [...new Set([...state.hidden.filter((id) => !add.includes(id)), ...dismiss])],
    boards: !add.length
      ? state.boards
      : state.boards.map((b) =>
          b.id !== 'main' ? b : { ...b, ids: [...new Set([...add, ...b.ids])] },
        ),
  }
}
