import type { Art, Vote } from './engine'
import { vectors, tags, byId, chosen } from './gallery'
import { dot, rng } from './evalRanking'

export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
export const round = (n: number) => Math.round(n * 1e6) / 1e6
export function binaryRanking(ids: string[], truth: Set<string>, k = 10) {
  if (
    !truth.size ||
    ids.length < k ||
    !Number.isInteger(k) ||
    k < 1 ||
    new Set(ids).size !== ids.length
  )
    throw Error('Expected distinct candidates, sufficient depth and positive labels')
  let hits = 0,
    dcg = 0,
    ideal = 0
  for (let i = 0; i < k; i++) {
    const w = 1 / Math.log2(i + 2)
    if (truth.has(ids[i])) {
      hits++
      dcg += w
    }
    if (i < truth.size) ideal += w
  }
  return {
    precision: hits / k,
    recall: hits / truth.size,
    ndcg: dcg / ideal,
    hitRate: Number(hits > 0),
  }
}

export function listMetrics(list: Art[], truth: Set<string>, probes: Vote[], votes: Vote[]) {
  const rank = new Map(list.map((a, i) => [a.id, i]))
  if (
    !probes.length ||
    probes.some((p) => !(rank.has(p.a) && rank.has(p.b)) || (p.choice !== 'a' && p.choice !== 'b'))
  )
    throw Error('Invalid test pair')
  const accuracy = mean(
    probes.map((p) => Number(rank.get(p.a)! < rank.get(p.b)! === (p.choice === 'a'))),
  )
  const shortlist = list.slice(0, 10)
  const seen = new Set(chosen(votes).flatMap((id) => tags(byId[id])))
  const frequencies = new Map<string, number>()
  let distance = 0,
    repeats = 0,
    novel = 0
  for (const [i, a] of shortlist.entries()) {
    for (const b of shortlist.slice(0, i)) {
      const similarity = dot(vectors[a.id], vectors[b.id])
      distance += 1 - similarity
      if (similarity >= 0.85) repeats++
    }
    const features = new Set(tags(a))
    if ([...features].some((key) => !seen.has(key))) novel++
    for (const key of features) frequencies.set(key, (frequencies.get(key) || 0) + 1)
  }
  return {
    ...binaryRanking(
      shortlist.map((a) => a.id),
      truth,
    ),
    accuracy,
    diversity: distance / 45,
    repeat: repeats / 45,
    novelty: novel / 10,
    concentration: Math.max(...frequencies.values()) / 10,
  }
}

export type Metrics = ReturnType<typeof listMetrics>
export function pairedCI(x: number[], y: number[], seed: number, samples = 2000) {
  if (!x.length || x.length !== y.length) throw Error('Unmatched samples')
  const d = x.map((v, i) => v - y[i]),
    rand = rng(seed)
  const delta = Array.from({ length: samples }, () => {
    let sum = 0
    for (let i = 0; i < d.length; i++) sum += d[Math.floor(rand() * d.length)]
    return sum / d.length
  }).sort((a, b) => a - b)
  return {
    delta: round(mean(d)),
    low: round(delta[Math.floor((samples - 1) * 0.025)]),
    high: round(delta[Math.ceil((samples - 1) * 0.975)]),
  }
}
