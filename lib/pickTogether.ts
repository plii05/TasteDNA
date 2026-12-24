import type { Art } from './engine'
import { all, byId } from './gallery'
import { edits } from './edits'
import { eligible } from './recipes'

export type PickRound = { ids: string[]; host: number[]; guest?: number[] }

// Each letter identifies one of the 15 unordered pairs in six slots.
// IDs are stable across releases, unlike the position of an item in the catalog.
// Invitations are portable snapshots, readable by anyone who has the code.
const pairs = Array.from({ length: 6 }, (_, i) =>
  Array.from({ length: 5 - i }, (_, j) => [i, i + 1 + j]),
).flat()
const alphabet = 'ABCDEFGHIJKLMNO'
const validId = (id: string) => typeof id === 'string' && Object.hasOwn(byId, id)

function pairCode(indices: number[]) {
  if (indices.length !== 2) return ''
  const index = pairs.findIndex(([x, y]) => indices.includes(x) && indices.includes(y))
  return alphabet[index] ?? ''
}

export function pickCode({ ids, host, guest }: PickRound) {
  if (ids.length !== 6 || new Set(ids).size !== 6 || ![...ids].every(validId)) return ''
  const from = pairCode(host)
  const to = guest === undefined ? '' : pairCode(guest)
  if (!from || (guest !== undefined && !to)) return ''
  return 'P1-' + ids.join('-') + '-' + from + to
}

export function readPicks(input: string): PickRound | null {
  if (typeof input !== 'string' || input.length > 2048) return null
  let text = input.trim()
  if (/^https?:\/\//i.test(text)) {
    try {
      text = new URL(text).hash
    } catch {
      return null
    }
  }
  const parts = text.replace(/^#together\//i, '').split('-')
  if (parts.length !== 8 || parts[0].toUpperCase() !== 'P1') return null
  const ids = parts.slice(1, 7).map((id) => id.toLowerCase())
  const key = parts[7].toUpperCase()
  if (!/^[A-O]{1,2}$/.test(key) || ![...ids].every(validId) || new Set(ids).size !== 6) return null
  const [host, guest] = [...key].map((letter) => pairs[alphabet.indexOf(letter)].slice())
  return guest ? { ids, host, guest } : { ids, host }
}

export function pickLink(code: string, page: string) {
  const round = readPicks(code)
  if (!round || pickCode(round) !== code) return ''
  try {
    const url = new URL(page)
    if (!['http:', 'https:'].includes(url.protocol)) return ''
    return url.origin + url.pathname + '#together/' + code
  } catch {
    return ''
  }
}

// Filter a guest invitation atomically. A replacement would invalidate both votes.
export function visibleRound(ids: string[], hidden: string[], muted: string[]) {
  if (ids.length !== 6 || new Set(ids).size !== 6 || ![...ids].every(validId)) return []
  const works = eligible(
    ids.map((id) => byId[id]),
    hidden,
    muted,
  )
  return works.length === 6 ? works : []
}

// Only the host's draft can be filled. A complete supplied selection keeps its order.
export function pickDraft(seed: string[], hidden: string[], muted: string[], after: string[] = []) {
  const pool = eligible(all, hidden, muted).map((a) => a.id)
  const allowed = new Set(pool)
  const prior = new Set(after)
  const favorites = seed.filter((id) => allowed.has(id))
  const choices = edits.flatMap((e) => e.ids).filter((id) => allowed.has(id))
  const i = choices.indexOf(after.at(-1) ?? '') + 1
  const j = pool.indexOf(after.at(-1) ?? '') + 1
  const others = [
    ...choices.slice(i),
    ...choices.slice(0, i),
    ...pool.slice(j),
    ...pool.slice(0, j),
  ]
  return [...new Set([...favorites, ...others.filter((id) => !prior.has(id)), ...others])].slice(
    0,
    6,
  )
}

export function togglePick(picks: number[], index: number) {
  if (!Number.isInteger(index) || index < 0 || index > 5) return picks
  if (picks.includes(index)) return picks.filter((i) => i !== index)
  return picks.length === 2 ? picks : [...picks, index]
}

export function examplePicks(works: Art[]) {
  return works
    .map((a, i) => ({ i, brightness: a.v[2] }))
    .sort((a, b) => b.brightness - a.brightness)
    .slice(0, 2)
    .map((a) => a.i)
}

export function roundResult(round: PickRound) {
  const { ids, host, guest } = round
  if (!guest || !pickCode(round)) return null
  const shared = ids.filter((_, i) => host.includes(i) && guest.includes(i))
  const distinct = ids.filter((_, i) => host.includes(i) !== guest.includes(i))
  const mean = (pair: number[]) =>
    byId[ids[pair[0]]].v.map((n, i) => (n + byId[ids[pair[1]]].v[i]) / 2)
  const left = mean(host),
    right = mean(guest)
  const gap = left.map((v, i) => Math.abs(v - right[i]))
  const axis = gap.indexOf(Math.max(...gap))
  return {
    shared,
    joint: [...shared, ...distinct],
    axis,
    gap: gap[axis],
    hostValue: left[axis],
    guestValue: right[axis],
  }
}
