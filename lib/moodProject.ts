import { byId } from './studioGallery'
import {
  size,
  type Layer,
  type Picture,
  type Note,
  type Strip,
  type Rect,
  type Mood,
  type Paper,
  type Layout,
} from './moodTypes'
import { arrange } from './moodLayout'
import type { Art } from './engine'
import { contrastInk } from './moodStyle'

export const moodKey = 'tastedna.moodboards.v1'
export const projectFormat = 'TasteDNA/moodboard'
export const versionLimit = 8
export type CanvasVersion = { at: number; doc: Mood; label: string }
export type Project = {
  key: string
  at: number
  doc: Mood
  versions?: CanvasVersion[]
  group?: string
  groupName?: string
}
export type Seed = {
  ids: string[]
  name?: string
  from?: string
  brand?: import('./brandTypes').Kit
  caption?: string
  portrait?: boolean
}
export type StudioShelf = { active: string; list: Project[] }
const formats = ['portrait', 'landscape', 'square']
const layouts = ['grid', 'collage', 'editorial']
const clamp = (x: number, l: number, h: number) => Math.min(h, Math.max(x, l))
const rgb = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
const key = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9_-]{1,60}$/i.test(v)
const short = (v: unknown, n: number): v is string => typeof v === 'string' && v.length <= n
const record = (a: unknown): a is Record<string, unknown> =>
  !!a && typeof a === 'object' && !Array.isArray(a)
