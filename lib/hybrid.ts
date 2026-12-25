import type { Art } from './engine'
import { tags, terms, workTitle } from './gallery'
import { normalize } from './searchCatalog'
import { inTitle } from './searchResults'

export const methods = ['hybrid', 'keyword', 'vector', 'original'] as const
export type Method = (typeof methods)[number]
export const channels = ['keyword', 'vector', 'visual'] as const
export type Channel = (typeof channels)[number]
export type HybridRow = { ranks: Partial<Record<Channel, number>>; hits: string[]; score: number }
export type Breakdown = {
  method: Method
  weights: Record<Channel, number>
  rows: Map<string, HybridRow>
}

const fields = new Map<string, string>()
function matches(a: Art, id: string) {
  if (!Object.hasOwn(terms, id)) return false
  if (tags(a).includes(id) || inTitle(a, id)) return true
  let field = fields.get(a.id)
  if (!field) {
    field =
      ' ' +
      normalize(workTitle(a, false) + ' ' + workTitle(a, true)).replace(/[^\p{L}0-9]+/gu, ' ') +
      ' '
    fields.set(a.id, field)
  }
  return field.includes(terms[id]) || field.includes(' ' + id.replaceAll('-', ' ') + ' ')
}

// The caller has already applied all hard constraints. Only the text order changes.
// Do not award reciprocal rank points for a constant column or ties broken by file order.
export function textOrder(
  items: Art[],
  method: Method,
  want: string[],
  avoid: string[],
  titleHit: (id: string, a: Art) => boolean,
  dense: (id: string, a: Art) => number,
  measured: (id: string, a: Art) => number,
) {
  const rows = new Map<string, HybridRow>()
  const inputs = [
    ...want.map((id) => ({ id, sign: 1 })),
    ...avoid.map((id) => ({ id, sign: -0.78 })),
  ]
  const values = items.map((a) => {
    const row: HybridRow = { ranks: {}, hits: [], score: 0 }
    rows.set(a.id, row)
    let keyword = 0,
      vector = 0,
      visual = 0
    for (const { id, sign } of inputs) {
      if (titleHit(id, a) || matches(a, id)) {
        keyword += sign
        if (sign > 0) row.hits.push(id)
      }
      vector += sign * dense(id, a)
      visual += sign * measured(id, a)
    }
    return { a, row, keyword, vector, visual }
  })
  const weights = { keyword: 0, vector: 0, visual: 0 }
  const result: Breakdown = { rows, weights, method }
  if (method === 'original') return { items, breakdown: result }
  const mix = { keyword: 0.26, vector: 0.49, visual: 0.25 }
  let total = 0
  for (const key of channels) {
    const sorted = values.slice().sort((a, b) => b[key] - a[key])
    if (sorted.length < 2 || sorted[0][key] - sorted.at(-1)![key] < 1e-10) continue
    weights[key] = method === 'hybrid' ? mix[key] : Number(method === key)
    total += weights[key]
    for (let i = 0; i < sorted.length;) {
      let end = i + 1
      while (end < sorted.length && Math.abs(sorted[i][key] - sorted[end][key]) < 1e-10) end++
      for (let j = i; j < end; j++) sorted[j].row.ranks[key] = (i + 1 + end) / 2
      i = end
    }
  }
  if (!total) return { items, breakdown: result }
  const k = Math.min(32, Math.max(6, items.length / 6))
  for (const key of channels) {
    weights[key] /= total
    if (weights[key])
      for (const { row } of values) row.score += weights[key] / (k + row.ranks[key]!)
  }
  // Start in canonical gallery order for ties, independent of the old text rank.
  values.sort((a, b) => b.row.score - a.row.score || (a.a.id < b.a.id ? -1 : 1))
  return { items: values.map((v) => v.a), breakdown: result }
}
