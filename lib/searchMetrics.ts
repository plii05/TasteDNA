// Binary relevance. A filtered-out target is a miss, not removed from the denominator.
export function atTen(order: string[], targets: string[]) {
  const relevant = new Set(targets)
  if (!relevant.size || new Set(order).size !== order.length)
    throw Error('Invalid ranking or empty labels')
  let hits = 0,
    dcg = 0,
    ideal = 0
  for (let i = 0; i < 10; i++) {
    const credit = 1 / Math.log2(i + 2)
    if (i < relevant.size) ideal += credit
    if (i < order.length && relevant.has(order[i])) {
      hits++
      dcg += credit
    }
  }
  return { recall: hits / relevant.size, ndcg: dcg / ideal }
}
