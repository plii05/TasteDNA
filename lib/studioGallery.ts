// Keep the quiz, social IDs, search benchmarks and the pgvector catalog unchanged.
import * as gallery from './gallery'
import type { Art } from './engine'
import catalog from './studioAssets.json'
export { axes, label, category, categories, vectors } from './gallery'
type Extension = Art & {
  zh: string
  tags: string[]
  layout: number[]
  reviewer: string
  source: string
  license: string
}
export const additions = catalog as Extension[]
const extra = new Map(additions.map((a) => [a.id, a]))
export const extension = (id: string) => extra.get(id)
export const all: Art[] = [...gallery.all, ...additions]
export const byId: Record<string, Art> = Object.fromEntries(all.map((a) => [a.id, a]))
export function path(a: Art, small = false) {
  if (!extension(a.id)) return gallery.path(a)
  const offline = (globalThis as typeof globalThis & { tasteImages?: Record<string, string> })
    .tasteImages
  return offline?.[a.id] ?? 'studio/' + a.id + (small ? '-sm' : '') + '.webp'
}
export const tags = (a: Art) => extension(a.id)?.tags ?? gallery.tags(a)
export const workTitle = (a: Art, zh: boolean) =>
  zh && extension(a.id) ? extension(a.id)!.zh : gallery.workTitle(a, zh)
export const desc = (a: Art, zh: boolean) =>
  [workTitle(a, zh), ...tags(a).map((t) => gallery.label(t, zh))].join(' · ')
export function studioPool(hidden: string[], muted: string[]) {
  const blocked = new Set(hidden),
    unwanted = new Set(muted)
  return all.filter((a) => !blocked.has(a.id) && !tags(a).some((t) => unwanted.has(t)))
}
