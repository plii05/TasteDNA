import type { Art } from './engine'
import { byId, personalized, vectors } from './gallery'
import { nearestClipScores } from './clipScores'
import { visualRank, type Mode, type Visual } from './reference'
import index from './reference-index.json'
import { eligible } from './recipes'
import type { visualIntent } from './visualIntent'

export type VisualSource = { preview: string; data: Visual; example?: Art }
export type VisualMix = 25 | 50 | 75
export type SearchIntent = ReturnType<typeof visualIntent>
type Inputs = {
  intent: SearchIntent
  axes?: number[]
  source?: VisualSource
  mode: Mode
  mix: VisualMix
  positive: Art[]
  target: number[]
  personal: boolean
  hidden: string[]
  muted: string[]
}
export type SearchRanks = {
  text?: number
  image?: number
  taste?: number
  adjustment?: number
  place: number
  beforeTaste: number
}
export type SearchWeights = { text: number; image: number; taste: number; adjustment?: number }

export function visibleSource(ref: VisualSource | undefined, hidden: string[], muted: string[]) {
  if (!ref?.example) return ref
  const id = ref.example.id
  return Object.hasOwn(byId, id) && eligible([byId[id]], hidden, muted).length ? ref : undefined
}
const ranks = (ids: string[]) => new Map(ids.map((id, i) => [id, i + 1]))

// A local photo supplies only its measured layout and palette. Gallery works
// already have a CLIP embedding, which also informs the balanced mode.
function imageRanks(source: VisualSource, mode: Mode, works: Art[]) {
  const accepted = new Set(works.map((a) => a.id))
  const pixel = visualRank(source.data, index, mode).filter((id) => accepted.has(id))
  if (!source.example || mode !== 'balanced') return ranks(pixel)
  const semantic = nearestClipScores(
    pixel.map((id) => vectors[id]),
    [vectors[source.example.id]],
  )
  const positions = ranks(
    pixel
      .map((id, i) => ({ id, s: semantic[i] }))
      .sort((a, b) => b.s - a.s)
      .map((a) => a.id),
  )
  return ranks(
    pixel
      .map((id, i) => ({ id, score: 3 / (12 + i + 1) + 1 / (12 + positions.get(id)!) }))
      .sort((a, b) => b.score - a.score)
      .map((row) => row.id),
  )
}

// Weighted reciprocal rank fusion. Hard filters run first and the gallery
// reference is excluded from every ordering, so channels share a denominator.
// Absolute ranks are kept for inspection, without interpreting them as confidence.
export function fuseVisual(input: Inputs) {
  const { intent, positive, target, personal, mode, mix, hidden, muted } = input
  const source = visibleSource(input.source, hidden, muted)
  const hasText = intent.chips.length > 0
  // Relative directions are soft preference signals. A change of mood must
  // never widen the pool or reintroduce an excluded work.
  const axes = Array.from({ length: 8 }, (_, i) => {
    const v = input.axes?.[i] ?? 0
    return Number.isFinite(v) ? Math.max(-3, Math.min(3, v)) : 0
  })
  const level = Math.max(...axes.map(Math.abs))
  const items =
    hasText || source || level
      ? eligible(intent.items, hidden, muted).filter((a) => a.id !== source?.example?.id)
      : []
  const allowed = personal ? eligible(positive, hidden, muted) : []
  const useTaste =
    allowed.length > 0 &&
    target.length === 8 &&
    target.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
  const reference = source && items.length ? imageRanks(source, mode, items) : null
  const taste = useTaste
    ? ranks(personalized(items, target, allowed, [], 0).map((a) => a.id))
    : null
  const imagePart = source ? (hasText ? mix / 100 : 1) : 0
  const tastePart = taste ? 0.18 : 0
  const adjustPart = level ? (!hasText && !source ? 1 : 0.52 + 0.15 * (level - 1)) : 0
  const rest = (1 - adjustPart) * (1 - tastePart)
  const weights: SearchWeights = {
    image: imagePart * rest,
    text: hasText ? (1 - imagePart) * rest : 0,
    ...(level ? { adjustment: adjustPart * (1 - tastePart) } : {}),
    taste: tastePart,
  }
  // Compare only within the current candidates. Ties share their mean rank
  // so an uninformative feature cannot reinforce the catalogue order.
  const adjustments = new Map<string, number>()
  if (level) {
    const ordered = items
      .map((a) => ({
        id: a.id,
        score: axes.reduce((s, n, i) => s + n * a.v[i], 0),
      }))
      .sort((a, b) => b.score - a.score)
    for (let first = 0; first < ordered.length;) {
      let end = first + 1
      while (end < ordered.length && Math.abs(ordered[end].score - ordered[first].score) < 1e-9)
        end++
      const position = (first + 1 + end) / 2
      for (let i = first; i < end; i++) adjustments.set(ordered[i].id, position)
      first = end
    }
  }
  const k = Math.max(4, Math.min(16, items.length / 4))
  const evidence = new Map<string, SearchRanks>()
  const score = (rank: number | undefined, weight: number) =>
    rank === undefined ? 0 : weight / (k + rank)
  const textRank = new Map<string, number>()
  const detail = intent.breakdown
  if (detail && Object.values(detail.weights).some(Boolean)) {
    for (let i = 0; i < items.length;) {
      let end = i + 1
      while (
        end < items.length &&
        detail.rows.get(items[end].id)?.score === detail.rows.get(items[i].id)?.score
      )
        end++
      for (let j = i; j < end; j++) textRank.set(items[j].id, (i + 1 + end) / 2)
      i = end
    }
  }
  const rows = items.map((a, i) => {
    const row: SearchRanks = {
      text: hasText ? (textRank.get(a.id) ?? i + 1) : undefined,
      image: reference?.get(a.id),
      taste: taste?.get(a.id),
      place: 0,
      beforeTaste: 0,
    }
    if (level) row.adjustment = adjustments.get(a.id)
    evidence.set(a.id, row)
    const base =
      score(row.image, weights.image) +
      score(row.text, weights.text) +
      score(row.adjustment, weights.adjustment ?? 0)
    return { a, row, base, total: base + score(row.taste, weights.taste) }
  })
  rows.sort((a, b) => b.base - a.base)
  rows.forEach(({ row }, i) => {
    row.beforeTaste = i + 1
  })
  rows.sort((a, b) => b.total - a.total)
  rows.forEach(({ row }, i) => {
    row.place = i + 1
  })
  return {
    works: rows.slice(0, 24).map((x) => x.a),
    candidates: rows.length,
    evidence,
    weights,
    source,
    mode,
    mix,
    breakdown: intent.breakdown,
    chips: intent.chips,
    unknown: intent.unknown,
    remove: intent.remove,
    explain: intent.explain,
  }
}
export type VisualResults = ReturnType<typeof fuseVisual>
