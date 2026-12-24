import type { Art, Cat } from './engine'
import { all, byId, label, tags, vectors } from './gallery'
import { nearestClipScores } from './clipScores'
import { rng } from './evalRanking'
import { eligible } from './recipes'

export type StreamInput = {
  positive: Art[]
  target: number[]
  hidden: string[]
  muted: string[]
  opened: string[]
  now: number
}

export type Scope = { cats: Cat[]; familiar: 2 | 3 | 4; anchor?: string }
export const initialScope: Scope = { cats: [], familiar: 3 }

export type StreamPick = { art: Art; detour: boolean }
type Basis = {
  kind: 'guest' | 'profile' | 'anchor'
  source?: Art
  editorial: boolean
  vector: number[]
  styles: string[]
}
type Spread = { basis: Basis; scope: Scope; picks: StreamPick[] }
export type StreamState = {
  spread: Spread
  seen: string[]
  skipped: string[]
  previous?: Spread
  replaced?: string
  readmit: string[]
}

// A week of editorial diptychs. The landscape is also the guest's visual reference.
// A blocked work can never be a reference, even if all the opening pairs are blocked.
const openings = [
  ['n61032', 'r172894'],
  ['r111654', 'g9361418'],
  ['l10028', 'g141146'],
  ['r141639', 'g9367027'],
  ['n61023', 'r155860'],
  ['n61021', 'g9219473'],
  ['l13217', 'r103244'],
]

export function streamDay(now: number) {
  const date = new Date(now)
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000)
}

function reference(input: StreamInput, scope: Scope, pool: Art[]) {
  const { positive, hidden, muted } = input
  const day = streamDay(input.now)
  const anchor = scope.anchor && Object.hasOwn(byId, scope.anchor) && byId[scope.anchor]
  const focus = anchor && eligible([anchor], hidden, muted)[0]
  const liked = eligible(positive, hidden, muted)
  // Rotate to another eligible pair for each set. A single-interest scope can
  // instead use one of its remaining works as a new starting point.
  const available = new Set(pool.map((a) => a.id))
  const offset = ((day % openings.length) + openings.length) % openings.length
  const pair = [...openings.slice(offset), ...openings.slice(0, offset)].find((ids) =>
    ids.every((id) => available.has(id)),
  )
  const guest = pair ? pair.map((id) => byId[id]) : [pool[Math.floor(rng(day)() * pool.length)]]
  const source = focus || (!liked.length ? guest[0] : undefined)
  const examples = source ? [source] : liked
  const basis: Basis = {
    kind: focus ? 'anchor' : liked.length ? 'profile' : 'guest',
    source,
    editorial: !focus && !liked.length && !!pair,
    vector: source?.v ?? (liked.length ? input.target : Array(8).fill(0.5)),
    styles: [...new Set(examples.flatMap(tags))],
  }
  return { basis, examples, companion: basis.kind === 'guest' ? guest[1] : undefined }
}

export function streamPool(input: StreamInput, scope: Scope, state?: StreamState, review = false) {
  const readmit = new Set(state?.readmit)
  const blocked = [
    ...input.hidden,
    ...input.positive.map((a) => a.id),
    ...(review ? [] : input.opened.filter((id) => !readmit.has(id))),
    ...(review ? [] : (state?.seen ?? [])),
    ...(state?.skipped ?? []),
  ]
  if (scope.anchor) blocked.push(scope.anchor)
  const pool = eligible(all, blocked, input.muted)
  return scope.cats.length ? pool.filter((a) => scope.cats.includes(a.cat)) : pool
}

function contrastAxis(art: Art, basis: Basis) {
  const delta = art.v.map((v, k) => Math.abs(v - basis.vector[k]))
  return delta.indexOf(Math.max(...delta))
}

function rank(pool: Art[], basis: Basis, examples: Art[], day: number) {
  const visual = examples.length
    ? nearestClipScores(
        pool.map((a) => vectors[a.id]),
        examples.map((a) => vectors[a.id]),
      )
    : pool.map(() => 0)
  const known = new Set(basis.styles)
  const random = rng(day)
  return pool.map((art, i) => {
    const delta = art.v.map((v, k) => Math.abs(v - basis.vector[k]))
    const distance = Math.hypot(...delta) / Math.sqrt(delta.length)
    const overlap = tags(art).filter((t) => known.has(t)).length / tags(art).length
    // A detour keeps a visual or stylistic link while changing a strong visual axis.
    const affinity = (basis.kind === 'anchor' ? 0.85 : 0.57) * visual[i] + 0.12 * overlap
    const familiar = affinity - 0.79 * distance
    const detour =
      0.52 * affinity + 0.37 * Math.max(...delta) + 0.13 * (1 - overlap) - 0.23 * distance
    return {
      art,
      familiar,
      detour,
      axis: delta.indexOf(Math.max(...delta)),
      variation: 0.042 * random(),
    }
  })
}

