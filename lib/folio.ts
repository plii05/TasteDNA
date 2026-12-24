import { edits } from './edits'
import { byId } from './gallery'
import { defaultWall, type spaceIndex } from './space'
export type Frame = { x: number; y: number; zoom: number; span: 1 | 2 }
export const initialFrame: Frame = { x: 50, y: 50, zoom: 100, span: 1 }
export const layoutKeys = ['story', 'grid', 'film', 'cover', 'spread', 'mosaic'] as const
export type Folio = {
  title: string
  name: string
  bio: string
  layout: (typeof layoutKeys)[number]
  cover?: string
  coverStyle?: 'inset' | 'bleed' | 'type'
  frames?: Record<string, Frame>
  paper: 'white' | 'sand' | 'ink'
  sections: { title: string; ids: string[] }[]
}
export type Revision = { at: number; value: Folio }
export type SavedFolio = { id: string; value: Folio; updatedAt?: number; versions?: Revision[] }
export const revisionLimit = 8
export type Showcase = { name: string; bio: string; featured: string[]; folios: SavedFolio[] }
export type CollectionIndex = ReturnType<typeof spaceIndex>
export const emptyShowcase: Showcase = { name: '', bio: '', featured: [], folios: [] }
export const folioLimit = 24
export function folioIds(f: Folio) {
  return f.sections.flatMap((s) => s.ids)
}
function check(value: unknown): asserts value {
  if (!value) throw new Error('Invalid portfolio')
}
function fields(item: unknown, keys: string[], extra: string[] = []) {
  check(
    item &&
      typeof item === 'object' &&
      !Array.isArray(item) &&
      Object.keys(item).every((k) => keys.includes(k) || extra.includes(k)) &&
      keys.every((key) => Object.hasOwn(item, key)),
  )
  return item as Record<string, unknown>
}
function line(text: unknown, max: number, required = false) {
  check(
    typeof text === 'string' &&
      text.length <= max &&
      (!required || text.trim().length > 0) &&
      !/[\u0000-\u001f\u007f\u2028\u2029\ud800-\udfff]/u.test(text),
  )
  return text
}
function list(x: unknown, max: number, min = 0): unknown[] {
  check(Array.isArray(x) && x.length >= min && x.length <= max)
  return Array.from(x)
}
function photos(raw: unknown, min = 0, localIds?: ReadonlySet<string>) {
  const ids = list(raw, 6, min).map((id) => {
    check(
      typeof id === 'string' &&
        (Object.hasOwn(byId, id) || (/^local-[a-z0-9-]{1,60}$/.test(id) && localIds?.has(id))),
    )
    return id
  })
  check(new Set(ids).size === ids.length)
  return ids
}
export function readFolio(input: unknown): Folio {
  return parseBook(input)
}
// Only the private gallery uses this parser. Public links and profile backups use readFolio.
export function readPrivateFolio(input: unknown, localIds: ReadonlySet<string>): Folio {
  const value = parseBook(input, localIds)
  check(
    !value.name &&
      !value.bio &&
      folioIds(value).some((id) => id.startsWith('local-') && localIds.has(id)),
  )
  return value
}
function parseBook(input: unknown, localIds?: ReadonlySet<string>): Folio {
  const record = fields(
    input,
    ['title', 'name', 'bio', 'layout', 'paper', 'sections'],
    ['cover', 'coverStyle', 'frames'],
  )
  const { title, name, bio, layout, paper, sections, cover, coverStyle, frames } = record
  check(layoutKeys.some((key) => key === layout))
  check(paper === 'white' || paper === 'sand' || paper === 'ink')
  const value: Folio = {
    title: line(title, 36, true),
    name: line(name, 20),
    bio: line(bio, 96),
    layout: layout as Folio['layout'],
    paper,
    sections: list(sections, 3, 1).map((x) => {
      const s = fields(x, ['title', 'ids'])
      return { title: line(s.title, 24, true), ids: photos(s.ids, 1, localIds) }
    }),
  } satisfies Folio
  const ids = folioIds(value)
  check(new Set(ids).size === ids.length)
  if (Object.hasOwn(record, 'cover')) {
    check(typeof cover === 'string' && ids.includes(cover))
    value.cover = cover
  }
  if (Object.hasOwn(record, 'coverStyle')) {
    check(coverStyle === 'inset' || coverStyle === 'bleed' || coverStyle === 'type')
    value.coverStyle = coverStyle
  }
  if (Object.hasOwn(record, 'frames')) {
    check(frames && typeof frames === 'object' && !Array.isArray(frames))
    check(
      Object.getPrototypeOf(frames) === Object.prototype || Object.getPrototypeOf(frames) === null,
    )
    check(Object.keys(frames).every((id) => ids.includes(id)))
    const out: Record<string, Frame> = {}
    for (const id of ids)
      if (Object.hasOwn(frames, id)) {
        const { x, y, zoom, span } = fields((frames as Record<string, unknown>)[id], [
          'x',
          'y',
          'zoom',
          'span',
        ])
        check(span === 1 || span === 2)
        out[id] = { x: integer(x, 100), y: integer(y, 100), zoom: integer(zoom, 250, 100), span }
      }
    value.frames = out
  }
  return value
}
function integer(x: unknown, max: number, min = 0) {
  check(typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max)
  return x
}
function timestamp(x: unknown) {
  return integer(x, 8640000000000000)
}
// Discard metadata for deleted or filtered photos before display, backup or sharing.
export function trimDesign(value: Folio): Folio {
  const visible = new Set(folioIds(value))
  const { cover, frames, coverStyle, ...rest } = value
  const kept = Object.entries(frames ?? {}).filter(([id]) => visible.has(id))
  return {
    ...rest,
    ...(cover && visible.has(cover) ? { cover } : {}),
    ...(coverStyle ? { coverStyle } : {}),
    ...(kept.length ? { frames: Object.fromEntries(kept) } : {}),
  }
}
export function readShowcase(input: unknown): Showcase {
  const p = fields(input, ['name', 'bio', 'featured', 'folios'])
  const folios = list(p.folios, folioLimit).map((item) => {
    const row = fields(item, ['id', 'value'], ['updatedAt', 'versions'])
    const { id, value } = row
    check(typeof id === 'string' && /^folio-[0-9]{1,16}$/.test(id))
    const saved: SavedFolio = { id, value: readFolio(value) }
    if (Object.hasOwn(row, 'updatedAt')) saved.updatedAt = timestamp(row.updatedAt)
    if (Object.hasOwn(row, 'versions'))
      saved.versions = list(row.versions, revisionLimit).map((r) => {
        const prior = fields(r, ['at', 'value'])
        return { at: timestamp(prior.at), value: readFolio(prior.value) }
      })
    return saved
  })
  check(new Set(folios.map((f) => f.id)).size === folios.length)
  return { name: line(p.name, 20), bio: line(p.bio, 96), featured: photos(p.featured), folios }
}
// The share format is a strict snapshot. No state, sender IDs or external images.
export function snapshotFolio(f: Folio, signed: boolean): Folio {
  return readFolio(
    trimDesign({
      title: f.title.trim(),
      name: signed ? f.name.trim() : '',
      bio: signed ? f.bio.trim() : '',
      layout: f.layout,
      paper: f.paper,
      cover: f.cover,
      coverStyle: f.coverStyle,
      frames: f.frames,
      sections: f.sections.map((s) => ({ title: s.title.trim(), ids: s.ids })),
    }),
  )
}
export function folioCode(f: Folio) {
  const bytes = new TextEncoder().encode(JSON.stringify(readFolio(f)))
  return (
    'F1.' +
    btoa(String.fromCharCode(...bytes))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '')
  )
}
export function folioLink(code: string, base: string) {
  const u = new URL(base)
  return /^https?:$/.test(u.protocol) ? u.origin + u.pathname + '#folio/' + code : code
}
export function sampleFolio(zh: boolean): Folio {
  return readFolio({
    title: zh ? '从海潮到沙丘' : 'From tide to dune',
    name: 'TasteDNA',
    bio: zh
      ? '沿着画面里的弧线，看一条鱼尾、一朵睡莲和一道沙脊。'
      : 'Look for the curve of a fish’s tail, a water lily and a ridge of sand.',
    layout: 'story',
    paper: 'sand',
    sections: ['ink-and-tide', 'bloom', 'desert'].map((slug) => {
      const s = edits.find((item) => item.slug === slug)!
      return { title: zh ? s.zh : s.en, ids: s.ids }
    }),
  })
}
export const editionSlugs = ['coast', 'arches', 'garden'] as const
export function edition(slug: (typeof editionSlugs)[number], zh: boolean): Folio {
  const text = (cn: string, en: string) => (zh ? cn : en)
  const section = (zh: string, en: string, ids: string[]) => ({ title: text(zh, en), ids })
  const name = 'TasteDNA'
  if (slug === 'coast')
    return readFolio({
      title: text('潮汐来信', 'Letters from the tide'),
      name,
      bio: text(
        '山的轮廓，浪的弧线，风吹过衣角。',
        'The line of a mountain, the curve of a wave, the wind lifting a hem.',
      ),
      paper: 'ink',
      layout: 'cover',
      cover: 'n61032',
      coverStyle: 'bleed',
      sections: [
        section('远山', 'Distant ridges', ['r111654', 'p11869', 'p1984']),
        section('潮声', 'In the surf', ['n61032', 'p870', 'p4309']),
        section('风从海上来', 'Sea breeze', ['p3422', 'f12205', 'f22312']),
      ],
    })
  if (slug === 'arches')
    return readFolio({
      title: text('拱门之内', 'Under the arches'),
      name,
      bio: text(
        '在建筑和室内之间，寻找一扇门的两面。',
        'Two sides of a doorway, seen from the street and from within.',
      ),
      paper: 'sand',
      layout: 'spread',
      cover: 'a21035',
      coverStyle: 'inset',
      sections: [
        section('入口', 'Threshold', ['a21035', 'a24439']),
        section('回廊', 'Colonnade', ['a16535', 's21832']),
        section('窗边', 'Window seat', ['s24047', 's50113']),
      ],
    })
  return readFolio({
    title: text('花期', 'A season in bloom'),
    name,
    bio: text(
      '从池塘到窗台，把花瓣、纸张和织物放在一起。',
      'From the pond to the windowsill, in petals, paper and cloth.',
    ),
    paper: 'white',
    layout: 'mosaic',
    cover: 'r136510',
    coverStyle: 'type',
    sections: [
      section('初绽', 'First flowers', ['n61023', 'r143237', 'l13217']),
      section('花与纸', 'On paper and cloth', ['g141146', 'r172894', 'l3535']),
      section('水面', 'On the water', ['r136510']),
    ],
    frames: { r136510: { x: 48, y: 54, zoom: 110, span: 2 } },
  })
}
export function readFolioCode(source: string, zh = true): Folio | null {
  if (source.length > 4096) return null
  try {
    let s = source.trim()
    if (/^https?:\/\//i.test(s)) {
      s = new URL(s).hash
      if (!s.startsWith('#folio/')) return null
    }
    if (s === '#folio/sample') return sampleFolio(zh)
    const slug = editionSlugs.find((key) => s === '#folio/' + key)
    if (slug) return edition(slug, zh)
    if (s.startsWith('#folio/')) s = s.slice(7)
    if (!/^F1\.[a-zA-Z0-9_-]{1,3968}$/.test(s)) return null
    const str = atob(s.slice(3).replaceAll('-', '+').replaceAll('_', '/'))
    const f = readFolio(
      JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(
          Uint8Array.from(str, (c) => c.charCodeAt(0)),
        ),
      ),
    )
    return folioCode(f) === s ? f : null
  } catch {
    return null
  }
}
export function featuredWorks(index: CollectionIndex, showcase: Showcase, zh: boolean) {
  const pinned = index.visible(showcase.featured)
  const auto = defaultWall(index, zh, 'auto')
  return pinned.length
    ? { ids: pinned, example: false, title: zh ? '我的代表作' : 'Featured works' }
    : auto
}
export function starter(
  index: CollectionIndex,
  showcase: Showcase,
  zh: boolean,
  seed: string[] = [],
): Folio {
  const cover = featuredWorks(index, showcase, zh)
  const ids = seed.length ? index.visible(seed).slice(0, 18) : cover.ids
  const titles = zh ? ['初见', '回声', '余韵'] : ['First sight', 'Echoes', 'Afterglow']
  return {
    title: zh ? '目光停留的地方' : 'Where my eyes linger',
    name: '',
    bio: '',
    layout: 'story',
    paper: 'white',
    sections: titles
      .slice(0, Math.max(1, Math.ceil(ids.length / 6)))
      .map((title, i) => ({ title, ids: ids.slice(i * 6, i * 6 + 6) })),
  }
}
export function saveFolio(p: Showcase, value: Folio, id?: string, now = Date.now()) {
  if (id) check(p.folios.some((f) => f.id === id))
  else {
    while (p.folios.some((f) => f.id === 'folio-' + now)) now++
    id = 'folio-' + now
  }
  const prior = p.folios.find((f) => f.id === id)
  const clean = readFolio(value)
  if (prior && JSON.stringify(clean) === JSON.stringify(readFolio(prior.value))) return p
  const next: SavedFolio = { id, value: clean, updatedAt: timestamp(now) }
  if (prior)
    next.versions = [
      { at: prior.updatedAt ?? 0, value: prior.value },
      ...(prior.versions ?? []),
    ].slice(0, revisionLimit)
  return readShowcase({ ...p, folios: [next, ...p.folios.filter((f) => f.id !== id)] })
}
