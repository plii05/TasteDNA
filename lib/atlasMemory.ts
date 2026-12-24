import { byId } from './gallery'
import type { Art } from './engine'

// Browser-only travel history for this map. Shared artwork ids only, no
// searches, personal images, profile values or event timestamps.
export const mapStorage = 'tastedna.map.v1'
export type AtlasMemory = { visits: string[]; route: string[]; seed?: string; variant: number }
export const blankAtlas = (): AtlasMemory => ({ visits: [], route: [], variant: 0 })
const known = (id: unknown): id is string => typeof id === 'string' && Object.hasOwn(byId, id)
export function readAtlas(raw: string | null): AtlasMemory {
  if (!raw || raw.length > 64000) return blankAtlas()
  try {
    const value = JSON.parse(raw)
    const list = (a: unknown, count: number) =>
      Array.isArray(a) && a.length <= count ? [...new Set(a.filter(known))] : []
    const route = list(value.route, 4)
    const seed = known(value.seed) && !route.includes(value.seed) ? value.seed : undefined
    return {
      visits: list(value.visits, Object.keys(byId).length),
      route,
      seed,
      variant:
        Number.isSafeInteger(value.variant) && value.variant >= 0 ? value.variant % 1000000 : 0,
    }
  } catch {
    return blankAtlas()
  }
}
export function markVisit(old: AtlasMemory, id: string): AtlasMemory {
  if (!known(id) || old.visits.includes(id)) return old
  return { ...old, visits: [...old.visits, id] }
}
export function resumeRoute(old: AtlasMemory, items: Art[]) {
  const allowed = new Set(items.map((x) => x.id))
  const route = old.route.filter((id) => allowed.has(id)).map((id) => byId[id])
  return { route, seed: old.seed && allowed.has(old.seed) ? byId[old.seed] : undefined }
}
