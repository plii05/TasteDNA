import { byId, path, workTitle } from './gallery'
import { folioIds, readPrivateFolio, type Folio } from './folio'
import type { PersonalPhoto, ShelfData } from './photoTypes'
import { tagKeys, tagLabel, samePhoto } from './photoStyle'
import catalogue from './reference-index.json'
import type { Visual } from './reference'

const examples = [
  'n61032',
  'f12205',
  'n61021',
  'n61023',
  'a21035',
  'p11869',
  'n61005',
  'f8993',
  'a21040',
  'l13217',
  'n61169',
  'n61188',
  'p3422',
  'n61018',
  'f4397',
  'r136510',
]
export function samplePhotos(visible: (ids: string[]) => string[]): PersonalPhoto[] {
  return visible(examples)
    .slice(0, 12)
    .map((id) => {
      const art = byId[id]
      return {
        id: 'local-sample-' + id,
        at: 0,
        src: path(art),
        visual: (catalogue as Record<string, Visual>)[id],
        w: art.w,
        h: art.h,
        label: '',
        album: '',
        favorite: false,
      }
    })
}
export function photoName(photo: PersonalPhoto, zh: boolean) {
  if (photo.label) return photo.label
  if (photo.id.startsWith('local-sample-')) {
    const id = photo.id.slice('local-sample-'.length)
    if (Object.hasOwn(byId, id)) return workTitle(byId[id], zh)
  }
  return [zh ? '照片' : 'Photo', photo.id.slice(-5).toUpperCase()].join(' ')
}
export type Order = 'new' | 'early' | 'light' | 'warm'
export type Filters = { favorite: boolean; album: string; tag: string; query: string; order: Order }
export const defaults: Filters = { favorite: false, album: '', tag: '', query: '', order: 'new' }
export function matchingPhotos(photos: PersonalPhoto[], filters: Filters, zh: boolean) {
  const { favorite, album, tag, query, order } = filters
  const q = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const sorted = photos.filter((p) => {
    if ((favorite && !p.favorite) || (album && p.album !== album)) return false
    if (!tag && !q.length) return true
    const keys = tagKeys(p)
    if (tag && !keys.includes(tag)) return false
    const words = [
      photoName(p, zh),
      p.album,
      ...keys.flatMap((k) => [tagLabel(k, true), tagLabel(k, false)]),
      ...p.visual.palette.map((c) => c.hex),
    ]
      .join(' ')
      .toLowerCase()
    return q.every((term) => words.includes(term))
  })
  return sorted.sort((a, b) =>
    order === 'early'
      ? a.at - b.at
      : order === 'warm'
        ? b.visual.raw[1] - a.visual.raw[1]
        : order === 'light'
          ? b.visual.raw[2] - a.visual.raw[2]
          : b.at - a.at,
  )
}
export function bulkEdit(
  data: ShelfData,
  ids: string[],
  patch: Partial<Pick<PersonalPhoto, 'favorite' | 'label' | 'album'>>,
): ShelfData {
  const selected = new Set(ids)
  return { ...data, photos: data.photos.map((p) => (selected.has(p.id) ? { ...p, ...patch } : p)) }
}
export function affectedShows(data: ShelfData, ids: string[]) {
  const local = new Set(data.photos.map((p) => p.id))
  const selected = new Set(ids.filter((id) => local.has(id)))
  return data.shows.filter((s) => folioIds(s.value).some((id) => selected.has(id)))
}
export function removePhotos(data: ShelfData, ids: string[]): ShelfData {
  const selected = new Set(ids),
    affected = new Set(affectedShows(data, ids))
  return {
    ...data,
    photos: data.photos.filter((p) => !selected.has(p.id)),
    shows: data.shows.filter((s) => !affected.has(s)),
  }
}
export function saveShow(data: ShelfData, raw: Folio, id: string, at: number): ShelfData {
  const value = readPrivateFolio(raw, new Set(data.photos.map((p) => p.id)))
  return { ...data, shows: [{ id, value, at }, ...data.shows.filter((s) => s.id !== id)] }
}
export function isDuplicate(photos: PersonalPhoto[], candidate: PersonalPhoto) {
  return photos.some((p) => samePhoto(p, candidate))
}
export function toggleOne(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((k) => k !== id) : [...ids, id]
}
export function flagRest(group: PersonalPhoto[], keep: string, protectedIds: Set<string>) {
  if (!group.some((p) => p.id === keep)) return []
  return group
    .filter((p) => p.id !== keep && !p.favorite && !protectedIds.has(p.id))
    .map((p) => p.id)
}
