import type { PersonalPhoto } from './photoTypes'
import { oklab } from './colorMatch'
import { traits, visualRank, type Mode, type Visual } from './reference'
import catalogue from './reference-index.json'

const references: Record<string, Visual> = catalogue
const library = Object.values(references)
const labels = {
  monochrome: ['近黑白', 'Monochrome'],
  muted: ['低饱和', 'Muted'],
  vivid: ['高饱和', 'Vivid'],
  warm: ['暖色', 'Warm'],
  cool: ['冷色', 'Cool'],
  bright: ['明亮', 'Bright'],
  dark: ['暗调', 'Low key'],
  minimal: ['简洁', 'Minimal'],
  detailed: ['细节丰富', 'Detailed'],
  symmetric: ['明暗对称', 'Symmetric light'],
  balanced: ['均衡', 'Balanced'],
}

export function tagLabel(key: string, zh: boolean): string {
  return Object.hasOwn(labels, key) ? labels[key as keyof typeof labels][zh ? 0 : 1] : key
}

export function photoTraits(photo: PersonalPhoto) {
  return traits(photo.visual, library)
}

// Use the gallery as a common ruler. Require an actual red/blue signal for a
// warmth label so a black and white print never lands in a cool-color album.
export function tagKeys(photo: PersonalPhoto): string[] {
  const [s, w, b, c, y] = photoTraits(photo)
  const [saturation, warmth] = photo.visual.raw
  const list: { key: keyof typeof labels; strength: number }[] = []
  function add(key: keyof typeof labels, percentile: number) {
    list.push({ key, strength: Math.abs(percentile - 0.5) })
  }
  if (saturation <= 0.045) add('monochrome', s)
  else if (s <= 0.25) add('muted', s)
  else if (s >= 0.75) add('vivid', s)
  if (saturation > 0.045) {
    if (warmth >= 0.03 && w >= 0.75) add('warm', w)
    else if (warmth <= -0.03 && w <= 0.25) add('cool', w)
  }
  if (b >= 0.75) add('bright', b)
  else if (b <= 0.25) add('dark', b)
  if (c >= 0.75) add('detailed', c)
  else if (c <= 0.25) add('minimal', c)
  if (y >= 0.75) add('symmetric', y)
  return list.length ? list.sort((a, b) => b.strength - a.strength).map((t) => t.key) : ['balanced']
}

// Use the entire locally stored image for automatic duplicate rejection. The
// perceptual features below may coincide even for two distinct photographs.
export function samePhoto(a: PersonalPhoto, b: PersonalPhoto): boolean {
  return a.w === b.w && a.h === b.h && !!a.src && a.src === b.src
}

type Swatch = { lab: number[]; weight: number }
type PhotoView = Pick<PersonalPhoto, 'w' | 'h' | 'visual'>
function descriptor(photo: PhotoView) {
  const { raw, layout, palette } = photo.visual
  const swatches = palette.map(({ hex, weight }) => ({ lab: oklab(hex), weight }))
  const mean = [0, 1, 2].map((i) => swatches.reduce((s, v) => s + v.lab[i] * v.weight, 0))
  return {
    raw,
    layout,
    swatches,
    mean,
    aspect: Math.log(photo.w / photo.h),
  }
}
type Descriptor = ReturnType<typeof descriptor>
function squared(a: number[], b: number[]) {
  return a.reduce((total, v, i) => total + (v - b[i]) ** 2, 0)
}
function nearest(a: Swatch[], b: Swatch[]) {
  let gap = 0
  for (const color of a) {
    let best = Infinity
    for (const other of b) best = Math.min(best, squared(color.lab, other.lab))
    gap += color.weight * best
  }
  return gap
}
function distance(a: Descriptor, b: Descriptor) {
  // The weighted mean term distinguishes reversed proportions of the same inks.
  const color =
    0.4 * (nearest(a.swatches, b.swatches) + nearest(b.swatches, a.swatches)) +
    0.2 * squared(a.mean, b.mean)
  const structure = squared(a.layout, b.layout) / a.layout.length
  const axes =
    a.raw.reduce((total, v, i) => total + ((v - b.raw[i]) * (i === 3 ? 4 : 1)) ** 2, 0) /
    a.raw.length
  const ratio = Math.min(1, Math.abs(a.aspect - b.aspect) / 2.5)
  return Math.sqrt(0.39 * color + 0.39 * structure + 0.18 * axes + 0.04 * ratio ** 2)
}

export type ReviewMode = 'strict' | 'balanced' | 'loose'
const limits: Record<ReviewMode, number> = { strict: 0.041, balanced: 0.082, loose: 0.135 }
// A very close visual match is useful for comparisons, but adds little to
// an automatic pairing. Never use this heuristic for import or deletion.
export function visualRepeats(photos: PhotoView[]) {
  const originals = photos.map(descriptor)
  return (photo: PhotoView) => {
    const candidate = descriptor(photo)
    return originals.some((item) => distance(item, candidate) <= limits.strict)
  }
}
export function nearbyPhotos(photo: PersonalPhoto, photos: PersonalPhoto[]) {
  const ref = descriptor(photo)
  return photos
    .filter((item) => item.id !== photo.id)
    .map((item) => ({ item, d: distance(ref, descriptor(item)) }))
    .sort((a, b) => a.d - b.d || a.item.id.localeCompare(b.item.id))
    .map((row) => row.item)
}

// Complete linkage keeps every pair within the chosen distance. Single linkage
// would let a series of intermediate images connect two unrelated endpoints.
export function similarGroups(photos: PersonalPhoto[], mode: ReviewMode): PersonalPhoto[][] {
  const items = photos.slice().sort((a, b) => a.id.localeCompare(b.id))
  const groups = items.map((item) => [item]),
    ds = items.map(descriptor)
  const matrix = ds.map((a, i) => ds.slice(0, i).map((b) => distance(a, b)))
  const get = (i: number, j: number) => matrix[Math.max(i, j)][Math.min(i, j)]
  while (true) {
    let best = Infinity,
      from = -1,
      to = -1
    for (let i = 1; i < groups.length; i++) {
      if (!groups[i].length) continue
      for (let j = 0; j < i; j++)
        if (groups[j].length && matrix[i][j] < best) {
          best = matrix[i][j]
          from = i
          to = j
        }
    }
    if (from < 0 || best > limits[mode]) break
    groups[to].push(...groups[from])
    groups[from] = []
    for (let k = 0; k < groups.length; k++) {
      if (k === to || !groups[k].length) continue
      matrix[Math.max(k, to)][Math.min(k, to)] = Math.max(get(k, from), get(k, to))
    }
  }
  return groups
    .filter((g) => g.length > 1)
    .map((g) =>
      g.sort(
        (a, b) =>
          Number(b.favorite) - Number(a.favorite) || b.at - a.at || a.id.localeCompare(b.id),
      ),
    )
    .sort((a, b) => b.length - a.length || b[0].at - a[0].at || a[0].id.localeCompare(b[0].id))
}

export function galleryMatches(
  photo: PersonalPhoto,
  visible: (ids: string[]) => string[],
  mode: Mode,
) {
  const source = photo.id.startsWith('local-sample-') ? photo.id.slice('local-sample-'.length) : ''
  return visible(visualRank(photo.visual, references, mode).filter((id) => id !== source))
}
