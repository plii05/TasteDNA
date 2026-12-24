import layout from './atlas-data.json'
import type { Art } from './engine'
import { label } from './gallery'

type Point = { x: number; y: number }
const limit = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value))
const images: Record<string, Point & { group: number }> = layout.images
const words: Record<number, string[]> = layout.groups
const bridges: Record<string, number[]> = layout.bridges
export const BRIDGE = -2
export const bridge = (art: Art) => bridges[art.id]
export const region = (art: Art) => (bridge(art) ? BRIDGE : atlasPoint(art).group)

export function atlasPoint(art: Art) {
  return images[art.id] ?? { x: 0.5, y: 0.5, group: -1 }
}
export function groupName(id: number, zh: boolean) {
  if (id === BRIDGE) return zh ? '风格过渡' : 'Between styles'
  return words[id]?.map((word) => label(word, zh)).join(' · ') ?? (zh ? '未分组' : 'Unclustered')
}

export type Scope = 'all' | 'liked' | 'fresh'
export function atlasStats(items: Art[], likes: string[], seen: string[]) {
  const liked = new Set(likes)
  const visited = new Set([...seen, ...likes])
  const pools = {
    all: items,
    liked: items.filter((a) => liked.has(a.id)),
    fresh: items.filter((a) => !visited.has(a.id)),
  }
  const byGroup = new Map<number, { id: number; all: Art[]; liked: Art[]; fresh: Art[] }>()
  for (const item of items) {
    const id = region(item)
    const box = byGroup.get(id) ?? { id, all: [], liked: [], fresh: [] }
    box.all.push(item)
    if (liked.has(item.id)) box.liked.push(item)
    if (!visited.has(item.id)) box.fresh.push(item)
    byGroup.set(id, box)
  }
  const order = (k: number) => (k < 0 ? Number.MAX_SAFE_INTEGER + k : k)
  const groups = Array.from(byGroup.values()).sort((a, b) => order(a.id) - order(b.id))
  const clusters = groups.filter((g) => g.id >= 0)
  const peak = Math.max(0, ...clusters.map((g) => g.liked.length))
  const favorites = clusters.filter((g) => peak > 0 && g.liked.length === peak)
  const unexplored = clusters.filter((g) => g.fresh.length === g.all.length)
  return { pools, groups, favorites, unexplored, liked, visited }
}

// Minimum-cost matching of image anchors to distinct cells (rectangular Hungarian algorithm).
// The sum of squared distances is minimized rather than letting the last images drift out.
function assign(points: Point[], cells: Point[]) {
  const n = points.length,
    m = cells.length
  const costs = points.map((p) => cells.map((q) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2))
  const owners = new Int32Array(m + 1),
    prev = new Int32Array(m + 1)
  const u = new Float64Array(n + 1),
    v = new Float64Array(m + 1)
  for (let row = 1; row <= n; row++) {
    const seen = new Uint8Array(m + 1),
      slack = new Float64Array(m + 1).fill(Infinity)
    owners[0] = row
    let j = 0
    do {
      seen[j] = 1
      const i = owners[j]
      let delta = Infinity,
        next = 0
      for (let k = 1; k <= m; k++) {
        if (seen[k]) continue
        const reduced = costs[i - 1][k - 1] - u[i] - v[k]
        if (reduced < slack[k]) {
          slack[k] = reduced
          prev[k] = j
        }
        if (slack[k] < delta) {
          delta = slack[k]
          next = k
        }
      }
      for (let k = 0; k <= m; k++) {
        if (seen[k]) {
          u[owners[k]] += delta
          v[k] -= delta
        } else slack[k] -= delta
      }
      j = next
    } while (owners[j])
    while (j) {
      const k = prev[j]
      owners[j] = owners[k]
      j = k
    }
  }
  const result: Point[] = []
  for (let j = 1; j <= m; j++) if (owners[j]) result[owners[j] - 1] = cells[j - 1]
  return result
}

export function place(items: Art[], w: number, h: number, spatial = true) {
  if (!items.length || w <= 0 || h <= 0) return []
  const ideal = Math.min(102, Math.sqrt((w * h) / Math.max(1, items.length * 1.8)))
  const cols = Math.max(1, Math.ceil(w / ideal)),
    rows = Math.max(1, Math.ceil(h / ideal))
  const dx = w / cols,
    dy = h / rows
  const cells = Array.from({ length: cols * rows }, (_, i) => ({
    x: ((i % cols) + 0.5) * dx,
    y: (Math.floor(i / cols) + 0.5) * dy,
  }))
  // Fit a filtered cluster to the panel. Do not stretch an absolute warmth or light scale.
  const xs = items.map((item) => atlasPoint(item).x)
  const ys = items.map((item) => atlasPoint(item).y)
  const axis = (values: number[]) => {
    const lo = Math.min(...values),
      hi = Math.max(...values)
    return (v: number) => (hi === lo ? 0.5 : 0.065 + (0.87 * (v - lo)) / (hi - lo))
  }
  const xScale = axis(xs),
    yScale = axis(ys)
  const anchors = items.map((item, i) => ({
    x: (spatial ? xScale(xs[i]) : limit(item.v[1], 0, 1)) * w,
    y: (spatial ? yScale(ys[i]) : 1 - limit(item.v[2], 0, 1)) * h,
  }))
  const positions = assign(anchors, cells)
  return items.map((art, i) => {
    const { x, y } = positions[i],
      a = anchors[i]
    const ratio = limit(art.w / art.h, 0.78, 1.26)
    const width = Math.min(dx, dy * ratio) * 0.82
    return {
      art,
      width,
      height: width / ratio,
      x: x + limit(a.x - x, -0.04 * dx, 0.04 * dx),
      y: y + limit(a.y - y, -0.04 * dy, 0.04 * dy),
    }
  })
}
