import { byId } from './gallery'
import {
  center,
  scenes,
  faces,
  compositions,
  spaces,
  bodySerif,
  titleSerif,
  type Kit,
  type Caption,
  type Focus,
  type Scene,
} from './brandTypes'
import { readable } from './brandEngine'
import type { Mood } from './moodTypes'
import { parseMood } from './moodProject'

export const brandKey = 'tastedna.brand-kits.v1'
export const kitLimit = 12
export type Project = {
  kit: Kit
  copy: Caption
  ids: string[]
  scene: Scene
  focus: Record<Scene, Focus>
}
export type Saved = { id: string; project: Project }
export type Shelf = { active: string; items: Saved[] }
export const blankShelf = (): Shelf => ({ active: '', items: [] })
export const defaultFocus = (): Record<Scene, Focus> => ({
  wallpaper: { ...center },
  social: { ...center },
  poster: { ...center },
  portfolio: { ...center },
})
export const validColor = (v: unknown): v is string =>
  typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v)
const str = (v: unknown, n: number) =>
  typeof v === 'string' && v.length <= n && !/[\u0000-\u001f\u007f]/u.test(v)
const inside = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
function keys(d: unknown, fields: string[]): d is Record<string, unknown> {
  return (
    !!d &&
    typeof d === 'object' &&
    !Array.isArray(d) &&
    Object.keys(d).length === fields.length &&
    fields.every((k) => Object.hasOwn(d, k))
  )
}
function fail(): never {
  throw new Error('Invalid visual identity file')
}
function parseProject(value: unknown): Project {
  if (!keys(value, ['kit', 'copy', 'ids', 'scene', 'focus'])) return fail()
  const { kit, copy, ids, scene, focus } = value
  if (
    !keys(kit, ['name', 'colors', 'face', 'composition', 'space', 'align']) ||
    !str(kit.name, 40) ||
    !(kit.name as string).trim() ||
    !Array.isArray(kit.colors) ||
    kit.colors.length !== 5 ||
    !kit.colors.every(validColor) ||
    !faces.some((x) => x === kit.face) ||
    !compositions.some((x) => x === kit.composition) ||
    !spaces.some((x) => x === kit.space) ||
    !['left', 'center'].some((x) => x === kit.align)
  )
    return fail()
  if (
    !keys(copy, ['title', 'subtitle', 'author']) ||
    !str(copy.title, 48) ||
    !str(copy.subtitle, 80) ||
    !str(copy.author, 32)
  )
    return fail()
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 4 ||
    ids.some((id) => typeof id !== 'string' || !Object.hasOwn(byId, id)) ||
    new Set(ids).size !== ids.length ||
    !scenes.some((x) => x === scene) ||
    !keys(focus, [...scenes])
  )
    return fail()
  for (const s of scenes) {
    const f = focus[s]
    if (
      !keys(f, ['x', 'y', 'zoom']) ||
      !inside(f.x, 0, 100) ||
      !inside(f.y, 0, 100) ||
      !inside(f.zoom, 1, 2.5)
    )
      return fail()
  }
  return value as Project
}
export function readBrand(raw: string | null): Shelf {
  if (raw === null) return blankShelf()
  if (raw.length > 96000) return fail()
  const shelf: unknown = JSON.parse(raw)
  if (
    !keys(shelf, ['active', 'items']) ||
    typeof shelf.active !== 'string' ||
    !Array.isArray(shelf.items) ||
    shelf.items.length > kitLimit
  )
    return fail()
  const seen = new Set<string>()
  const items = shelf.items.map((row: unknown) => {
    if (
      !keys(row, ['id', 'project']) ||
      typeof row.id !== 'string' ||
      !/^[a-z0-9_-]{1,60}$/i.test(row.id) ||
      seen.has(row.id)
    )
      return fail()
    seen.add(row.id)
    return { id: row.id, project: parseProject(row.project) }
  })
  if (items.length ? !seen.has(shelf.active) : shelf.active !== '') return fail()
  return { active: shelf.active, items }
}
export function addBrand(shelf: Shelf, id: string, project: Project): Shelf {
  if (!id || (shelf.items.length >= kitLimit && !shelf.items.some((i) => i.id === id)))
    return fail()
  return readBrand(
    JSON.stringify({
      active: id,
      items: [{ id, project }, ...shelf.items.filter((i) => i.id !== id)],
    }),
  )
}
export function removeBrand(shelf: Shelf, id: string): Shelf {
  const items = shelf.items.filter((i) => i.id !== id)
  return { items, active: shelf.active === id ? (items[0]?.id ?? '') : shelf.active }
}
const format = 'TasteDNA/visual-identity'
export const packBrand = (project: Project) =>
  JSON.stringify({ format, version: 1, project: parseProject(project) }, null, 2)
export function unpackBrand(raw: string): Project {
  if (raw.length > 16000) return fail()
  const file: unknown = JSON.parse(raw)
  if (!keys(file, ['format', 'version', 'project']) || file.format !== format || file.version !== 1)
    return fail()
  return parseProject(file.project)
}
export function brandMood(doc: Mood, kit: Kit): Mood {
  if (doc.layers.some((l) => l.locked)) throw new Error('Locked layer')
  const [bg, ink] = kit.colors
  const layers = doc.layers.map((l) =>
    l.kind === 'text'
      ? {
          ...l,
          color: readable(ink, bg),
          serif: l.key === 'headline' ? titleSerif(kit) : bodySerif(kit),
          align: kit.align,
        }
      : l,
  )
  const next = { ...doc, bg, swatches: [...kit.colors], layers }
  if (!parseMood(next)) return fail()
  return next
}
export function folioTheme(kit: Kit) {
  const [paper, requested, , secondary] = kit.colors
  const ink = readable(requested, paper)
  return { paper, ink, muted: ink, line: secondary }
}
