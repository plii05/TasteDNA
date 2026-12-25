import type { Art, Cat } from './engine'
import { tasteBoards, type AppState } from './archive'
import { all, byId, chosen } from './gallery'
import { eligible } from './recipes'

export type Use = 'any' | 'poster' | 'social' | 'magazine'
export type Scope = { cat: Cat | ''; use: Use }
export type Edit = { axes: (number | null)[]; recent: boolean }
export type Stack = { steps: Edit[]; cursor: number }
export type Lab = { scope: Scope; records: Record<string, Stack> }
export const initialLab = (): Lab => ({ scope: { cat: '', use: 'any' }, records: {} })
export const baseline = (): Edit => ({ axes: Array(8).fill(null), recent: false })
export const scopeKey = (s: Scope) => (s.cat || 'all') + '/' + s.use
export const historyFor = (lab: Lab): Stack =>
  lab.records[scopeKey(lab.scope)] ?? { steps: [baseline()], cursor: 0 }
export function commit(lab: Lab, edit: Edit): Lab {
  const stack = historyFor(lab)
  if (
    edit.axes.length !== 8 ||
    !edit.axes.every((n) => n === null || (Number.isInteger(n) && n >= 0 && n <= 100)) ||
    JSON.stringify(edit) === JSON.stringify(stack.steps[stack.cursor])
  )
    return lab
  const steps = [
    baseline(),
    ...stack.steps.slice(1, stack.cursor + 1).slice(-9),
    { recent: edit.recent, axes: [...edit.axes] },
  ]
  return {
    ...lab,
    records: { ...lab.records, [scopeKey(lab.scope)]: { steps, cursor: steps.length - 1 } },
  }
}
export function restoreLab(lab: Lab, cursor: number): Lab {
  const stack = historyFor(lab)
  if (!Number.isInteger(cursor) || !stack.steps[cursor]) return lab
  return { ...lab, records: { ...lab.records, [scopeKey(lab.scope)]: { ...stack, cursor } } }
}

// These scenes refer to native artwork proportions, not inferred user intentions.
export function inScope(a: Art, s: Scope) {
  if (s.cat && s.cat !== a.cat) return false
  const ratio = a.w / a.h
  return (
    s.use === 'any' ||
    (s.use === 'poster'
      ? ratio < 0.8
      : s.use === 'magazine'
        ? ratio > 1.25
        : ratio >= 0.8 && ratio <= 1.25)
  )
}
export function portraitLab(
  state: Pick<AppState, 'boards' | 'done' | 'hidden' | 'muted'>,
  opened: string[],
  scope: Scope,
  edit: Edit,
) {
  const pool = eligible(all, state.hidden, state.muted ?? []).filter((a) => inScope(a, scope))
  const allowed = new Set(pool.map((a) => a.id))
  const saved = new Set(
    tasteBoards(state.boards)
      .flatMap((b) => b.ids)
      .filter((id) => allowed.has(id)),
  )
  const voted = new Set(chosen(state.done?.votes ?? []).filter((id) => allowed.has(id)))
  const explicit = [...new Set([...saved, ...voted])].map((id) => byId[id])
  const known = new Set(explicit.map((a) => a.id))
  const recent = [...new Set(opened.slice().reverse())]
    .filter((id) => allowed.has(id) && !known.has(id))
    .slice(0, 12)
    .map((id) => byId[id])
  const weights = recent.map((_, i) => 2 ** (-i / 4))
  const sum = weights.reduce((s, w) => s + w, 0)
  const recentShare = edit.recent ? Math.min(0.2, sum / (sum + explicit.length + 6)) : 0
  const rows = Array.from({ length: 8 }, (_, i) => {
    const mean = explicit.length ? explicit.reduce((s, a) => s + a.v[i], 0) / explicit.length : null
    const vista = sum ? recent.reduce((s, a, j) => s + a.v[i] * weights[j], 0) / sum : null
    const spread =
      mean === null
        ? null
        : Math.sqrt(explicit.reduce((s, a) => s + (a.v[i] - mean) ** 2, 0) / explicit.length)
    const support = explicit.length / (explicit.length + 4)
    const reliability = support * (1 - Math.min(1, 2 * (spread ?? 0)))
    const prior = 0.5 + ((mean ?? 0.5) - 0.5) * support
    const inferred = prior * (1 - recentShare) + (vista ?? 0.5) * recentShare
    const correction = edit.axes[i]
    const value = correction === null ? inferred : correction / 100
    return { mean, vista, spread, reliability, inferred, correction, value }
  })
  const values = rows.map((r) => r.value)
  const ready = explicit.length > 0 || recentShare > 0 || edit.axes.some((x) => x !== null)
  const distance = (a: Art) => values.reduce((s, x, i) => s + (x - a.v[i]) ** 2, 0)
  const preview = ready
    ? pool
        .filter((a) => !known.has(a.id))
        .sort((a, b) => distance(a) - distance(b))
        .slice(0, 5)
    : []
  return {
    explicit,
    recent,
    saved: saved.size,
    voted: voted.size,
    rows,
    values,
    ready,
    preview,
    recentShare,
  }
}
