import type { Board } from '../app/Boards'
import type { Art, Cat, Vote } from './engine'
import { all, byId, category, chosen, desc, details } from './gallery'
import { eligible } from './recipes'
import { matchColor } from './colorMatch'
import { cleanBoardText } from './boards'
import { bookText, newBook } from './book'
import { edits } from './edits'

export const wallLimit = 6
export const wallLayouts = ['editorial', 'grid', 'waterfall'] as const
export type WallLayout = (typeof wallLayouts)[number]
export type WallDraft = { title: string; ids: string[]; layout: WallLayout }
export type Experience = 'curate' | 'walk'

export function spaceIndex(data: {
  boards: Board[]
  shortlist: string[]
  opened: string[]
  votes: Vote[]
  hidden: string[]
  muted: string[]
}) {
  const { boards, shortlist, opened, votes, hidden, muted } = data
  const catalog = eligible(all, hidden, muted)
  const allowed = new Set(catalog.map((a) => a.id))
  const visible = (ids: string[]) => [...new Set(ids)].filter((id) => allowed.has(id))
  const saved = visible(boards.find((b) => b.id === 'main')?.ids ?? [])
  const selected = visible(chosen(votes))
  const shelf = visible(shortlist)
  const projects = boards
    .filter((b) => b.id !== 'main')
    .map((b) => ({ ...b, ids: visible(b.ids) }))
    .reverse()
  const recent = visible(opened.slice().reverse())
  const walls = projects.filter((b) => /^wall-\d+$/.test(b.id) && b.ids.length)
  const works = visible([...saved, ...selected, ...shelf, ...projects.flatMap((b) => b.ids)])
  const groups = {
    works,
    saved,
    selected,
    shelf,
    projects: visible(projects.flatMap((b) => b.ids)),
    recent,
    catalog: catalog.map((a) => a.id),
  }
  return { groups, projects, walls, visible }
}

export type SourceKey = keyof ReturnType<typeof spaceIndex>['groups']

export function findWorks(ids: string[], cat: Cat | '', query: string, ink: string) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const candidates = ids
    .map((id) => byId[id])
    .filter((art) => {
      if (!art || (cat && cat !== art.cat)) return false
      if (!terms.length) return true
      const d = details[art.id]
      const label = [
        desc(art, true),
        desc(art, false),
        art.credit,
        d?.author,
        category(art.cat, true),
        category(art.cat, false),
        art.id,
      ]
        .join(' ')
        .toLowerCase()
      return terms.every((word) => label.includes(word))
    })
  return matchColor(candidates, ink)
}

export function defaultWall(index: ReturnType<typeof spaceIndex>, zh: boolean, id?: string) {
  const active =
    id === 'auto' ? undefined : (index.walls.find((b) => b.id === id) ?? index.walls[0])
  if (active)
    return {
      id: active.id,
      title: active.name,
      ids: active.ids.slice(0, wallLimit),
      layout: wallLayouts.find((l) => l === active.template) ?? 'editorial',
      example: false,
    }
  const { works, catalog } = index.groups
  if (!works.length) {
    // Keep each edition's sequence intact, including repeated categories.
    const bloom = edits.find((edition) => edition.slug === 'bloom')
    const complete = (edition: (typeof edits)[number]) =>
      edition.ids.length === wallLimit && index.visible(edition.ids).length === wallLimit
    const sample = bloom && complete(bloom) ? bloom : edits.find(complete)
    return {
      id: 'auto',
      title: sample ? (zh ? sample.zh : sample.en) : zh ? '图库选集' : 'Gallery selection',
      ids: (sample?.ids ?? catalog).slice(0, wallLimit),
      layout: 'editorial' as const,
      example: true,
    }
  }
  // Give each represented category a place before repeating one.
  const seen = new Set<Cat>()
  const varied = works.filter((id) => {
    const c = byId[id].cat
    if (seen.has(c)) return false
    seen.add(c)
    return true
  })
  return {
    id: 'auto',
    title: zh ? '我眼中的日常' : 'My everyday',
    ids: [...new Set([...varied, ...works])].slice(0, wallLimit),
    layout: 'editorial' as const,
    example: false,
  }
}

export function placeWork(ids: string[], id: string, at?: number) {
  if (!Object.hasOwn(byId, id)) return ids
  if (at === undefined)
    return ids.includes(id)
      ? ids.filter((i) => i !== id)
      : ids.length < wallLimit
        ? [...ids, id]
        : ids
  if (!Number.isInteger(at) || at < 0 || at >= ids.length || !ids.includes(id)) return ids
  const copy = ids.filter((i) => i !== id)
  copy.splice(at, 0, id)
  return copy
}

export function projectName(value: string, fallback: string, boards: Board[]) {
  const name = cleanBoardText(value.slice(0, 54)).trim() || fallback
  const existing = new Set(['我的收藏', 'saved', ...boards.map((b) => b.name.toLowerCase())])
  let result = name
  for (let i = 2; existing.has(result.toLowerCase()); i++) result = name + ' ' + i
  return result
}

// Walls are versioned project boards. They travel with normal backups and never
// overwrite user-owned boards or vote data, including when a title is reused.
export function wallBoard(
  draft: WallDraft,
  boards: Board[],
  zh: boolean,
  now: number,
): Board | null {
  const ids = [...new Set(draft.ids)].filter((id) => Object.hasOwn(byId, id)).slice(0, wallLimit)
  if (!ids.length) return null
  while (boards.some((b) => b.id === 'wall-' + now)) now++
  return {
    id: 'wall-' + now,
    name: projectName(draft.title, zh ? '个人展墙' : 'My wall', boards),
    ids,
    template: draft.layout,
    projectOnly: true,
  }
}

export function exhibitBook(ids: string[], title: string, intro: string) {
  const book = newBook(title, ids)
  return { ...book, intro: bookText(intro, 240) }
}

export function workPair(works: Art[]) {
  if (works.length < 2) return works.map((a) => a.id)
  return [works[0].id, works[works.length - 1].id]
}
