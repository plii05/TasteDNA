import type { Art } from './engine'

type Arm = 'hybrid' | 'multi'
export type BlindPick = 'left' | 'right' | 'tie' | 'skip'
export type TrialPhoto = { art: Art; arm: Arm; rank: number }
type Pair = { left: TrialPhoto; right: TrialPhoto }
type Pool = { hybrid: number; multi: number; shared: number; pairs: Pair[] }
export type Trial = Pool & { picks: BlindPick[]; revealed: boolean }

function shortlist(items: Art[], arm: Arm): TrialPhoto[] {
  const result: TrialPhoto[] = []
  const seen = new Set<string>()
  for (const [index, art] of items.slice(0, 10).entries()) {
    if (seen.has(art.id)) continue
    seen.add(art.id)
    result.push({ art, arm, rank: index + 1 })
  }
  return result
}

/** Match corresponding residual ranks. A photo common to the two shortlists
 * supplies no evidence in this head-to-head and never enters a trial. */
export function trialPool(left: Art[], right: Art[]): Pool {
  const hybrid = shortlist(left, 'hybrid')
  const multi = shortlist(right, 'multi')
  const current = new Set(hybrid.map((item) => item.art.id))
  const candidate = new Set(multi.map((item) => item.art.id))
  const a = hybrid.filter((item) => !candidate.has(item.art.id))
  const b = multi.filter((item) => !current.has(item.art.id))
  return {
    hybrid: hybrid.length,
    multi: multi.length,
    shared: hybrid.length - a.length,
    pairs: a.slice(0, b.length).map((item, index) => ({ left: item, right: b[index] })),
  }
}

// The decorative preview omits trial items and hides both rank and source.
export function trialPreview(left: Art[], right: Art[], pool: Pool) {
  const excluded = new Set(pool.pairs.flatMap((p) => [p.left.art.id, p.right.art.id]))
  const unique = new Map([...left, ...right].map((art) => [art.id, art]))
  const available = [...unique.values()]
    .filter((art) => !excluded.has(art.id))
    .sort((a, b) => a.id.localeCompare(b.id))
  const selected: Art[] = []
  for (const art of available) {
    if (art.h >= art.w && !selected.some((item) => item.cat === art.cat)) selected.push(art)
    if (selected.length === 4) break
  }
  return selected.concat(available.filter((art) => !selected.includes(art))).slice(0, 4)
}

function shuffle<T>(input: T[], random: () => number) {
  const items = input.slice()
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[items[i], items[j]] = [items[j], items[i]]
  }
  return items
}

export function beginTrial(pool: Pool, random = Math.random): Trial {
  // Two independent shuffles avoid encoding a rank or the previous arm in the side.
  const extra = random() < 0.5 ? 0 : 1
  const flip = shuffle(
    pool.pairs.map((_, i) => (i + extra) % 2 === 1),
    random,
  )
  const pairs = shuffle(pool.pairs, random).map(({ left, right }, i) =>
    flip[i] ? { left: right, right: left } : { left, right },
  )
  return { ...pool, pairs, picks: [], revealed: false }
}

// Never let a participant undo an answer after seeing the underlying arm.
export function trialStep(trial: Trial, action: BlindPick | 'undo' | 'reveal'): Trial {
  const { picks, pairs, revealed } = trial
  if (revealed || !pairs.length) return trial
  if (action === 'undo') return picks.length ? { ...trial, picks: picks.slice(0, -1) } : trial
  if (action === 'reveal') return picks.length === pairs.length ? { ...trial, revealed: true } : trial
  if (picks.length === pairs.length) return trial
  return { ...trial, picks: [...picks, action] }
}

/** Only export the current trial. Do not include the participant's profile,
 * account, thumbnails, full lists or any client identifiers. */
export function trialReport(trial: Trial) {
  if (!trial.revealed || !trial.pairs.length || trial.pairs.length !== trial.picks.length) return null
  const counts = { hybrid: 0, multi: 0, tie: 0, skip: 0 }
  const card = ({ arm, rank, art }: TrialPhoto) => ({ arm, rank, id: art.id })
  const responses = trial.pairs.map((pair, index) => {
    const pick = trial.picks[index]
    const outcome = pick === 'tie' || pick === 'skip' ? pick : pair[pick].arm
    counts[outcome]++
    return { left: card(pair.left), right: card(pair.right), pick, outcome }
  })
  return {
    format: 'TasteDNA/blind-trial',
    version: 1,
    scope: 'one local session, exclusive picks from each top 10, matched by residual rank',
    cutOff: 10,
    hybridSize: trial.hybrid,
    multiSize: trial.multi,
    shared: trial.shared,
    paired: responses.length,
    decisive: counts.hybrid + counts.multi,
    counts,
    responses,
  }
}
