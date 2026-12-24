import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { measure, side, type Visual } from '../lib/reference'

type Attribution = { title: string; source: string; license: string }
type Artwork = { id: string; cat: string; credit: string; url: string } & Partial<Attribution>
type Details = { zh: string; author?: string; medium?: string; year?: string; kind?: string }
type Theme = { ids: string[]; zh: string; en: string }
type Source = {
  id: string
  category: string
  credit: string
  page: string
  width: number
  height: number
  sha256: string
}
type Pixel = { w: number; h: number; raw: number[]; pixel: number[]; palette: string[] }
type Semantic = { emb: number[]; tags: string[]; modern: number; industrial: number; vivid: number }
type Atlas = {
  images: Record<string, { x: number; y: number; group: number }>
  groups: Record<string, string[]>
  bridges: Record<string, number[]>
}

export type Catalog = {
  art: Artwork[]
  features: Record<string, Pixel>
  semantic: Record<string, Semantic>
  reference: Record<string, Visual>
  prototypes: Record<string, number[]>
  atlas: Atlas
  additions: string[]
  sources: (Source & { image: string })[]
  release: (Source & Attribution)[]
  details: Record<string, Details>
}
export const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex')
export const limits = { minCosine: 0.9, maxHamming: 8 }
const hex = (v: string) => typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v)
const unit = (v: number) => Number.isFinite(v) && v >= 0 && v <= 1
const numeric = (a: number[], n: number) =>
  Array.isArray(a) && a.length === n && a.every(Number.isFinite)
const raw = (a: number[]) => numeric(a, 5) && a.every((x, i) => unit(i === 1 ? Math.abs(x) : x))
const clip = (v: number[]) =>
  numeric(v, 512) && v.every(Number.isInteger) && Math.max(...v.map(Math.abs)) === 127
const distinct = (keys: string[]) => keys.length === new Set(keys).size
const ordered = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const legacy = { photo: 'p', fashion: 'f', space: 's', architecture: 'a' }
const expansion = { art: 'r', design: 'g', nature: 'n', life: 'l' }
const prefixes = { ...legacy, ...expansion }
const clean = (s: unknown): s is string =>
  typeof s === 'string' && !!s && s.trim() === s && !/[\r\n\t]/.test(s)