const num = (v: unknown, l: number, h: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= l && v <= h
export const pics = (doc: Mood) => doc.layers.filter((x): x is Picture => x.kind === 'image')
export const notes = (doc: Mood) => doc.layers.filter((x): x is Note => x.kind === 'text')
export const idsOf = (doc: Mood) => pics(doc).map((x) => x.id)
export function bounds(r: Rect, p: Paper): Rect {
  const { w, h } = size(p)
  const width = clamp(Math.round(r.w), 24, w),
    height = clamp(Math.round(r.h), 24, h)
  return {
    x: clamp(Math.round(r.x), 0, w - width),
    y: clamp(Math.round(r.y), 0, h - height),
    w: width,
    h: height,
  }
}
export function withLayer(doc: Mood, item: Layer): Mood {
  const old = doc.layers.find((l) => l.key === item.key)
  if (!old || old.kind !== item.kind || (old.locked && item.locked)) return doc
  if (old.locked) item = { ...old, locked: false }
  return {
    ...doc,
    layers: doc.layers.map((layer) =>
      layer.key === item.key ? { ...item, ...bounds(item, doc.paper) } : layer,
    ),
  }
}
export function order(doc: Mood, id: string, direction: number): Mood {
  const layers = [...doc.layers],
    i = layers.findIndex((l) => l.key === id)
  if (i < 0 || layers[i].locked) return doc
  const dest = clamp(i + direction, 0, layers.length - 1)
  layers.splice(dest, 0, ...layers.splice(i, 1))
  return { ...doc, layers }
}
export function cleanDoc(doc: Mood, available: Set<string>): Mood {
  const layers = doc.layers.filter((x) => x.kind !== 'image' || available.has(x.id))
  return layers.length === doc.layers.length ? doc : { ...doc, layers }
}
export function reflow(doc: Mood, layout: Layout = doc.layout, paper: Paper = doc.paper): Mood {
  if (doc.layers.some((x) => x.locked)) return doc
  return { ...doc, layout, paper, layers: arrange(doc.layers, paper, layout) }
}
export function newPicture(id: string, label: string): Picture {
  return {
    kind: 'image',
    key: label,
    id,
    x: 0,
    y: 0,
    w: 340,
    h: 380,
    zoom: 1,
    fx: 0.5,
    fy: 0.5,
    locked: false,
  }
}
export function newNote(text: string, key: string, color: string): Note {
  return {
    key,
    kind: 'text',
    text,
    x: 0,
    y: 0,
    w: 410,
    h: 94,
    font: 34,
    serif: false,
    align: 'left',
    bold: false,
    locked: false,
    color,
  }
}
export function strip(): Strip {
  return { kind: 'palette', key: 'colors', x: 32, y: 32, w: 360, h: 48, locked: false }
}
export function createDoc(
  works: Art[],
  title: string,
  subtitle: string,
  layout: Layout = 'editorial',
  paper: Paper = 'landscape',
): Mood {
  const bg = '#fcfaf4',
    color = '#222a2b'
  const layers: Layer[] = [
    ...[...new Map(works.map((a) => [a.id, a])).values()]
      .slice(0, 12)
      .map((a, i) => newPicture(a.id, 'img-' + i)),
    { ...newNote(title.slice(0, 52), 'headline', color), font: 56, serif: true },
    { ...newNote(subtitle.slice(0, 240), 'subtitle', color), font: 22 },
    strip(),
  ]
  return reflow({ title: title.slice(0, 52), bg, layers, paper, layout })
}
export function blankDoc(zh: boolean): Mood {
  return {
    title: zh ? '未命名画布' : 'Untitled',
    bg: '#ffffff',
    layers: [],
    paper: 'landscape',
    layout: 'editorial',
  }
}
export const series = [
  {
    ids: ['n61170', 'f22312', 'n61032', 'p25024', 'p7523'],
    name: ['潮汐之间', 'Salt & Air'],
    caption: ['海盐、赭石与夏日的风', 'Ochre sand and a summer breeze'],
  },
  {
    ids: ['a14802', 'a14854', 'p4572', 'a4573', 'a4304'],
    name: ['入夜以后', 'After Dusk'],
    caption: ['城市里的雨，玻璃上的光', 'Rain on the city, light on glass'],
  },
  {
    ids: ['n61162', 'n61069', 'p24625', 'n61073', 'p11861'],
    name: ['山野来信', 'Highlands'],
    caption: ['穿过草甸，沿着云影往山里走', 'Following cloud shadows across the hills'],
  },
] as const
export function fromSeries(index: number, pool: Art[], zh: boolean) {
  const s = series[index] ?? series[0],
    lang = zh ? 0 : 1
  const ids = new Set(pool.map((a) => a.id))
  const works = s.ids.filter((id) => ids.has(id)).map((id) => byId[id])
  return works.length ? createDoc(works, s.name[lang], s.caption[lang]) : blankDoc(zh)
}
export function recolor(doc: Mood, bg: string, ink = contrastInk(bg)): Mood {
  return {
    ...doc,
    bg,
    layers: doc.layers.map((l) => (l.kind === 'text' && !l.locked ? { ...l, color: ink } : l)),
  }
}
export function parseMood(v: unknown): Mood | null {
  if (
    !record(v) ||
    !short(v.title, 52) ||
    !rgb(v.bg) ||
    !short(v.paper, 12) ||
    !formats.includes(v.paper) ||
    !short(v.layout, 12) ||
    !layouts.includes(v.layout) ||
    !Array.isArray(v.layers) ||
    v.layers.length > 25
  )
    return null
  const paletteOverride = v.swatches
  if (
    paletteOverride !== undefined &&
    (!Array.isArray(paletteOverride) || paletteOverride.length !== 5 || !paletteOverride.every(rgb))
  )
    return null
  const paper = v.paper as Paper
  const limit = size(paper)
  const keys = new Set<string>(),
    ids = new Set<string>()
  let texts = 0,
    palette = 0
  const layers: Layer[] = []
  for (const l of v.layers as unknown[]) {
    if (
      !record(l) ||
      !key(l.key) ||
      keys.has(l.key) ||
      typeof l.locked !== 'boolean' ||
      !num(l.w, 24, limit.w) ||
      !num(l.h, 24, limit.h) ||
      !num(l.x, 0, limit.w - l.w + 0.001) ||
      !num(l.y, 0, limit.h - l.h + 0.001)
    )
      return null
    keys.add(l.key)
    const rect = { key: l.key, x: l.x, y: l.y, w: l.w, h: l.h, locked: l.locked }
    if (l.kind === 'image') {
      if (
        !key(l.id) ||
        !Object.hasOwn(byId, l.id) ||
        ids.has(l.id) ||
        ids.size >= 12 ||
        !num(l.zoom, 1, 3) ||
        !num(l.fx, 0, 1) ||
        !num(l.fy, 0, 1)
      )
        return null
      ids.add(l.id)
      layers.push({ ...rect, kind: 'image', id: l.id, zoom: l.zoom, fx: l.fx, fy: l.fy })
    } else if (l.kind === 'text') {
      if (
        ++texts > 12 ||
        !short(l.text, 240) ||
        typeof l.serif !== 'boolean' ||
        typeof l.bold !== 'boolean' ||
        !rgb(l.color) ||
        !num(l.font, 12, 140) ||
        !['left', 'center', 'right'].some((a) => l.align === a)
      )
        return null
      layers.push({
        ...rect,
        kind: 'text',
        text: l.text,
        bold: l.bold,
        serif: l.serif,
        color: l.color,
        font: l.font,
        align: l.align as Note['align'],
      })
    } else if (l.kind === 'palette' && ++palette === 1) layers.push({ ...rect, kind: 'palette' })
    else return null
  }
  return {
    title: v.title,
    paper,
    layout: v.layout as Layout,
    bg: v.bg,
    layers,
    ...(paletteOverride ? { swatches: [...paletteOverride] } : {}),
  }
}
const validName = (n: unknown): n is string =>
  short(n, 80) && n.trim().length > 0 && !/[\u0000-\u001f\u007f]/u.test(n)

export function canvasVersion(input: unknown): CanvasVersion {
  if (
    !record(input) ||
    Object.keys(input).length !== 3 ||
    !validName(input.label) ||
    !num(input.at, 0, 8640000000000000) ||
    !Number.isInteger(input.at)
  )
    throw new Error('Invalid canvas version')
  const doc = parseMood(input.doc)
  if (!doc) throw new Error('Invalid version content')
  return { at: input.at, label: input.label.trim(), doc }
}
export function readShelf(raw: string | null): StudioShelf {
  if (raw === null) return { active: '', list: [] }
  const input: unknown = JSON.parse(raw)
  if (!record(input) || !Array.isArray(input.list) || typeof input.active !== 'string')
    throw new Error('shelf')
  const seen = new Set<string>()
  const list = input.list.map((i: unknown) => {
    if (!record(i) || !key(i.key) || seen.has(i.key) || !num(i.at, 0, 8640000000000000))
      throw new Error('draft')
    const doc = parseMood(i.doc)
    if (!doc) throw new Error('content')
    const project: Project = { key: i.key, at: i.at, doc }
    if (i.group !== undefined) {
      if (!key(i.group)) throw new Error('Invalid design series')
      project.group = i.group
    }
    if (i.groupName !== undefined) {
      if (!project.group || !validName(i.groupName)) throw new Error('Invalid series name')
      project.groupName = i.groupName.trim()
    }
    if (i.versions !== undefined) {
      if (!Array.isArray(i.versions) || i.versions.length > versionLimit)
        throw new Error('Invalid version list')
      project.versions = i.versions.map(canvasVersion)
    }
    seen.add(i.key)
    return project
  })
  return { active: seen.has(input.active) ? input.active : (list[0]?.key ?? ''), list }
}
export const fileData = (doc: Mood) =>
  JSON.stringify({ format: projectFormat, version: 1, doc }, null, 2)
export function readFile(raw: string) {
  try {
    const v: unknown = JSON.parse(raw)
    return record(v) && v.format === projectFormat && v.version === 1 ? parseMood(v.doc) : null
  } catch {
    return null
  }
}
export function newId() {
  return 'm' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 11)
}
export function put(shelf: StudioShelf, project: Project): StudioShelf {
  // Ordinary canvas writes and the file picker only supply key, time and document.
  // Keep per-project metadata local to this key, even when switching projects.
  const existing = shelf.list.find((p) => p.key === project.key)
  const entry = existing ? { ...existing, ...project } : project
  return {
    active: project.key,
    list: [entry, ...shelf.list.filter((p) => p.key !== project.key)],
  }
}
export type Timeline = { past: Mood[]; present: Mood; future: Mood[]; group?: string }
export const start = (present: Mood): Timeline => ({ past: [], present, future: [] })
export function apply(h: Timeline, doc: Mood, group?: string): Timeline {
  if (h.present === doc || JSON.stringify(doc) === JSON.stringify(h.present)) return h
  return {
    past: group && h.group === group ? h.past : [...h.past.slice(-49), h.present],
    present: doc,
    future: [],
    group,
  }
}
export function back(h: Timeline): Timeline {
  if (!h.past.length) return h
  return { past: h.past.slice(0, -1), present: h.past.at(-1)!, future: [h.present, ...h.future] }
}
export function forward(h: Timeline): Timeline {
  if (!h.future.length) return h
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) }
}
