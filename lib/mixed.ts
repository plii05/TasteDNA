import { visualRepeats } from './photoStyle'
import type { Art } from './engine'
import { byId, path, workTitle } from './gallery'
import type { PersonalPhoto } from './photoTypes'
import { folioIds, trimDesign, type Folio, type CollectionIndex, readPrivateFolio } from './folio'
import { visualRank, type Mode, type Visual } from './reference'
import reference from './reference-index.json'

const samplePrefix = 'local-sample-'
export const isLocal = (id: string) => id.startsWith('local-')
export const sourceId = (id: string) =>
  id.startsWith(samplePrefix) ? id.slice(samplePrefix.length) : ''
export function privatePlates(
  photos: PersonalPhoto[],
  zh: boolean,
  guest: boolean,
  index: CollectionIndex,
) {
  const plates = new Map<string, Art>()
  for (const photo of photos) {
    if (!isLocal(photo.id)) continue
    const sampleId = sourceId(photo.id)
    const original = guest && sampleId && index.visible([sampleId])[0] ? byId[sampleId] : undefined
    if (guest) {
      if (original && photo.src === path(original))
        plates.set(photo.id, {
          ...original,
          id: photo.id,
          title: workTitle(original, zh),
          url: photo.src,
        })
    } else if (!sampleId && photo.src.startsWith('data:image/jpeg;base64,')) {
      // Never pass the user's photo title, file or album name to a poster.
      plates.set(photo.id, {
        id: photo.id,
        title: zh ? '个人照片' : 'Personal photo',
        credit: zh ? '个人图库' : 'My library',
        cat: 'photo',
        url: photo.src,
        w: photo.w,
        h: photo.h,
        palette: photo.visual.palette.map((c) => c.hex),
        v: [],
      })
    }
  }
  return plates
}

// Rank against the unchanged gallery once per image and mode. Filtering after
// ranking keeps the reference scale stable, even with a small eligible pool.
const orders = new WeakMap<Visual, Partial<Record<Mode, string[]>>>()
function ranking(visual: Visual, mode: Mode) {
  const slots = orders.get(visual) ?? {}
  if (!slots[mode]) {
    slots[mode] = visualRank(visual, reference, mode)
    orders.set(visual, slots)
  }
  return slots[mode]!
}
export function catalogueIds(index: CollectionIndex, photoIds: string[]) {
  const blocked = new Set(photoIds.map(sourceId))
  return index.visible(index.groups.catalog).filter((id) => !blocked.has(id))
}
export function recommendations(photos: PersonalPhoto[], pool: string[], mode: Mode) {
  const eligible = new Set(pool)
  const seen = new Set<string>()
  const lists = photos.map((photo) =>
    ranking(photo.visual, mode).filter((key) => eligible.has(key)),
  )
  for (let i = 0; i < eligible.size; i++) {
    for (const list of lists) if (list[i]) seen.add(list[i])
  }
  return Array.from(seen)
}

export function mix(photos: PersonalPhoto[], pool: string[], mode: Mode, excluded: string[] = []) {
  if (!photos.length) return []
  const reserved = new Set(photos.map((photo) => sourceId(photo.id)))
  const allowed = new Set(pool.filter((id) => !reserved.has(id)))
  const repeats = visualRepeats(photos)
  const checked = new Map<string, boolean>()
  const fresh = (id: string) => {
    if (!checked.has(id)) {
      const { w, h } = byId[id]
      checked.set(id, !repeats({ w, h, visual: (reference as Record<string, Visual>)[id] }))
    }
    return checked.get(id)
  }
  const cap = Math.min(18 - photos.length, allowed.size, Math.max(photos.length, 2))
  const skip = new Set(excluded)
  const selected = new Set<string>()
  const picked = photos.map((p) => [p.id])
  for (let n = 0; n < cap; n++) {
    const i = Math.floor((n * photos.length) / cap)
    // Large selections have fewer open slots than anchors. Rank only images
    // that have a slot and skip disallowed works before proposing a pair.
    const choices = ranking(photos[i].visual, mode)
    const available = (id: string) => allowed.has(id) && !selected.has(id) && fresh(id)
    const next = choices.find((id) => available(id) && !skip.has(id)) ?? choices.find(available)
    if (next) {
      picked[i].push(next)
      selected.add(next)
    }
  }
  return picked.flat()
}
const chapterName = (i: number, zh: boolean) =>
  zh ? ['初见', '对望', '余韵'][i] : ['First light', 'In dialogue', 'Afterglow'][i]

export function composeMix(ids: string[], zh: boolean, base?: Folio, keepLengths = false): Folio {
  const n = ids.length
  const prior = base?.sections ?? []
  const fixed = keepLengths && base && folioIds(base).length === n
  const count = fixed ? prior.length : Math.max(1, Math.ceil(n / 6))
  let pos = 0
  const sections = Array.from({ length: count }, (_, i) => {
    const title = prior[i]?.title ?? chapterName(i, zh)
    const end = fixed ? pos + prior[i].ids.length : Math.ceil(((i + 1) * n) / count)
    const part = ids.slice(pos, end)
    pos = end
    return { title, ids: part }
  })
  return trimDesign({
    title: zh ? '画面之间' : 'Between frames',
    layout: 'mosaic',
    paper: 'sand',
    coverStyle: 'inset',
    ...base,
    name: '',
    bio: '',
    sections,
    cover: base?.cover && ids.includes(base.cover) ? base.cover : ids.find(isLocal),
  })
}
export function filteredMix(
  value: Folio,
  privateIds: ReadonlySet<string>,
  catalogue: string[],
): Folio {
  const allowed = new Set(catalogue)
  const sections = value.sections
    .map((s) => ({ ...s, ids: s.ids.filter((key) => privateIds.has(key) || allowed.has(key)) }))
    .filter((s) => s.ids.length)
  const clean = trimDesign({ ...value, name: '', bio: '', sections })
  if (!clean.cover) clean.cover = folioIds(clean).find(isLocal)
  return clean
}
export function validatedMix(value: Folio, privateIds: ReadonlySet<string>, catalogue: string[]) {
  const filtered = filteredMix(value, privateIds, catalogue)
  if (folioIds(filtered).length !== folioIds(value).length) return
  try {
    return readPrivateFolio(
      {
        ...value,
        title: value.title.trim(),
        sections: value.sections.map((s) => ({ ...s, title: s.title.trim() })),
      },
      privateIds,
    )
  } catch {
    return
  }
}

export function moveMixed(ids: string[], from: number, to: number) {
  if (!ids[from] || !ids[to] || to === from) return ids
  const next = [...ids]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}