const chinese = (s: unknown) => clean(s) && /\p{Script=Han}/u.test(s)
const burst = /^https:\/\/www\.shopify\.com\/stock-photos\/photos\/[a-z0-9]+(?:-[a-z0-9]+)*$/
const cleveland = /^https:\/\/clevelandart\.org\/art\/\d{4}(?:\.\d+)+$/
const artvee = /^https:\/\/artvee\.com\/dl\/[a-z0-9-]+\/$/
const smithsonian =
  /^https:\/\/n2t\.net\/ark:\/65665\/kq4[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

function validAttribution({ cat, source, license, url }: Artwork) {
  if (!clean(url)) return false
  if (cat === 'art')
    return source === 'The Cleveland Museum of Art' && license === 'CC0' && cleveland.test(url)
  if (cat === 'design') {
    if (source === 'Artvee') return license === 'Public domain' && artvee.test(url)
    return (
      source === 'Cooper Hewitt, Smithsonian Design Museum' &&
      license === 'CC0' &&
      smithsonian.test(url)
    )
  }
  return source === 'Burst' && (license === 'Burst' || license === 'CC0') && burst.test(url)
}

function validDetails(cat: string, detail: Details) {
  if (!detail || !chinese(detail.zh)) return false
  if (cat === 'art')
    return (
      chinese(detail.author) &&
      clean(detail.medium) &&
      clean(detail.year) &&
      /\d/.test(detail.year) &&
      detail.kind === undefined
    )
  if (detail.author !== undefined || detail.medium !== undefined || detail.year !== undefined)
    return false
  return cat === 'design'
    ? ['poster', 'pattern', 'book', 'print'].includes(detail.kind ?? '')
    : detail.kind === undefined
}

export function validateCatalog(c: Catalog, files: string[]) {
  const issues: string[] = []
  const ids = new Set(c.art.map((row) => row.id))
  function keys(name: string, values: string[], expected = ids) {
    const seen = new Set<string>()
    for (const k of values) {
      if (!expected.has(k)) issues.push(name + ' unexpected ' + k)
      if (seen.has(k)) issues.push(name + ' duplicate ' + k)
      seen.add(k)
    }
    for (const k of expected) if (!seen.has(k)) issues.push(name + ' missing ' + k)
  }
  keys(
    'art',
    c.art.map((r) => r.id),
  )
  keys('public/art', files, new Set([...ids].map((id) => id + '.webp')))
  keys('features', Object.keys(c.features))
  keys('semantic', Object.keys(c.semantic))
  keys('reference-index', Object.keys(c.reference))
  keys('atlas', Object.keys(c.atlas.images))
  keys(
    'gallery-0.5',
    c.sources.map((r) => r.id),
    new Set(c.additions),
  )
  if (!distinct(c.additions) || c.additions.length !== 112)
    issues.push('additions must contain 112 unique IDs')
  const newIds = new Set(
    c.art.filter((row) => Object.hasOwn(expansion, row.cat)).map((row) => row.id),
  )
  keys(
    'gallery-1.1',
    c.release.map((r) => r.id),
    newIds,
  )
  keys('catalogDetails', Object.keys(c.details), newIds)
  if (ids.size !== 608 || newIds.size !== 352)
    issues.push('expected 608 unique works including 352 additions in 1.1')
  const categories = {
    photo: 0,
    fashion: 0,
    space: 0,
    architecture: 0,
    art: 0,
    design: 0,
    nature: 0,
    life: 0,
  }
  const added = { ...categories }
  const credits = new Map<string, number>()
  const urls = new Map<string, string>()
  const originals = new Map(c.sources.map((s) => [s.id, s]))
  const release = new Map(c.release.map((s) => [s.id, s]))
  for (const id of c.additions) if (!ids.has(id)) issues.push('additions unknown ' + id)
  const concepts = Object.keys(c.prototypes)
  const vocabulary = new Set(concepts.slice(0, 24))
  if (concepts.length !== 57 || concepts[0] !== 'minimal' || concepts[23] !== 'bohemian')
    issues.push('prototypes vocabulary or style ordering changed')
  for (const [key, v] of Object.entries(c.prototypes))
    if (!clip(v)) issues.push('prototypes invalid 512-D vector ' + key)
  const validLabels = (tags: string[], count: number) =>
    Array.isArray(tags) &&
    tags.length === count &&
    distinct(tags) &&
    tags.every((t) => vocabulary.has(t))
  for (const [group, tags] of Object.entries(c.atlas.groups)) {
    if (
      !/^\d+$/.test(group) ||
      !validLabels(tags, 2) ||
      !Object.values(c.atlas.images).some((p) => String(p?.group) === group)
    )
      issues.push('atlas invalid group ' + group)
  }
  for (const [id, pair] of Object.entries(c.atlas.bridges)) {
    if (
      c.atlas.images[id]?.group !== -1 ||
      !numeric(pair, 2) ||
      pair[0] === pair[1] ||
      !pair.every((g) => Object.hasOwn(c.atlas.groups, g))
    )
      issues.push('atlas invalid bridge ' + id)
  }
  const records = Object.values(c.features).filter((row) => raw(row?.raw))
  for (const row of c.art) {
    const { id, cat, url, credit } = row
    const check = (valid: unknown, what: string) => {
      if (!valid) issues.push(id + ' invalid ' + what)
    }
    const key = cat as keyof typeof categories
    check(
      typeof id === 'string' && /^[a-z]\d+$/.test(id) && id[0] === prefixes[key],
      'ID or category',
    )
    if (Object.hasOwn(categories, key)) {
      categories[key]++
      if (originals.has(id)) added[key]++
    }
    check(clean(credit), 'credit')
    credits.set(credit, 1 + (credits.get(credit) ?? 0))
    if (newIds.has(id)) {
      check(clean(row.title), 'title')
      check(validAttribution(row), 'source URL or license')
      check(validDetails(cat, c.details[id]), 'catalogDetails')
    } else check(clean(url) && burst.test(url), 'source URL')
    if (urls.has(url)) issues.push(id + ' duplicate URL of ' + urls.get(url))
    urls.set(url, id)
    const f = c.features[id],
      s = c.semantic[id],
      ref = c.reference[id],
      point = c.atlas.images[id],
      source = originals.get(id),
      addition = release.get(id)
    const matches = (entry: Source) =>
      entry.category === cat &&
      entry.page === url &&
      entry.credit === credit &&
      entry.width === f?.w &&
      entry.height === f?.h &&
      clean(entry.sha256) &&
      /^[a-f0-9]{64}$/.test(entry.sha256)
    if (source) {
      const slug = String(url).split('/').at(-1)
      check(
        matches(source) &&
          Object.hasOwn(legacy, cat) &&
          typeof source.image === 'string' &&
          source.image.split('?')[0] === 'https://burst.shopifycdn.com/photos/' + slug + '.jpg',
        'gallery-0.5 provenance',
      )
    }
    if (addition)
      check(
        matches(addition) &&
          addition.title === row.title &&
          addition.source === row.source &&
          addition.license === row.license,
        'gallery-1.1 provenance',
      )
    check(f && raw(f.raw), 'pixel measurements')
    check(
      f &&
        Array.isArray(f.palette) &&
        f.palette.length === 5 &&
        distinct(f.palette) &&
        f.palette.every(hex),
      'palette',
    )
    const ok = f && numeric(f.pixel, 5) && f.pixel.every(unit)
    check(ok && s && [s.modern, s.industrial, s.vivid].every(unit), 'eight normalized axes')
    if (ok && raw(f.raw) && records.length === ids.size) {
      // The source retains only five decimals, so include all possible orders within a tie.
      check(
        f.pixel.every((v, i) => {
          const lower = records.filter((x) => x.raw[i] < f.raw[i]).length
          const upper = records.filter((x) => x.raw[i] <= f.raw[i]).length
          return (
            v >= (lower + 0.5) / records.length - 0.000051 &&
            v <= (upper - 0.5) / records.length + 0.000051
          )
        }),
        'percentile rank',
      )
    }
    check(s && clip(s.emb), 'CLIP int8 vector')
    check(s && validLabels(s.tags, 3), 'semantic tags')
    check(
      ref &&
        raw(ref.raw) &&
        numeric(ref.layout, 16) &&
        ref.layout.every((n) => Math.abs(n) <= 1) &&
        Math.abs(ref.layout.reduce((a, b) => a + b, 0)) < 0.000081,
      'reference layout or raw values',
    )
    if (raw(ref?.raw) && raw(f?.raw))
      check(
        ref.raw.every((x, i) => Math.abs(x - f.raw[i]) < (i === 0 ? 0.04 : 0.03)),
        'reference/pixel agreement',
      )
    check(
      ref &&
        Array.isArray(ref.palette) &&
        ref.palette.length > 0 &&
        ref.palette.length <= 5 &&
        ref.palette.every((t) => t && hex(t.hex) && unit(t.weight) && t.weight > 0) &&
        Math.abs(1 - ref.palette.reduce((a, b) => a + b.weight, 0)) < 0.00003,
      'reference color mass',
    )
    check(
      point &&
        unit(point.x) &&
        unit(point.y) &&
        Number.isInteger(point.group) &&
        (point.group === -1 || Object.hasOwn(c.atlas.groups, point.group)),
      'atlas coordinates or group',
    )
  }
  for (const key of Object.keys(categories) as Array<keyof typeof categories>) {
    if (Object.hasOwn(expansion, key)) {
      if (categories[key] !== 88 || added[key] !== 0)
        issues.push(key + ' expected 88 works from gallery-1.1')
    } else if (categories[key] !== 64 || added[key] !== 28)
      issues.push(key + ' expected 64 works incl. 28 additions')
  }
  const counts = [...credits]
    .map(([credit, count]) => ({ credit, count }))
    .sort((a, b) => b.count - a.count || ordered(a.credit, b.credit))
  const top = counts.slice(0, 5)
  return {
    issues,
    categories,
    uniqueUrls: urls.size,
    credits: {
      distinct: credits.size,
      top,
      topFiveShare: top.reduce((v, x) => v + x.count, 0) / c.art.length,
    },
  }
}

export function validateThemes(
  themes: Theme[],
  ids: Set<string>,
  collection: 'photo sets' | 'edits' = 'photo sets',
) {
  const issues: string[] = []
  const size = collection === 'edits' ? 6 : 4
  if (themes.length !== 16) issues.push('expected 16 ' + collection)
  const photos = themes.flatMap((t) => t.ids)
  if (!distinct(photos)) issues.push(collection + ' reuse gallery images')
  for (const t of themes) {
    if (!chinese(t.zh) || !clean(t.en) || !Array.isArray(t.ids) || t.ids.length !== size)
      issues.push('invalid ' + collection + ' entry ' + t.en)
    if (Array.isArray(t.ids))
      for (const id of t.ids) if (!ids.has(id)) issues.push('unknown theme image ' + id)
  }
  return issues
}

export async function inspectImage(
  bytes: Buffer,
  dimensions: { w: number; h: number; raw?: number[] },
  reference?: Visual,
) {
  const image = sharp(bytes, { failOn: 'warning', limitInputPixels: 40_000_000 })
  const meta = await image.metadata()
  if (meta.format !== 'webp' || (meta.pages ?? 1) !== 1) throw new Error('expected a still WebP')
  if (meta.width !== dimensions.w || meta.height !== dimensions.h)
    throw new Error('dimensions differ from features')
  // Dark, textured images can shift in saturation between BOX and Lanczos resampling.
  // Require an independent measurement from the WebP before accepting that extra margin.
  if (reference && dimensions.raw && Math.abs(reference.raw[0] - dimensions.raw[0]) >= 0.03) {
    const rgba = await image
      .clone()
      .rotate()
      .resize(side, side, { fit: 'fill' })
      .toColourspace('srgb')
      .ensureAlpha()
      .raw()
      .toBuffer()
    if (Math.abs(measure(rgba).raw[0] - reference.raw[0]) > 0.001)
      throw new Error('reference saturation differs from decoded image')
  }
  // Force full decode. Use integer luminance sums over 9 by 8 cells instead of
  // a platform-dependent interpolating resize when constructing the dHash.
  const { data, info } = await image
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  if (info.channels !== 3 || info.width < 9 || info.height < 8)
    throw new Error('invalid RGB raster')
  const totals = new Float64Array(72),
    counts = new Uint32Array(72)
  for (let y = 0, i = 0; y < info.height; y++) {
    const row = 9 * Math.floor((8 * y) / info.height)
    for (let x = 0; x < info.width; x++, i += 3) {
      const j = row + Math.floor((9 * x) / info.width)
      totals[j] += 299 * data[i] + 587 * data[i + 1] + 114 * data[i + 2]
      counts[j]++
    }
  }
  const hash = Array.from({ length: 64 }, (_, i) => {
    const j = i + Math.floor(i / 8)
    return totals[j] * counts[j + 1] > totals[j + 1] * counts[j]
  })
  return { digest: sha256(bytes), hash }
}

export type Sample = { id: string; hash: boolean[]; emb: number[]; digest: string }
export function pairs(samples: Sample[]) {
  const candidates: { a: string; b: string; cosine: number; hamming: number }[] = []
  const norms = samples.map((s) => Math.hypot(...s.emb))
  const known = new Map<string, string>(),
    issues: string[] = []
  for (const [i, a] of samples.entries()) {
    if (known.has(a.digest)) issues.push(a.id + ' duplicate bytes of ' + known.get(a.digest))
    known.set(a.digest, a.id)
    for (let j = 0; j < i; j++) {
      const b = samples[j]
      const cosine = a.emb.reduce((s, x, k) => s + x * b.emb[k], 0) / (norms[i] * norms[j])
      const hamming = a.hash.reduce((n, bit, k) => n + Number(bit !== b.hash[k]), 0)
      if (cosine >= limits.minCosine || hamming <= limits.maxHamming)
        candidates.push({ a: b.id, b: a.id, cosine: Number(cosine.toFixed(6)), hamming })
    }
  }
  candidates.sort((a, b) => b.cosine - a.cosine || a.hamming - b.hamming)
  return {
    uniqueBytes: known.size,
    pairCount: (samples.length * (samples.length - 1)) / 2,
    candidates,
    issues,
  }
}
