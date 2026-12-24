import { byId, tags } from './gallery'
import { match, type Art } from './engine'
import { referenceLimit } from './visualSet'

export const shortlistLimit = referenceLimit

/** A shelf is an ordered set of works in this gallery, never a list of files or URLs. */
export function normalizeShortlist(input: readonly string[]): string[] {
  const ids: string[] = []
  for (const id of input) {
    if (typeof id === 'string' && Object.hasOwn(byId, id) && !ids.includes(id)) ids.push(id)
    if (ids.length === shortlistLimit) break
  }
  return ids
}

export function toggleShortlist(current: readonly string[], id: string) {
  const ids = normalizeShortlist(current)
  if (ids.includes(id)) return ids.filter((x) => x !== id)
  return normalizeShortlist([...ids, id])
}

export function moveShortlist(input: readonly string[], from: number, to: number) {
  const ids = normalizeShortlist(input)
  if (!Number.isInteger(from) || !Number.isInteger(to) || !ids[from] || !ids[to] || from === to)
    return ids
  const [item] = ids.splice(from, 1)
  ids.splice(to, 0, item)
  return ids
}

/** Keep a surviving artwork on its original side, even if the other side is removed. */
export function shortlistPair(input: readonly string[], current: readonly string[] = []) {
  const ids = normalizeShortlist(input)
  if (ids.length < 2) return ids
  const a = ids.includes(current[0]) ? current[0] : undefined
  const b = ids.includes(current[1]) && current[1] !== a ? current[1] : undefined
  const left = a ?? ids.find((id) => id !== b)!
  return [left, b ?? ids.find((id) => id !== left)!]
}

export function chooseShortlistSide(
  input: readonly string[],
  current: readonly string[],
  side: 0 | 1,
  id: string,
) {
  const pair = shortlistPair(input, current)
  if (pair.length !== 2 || !normalizeShortlist(input).includes(id)) return pair
  if (pair[1 - side] === id) return pair.reverse()
  pair[side] = id
  return pair
}

export function shortlistMatch(art: Art, target?: number[]) {
  return target?.length === 8 &&
    Array.from(target).every((x) => Number.isFinite(x) && x >= 0 && x <= 1)
    ? match(art, target)
    : null
}

export function compareShortlist(a: Art, b: Art) {
  // Sort the displayed scores, so the stated largest gap always matches the chart.
  const traits = a.v
    .map((v, i) => {
      const left = Math.round(100 * v),
        right = Math.round(100 * b.v[i])
      return { i, left, right, gap: Math.abs(left - right) }
    })
    .sort((x, y) => y.gap - x.gap || x.i - y.i)
  const shared = tags(a).filter((tag) => tags(b).includes(tag))
  return { traits, shared }
}