function take(
  rows: ReturnType<typeof rank>,
  picks: StreamPick[],
  basis: Basis,
  index: number,
  detour: boolean,
  editorial?: Art,
) {
  if (!rows.length) return
  const used = new Set(picks.filter((p) => p.detour).map((p) => contrastAxis(p.art, basis)))
  let best = -Infinity,
    winner = 0
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const art = row.art
    const shape = index === 0 ? 1.6 : index === 1 ? 0.84 : 1
    const crop = Math.abs(Math.log(art.w / art.h / shape))
    const affinity = detour ? row.detour : row.familiar
    const repeat = picks.filter((p) => p.art.cat === art.cat).length
    const score =
      affinity +
      row.variation -
      (index < 2 ? 0.28 : 0.035) * crop -
      repeat * 0.083 -
      (detour && used.has(row.axis) ? 0.14 : 0) +
      (editorial === art ? 2 : 0)
    if (score > best) {
      best = score
      winner = i
    }
  }
  return { art: rows.splice(winner, 1)[0].art, detour }
}

export function streamBatch(
  input: StreamInput,
  scope: Scope = initialScope,
  prior?: StreamState,
): StreamState {
  const pool = streamPool(input, scope, prior)
  const { basis, examples, companion } = reference(input, scope, pool)
  const rows = rank(pool, basis, examples, streamDay(input.now))
  const picks: StreamPick[] = []
  const pattern = [false, true, false, true, scope.familiar === 2, scope.familiar !== 4]
  for (const [index, detour] of pattern.entries()) {
    const editorial =
      basis.kind === 'guest' && index < 2 ? (index === 0 ? basis.source : companion) : undefined
    const pick = take(rows, picks, basis, index, detour, editorial)
    if (pick) picks.push(pick)
  }
  return {
    spread: { scope, basis, picks },
    seen: [...(prior?.seen ?? []), ...picks.map((p) => p.art.id)],
    skipped: prior?.skipped ?? [],
    previous: prior?.spread,
    readmit: prior?.readmit ?? [],
  }
}

// Keep the other five slots, including their original explanation, stable on a skip.
export function streamSkip(input: StreamInput, state: StreamState, id: string): StreamState {
  const { spread } = state
  const { basis, scope, picks } = spread
  const index = picks.findIndex((p) => p.art.id === id)
  if (index < 0) return state
  const kept = picks.filter((p) => p.art.id !== id)
  const examples = basis.source
    ? [basis.source]
    : eligible(input.positive, input.hidden, input.muted)
  const rows = rank(streamPool(input, scope, state), basis, examples, streamDay(input.now))
  const replacement = take(rows, kept, basis, index, picks[index].detour)
  if (replacement) kept.splice(index, 0, replacement)
  return {
    ...state,
    spread: { ...spread, picks: kept },
    previous: spread,
    replaced: id,
    skipped: [...state.skipped, id],
    seen: replacement ? [...state.seen, replacement.art.id] : state.seen,
  }
}

export function undoStream(state: StreamState): StreamState {
  if (!state.previous) return state
  return {
    ...state,
    spread: state.previous,
    previous: undefined,
    replaced: undefined,
    skipped: state.skipped.filter((id) => id !== state.replaced),
  }
}

export function reviewStream(input: StreamInput, state: StreamState) {
  // Only restart the chosen interests. Other scopes keep their visit history.
  const reset = new Set(streamPool(input, state.spread.scope, state, true).map((a) => a.id))
  const fresh = streamBatch(input, state.spread.scope, {
    ...state,
    readmit: [...new Set([...state.readmit, ...input.opened.filter((id) => reset.has(id))])],
    seen: state.seen.filter((id) => !reset.has(id)),
  })
  return { ...fresh, previous: undefined }
}

const axes = [
  ['色彩浓度', 'Saturation', '色彩更柔和', 'More muted', '色彩更浓郁', 'More saturated'],
  ['冷暖', 'Warmth', '色调更冷', 'Cooler tones', '色调更暖', 'Warmer tones'],
  ['明暗', 'Brightness', '画面更暗', 'Darker tones', '画面更亮', 'More light'],
  ['画面密度', 'Visual density', '留白更多', 'More open space', '细节更繁复', 'More detail'],
  ['对称感', 'Symmetry', '构图更自由', 'Less symmetry', '构图更对称', 'More symmetry'],
  ['年代感', 'Period style', '风格更复古', 'More vintage', '风格更现代', 'More modern'],
  ['材质感', 'Texture', '质感更自然', 'More organic', '质感更工业', 'More industrial'],
  ['动感', 'Energy', '氛围更宁静', 'A quieter mood', '画面更有活力', 'More energy'],
]

export function streamReason({ art, detour }: StreamPick, basis: Basis, zh: boolean) {
  const shared = tags(art).find((t) => basis.styles.includes(t))
  if (art === basis.source)
    return tags(art)
      .slice(0, 2)
      .map((t) => label(t, zh))
      .join(' · ')
  if (!detour && shared)
    return zh ? '共同标签 · ' + label(shared, true) : 'Shared style · ' + label(shared, false)
  const gaps = art.v.map((v, i) => Math.abs(v - basis.vector[i]))
  const axis = gaps.indexOf(detour ? Math.max(...gaps) : Math.min(...gaps))
  const row = axes[axis]
  if (gaps[axis] < 0.1) return zh ? row[0] + '相近' : 'Similar ' + row[1].toLowerCase()
  const direction = art.v[axis] > basis.vector[axis] ? 4 : 2
  return row[direction + (zh ? 0 : 1)]
}
