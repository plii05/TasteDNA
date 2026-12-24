import { samplePhotos } from './photoShelf'
import { samePhoto } from './photoStyle'
import type { PersonalPhoto } from './photoTypes'
import { visualAxes } from './insightSignals'
import type { Attempt } from './practice'

export type Pair = { a?: PersonalPhoto; b?: PersonalPhoto }
export type Side = keyof Pair

// Each study is two different works. If either has been hidden, drop the study.
const studies = [
  ['n61169', 'n61171'],
  ['n61085', 'n61078'],
  ['n61007', 'n61008'],
  ['n61166', 'n61010'],
  ['n61168', 'n61031'],
  ['n61039', 'n61038'],
  ['n61002', 'n61005'],
]
export function examplesFor(day: number, visible: readonly string[]): Pair {
  const selected = studies[day]
  if (!selected?.every((id) => visible.includes(id))) return {}
  const [a, b] = samplePhotos(() => selected)
  return { a, b }
}
export function samplePair(pair: Pair) {
  return !!(pair.a?.id.startsWith('local-sample-') || pair.b?.id.startsWith('local-sample-'))
}

export function pickPair(current: Pair, side: Side, photos: PersonalPhoto[]): Pair {
  if (
    photos.length < 1 ||
    photos.length > 2 ||
    photos.some((p) => p.id.startsWith('local-sample-'))
  )
    throw Error('invalid')
  const next =
    photos.length === 2
      ? { a: photos[0], b: photos[1] }
      : { ...(samplePair(current) ? {} : current), [side]: photos[0] }
  if (next.a && next.b && (next.a.id === next.b.id || samePhoto(next.a, next.b)))
    throw Error('same')
  return next
}

export function measurePair(
  day: number,
  level: number,
  a: PersonalPhoto,
  b: PersonalPhoto,
  at: number,
): Attempt {
  return { day, level, at, before: visualAxes([a.visual]), after: visualAxes([b.visual]) }
}
