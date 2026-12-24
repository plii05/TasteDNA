import { normalizeHex, oklab } from './colorMatch'
import type { PersonalPhoto } from './photoTypes'
import { traits, type Visual } from './reference'
import catalogue from './reference-index.json'

export type SignalTone = { hex: string; share: number; ids: string[] }
export type InsightSignals = {
  count: number
  palette: SignalTone[]
  axes: number[]
  formats: { portrait: string[]; landscape: string[]; square: string[] }
  light: number[]
  symmetry: string[]
  detail: string[]
}

const library: Visual[] = Object.values(catalogue)
const order = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1)

// Percentiles allow half a rank for ties. Sum integer half-ranks to round
// only once, including when the mean lies exactly between two percentiles.
function meanAxes(rows: number[][]) {
  const scale = 2 * library.length
  return Array.from({ length: 5 }, (_, i) => {
    if (!rows.length) return 0
    const units = rows.reduce((sum, row) => sum + Math.round(row[i] * scale), 0)
    return Math.round((100 * units) / (scale * rows.length))
  })
}

/** Mean catalogue percentiles for saturation, warmth, light, detail and symmetry. */
export function visualAxes(items: Visual[]) {
  return meanAxes(items.map((item) => traits(item, library)))
}

/** Largest remainders keep displayed percentages in sync with the full palette. */
export function shares(palette: { share: number }[]) {
  const mass = palette.map(({ share }) => (Number.isFinite(share) && share > 0 ? share : 0))
  const total = mass.reduce((a, b) => a + b, 0)
  if (!total) return mass
  const exact = mass.map((n) => (100 * n) / total)
  const rounded = exact.map(Math.floor)
  const left = 100 - rounded.reduce((a, b) => a + b, 0)
  const order = exact
    .map((n, i) => ({ i, fraction: n - rounded[i] }))
    .sort((a, b) => b.fraction - a.fraction || a.i - b.i)
  for (const { i } of order.slice(0, left)) rounded[i]++
  return rounded
}

type Sample = { id: string; hex: string; lab: number[]; weight: number }
const gap = (a: number[], b: number[]) =>
  (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
const closeTone = 0.065 ** 2

function samples(photos: PersonalPhoto[]) {
  const points: Sample[] = []
  for (const { id, visual } of photos) {
    const colors = visual.palette.filter(
      (c) => c.weight > 0 && Number.isFinite(c.weight) && normalizeHex(c.hex),
    )
    const total = colors.reduce((sum, c) => sum + c.weight, 0)
    for (const color of colors) {
      const hex = normalizeHex(color.hex)
      points.push({ id, hex, lab: oklab(hex), weight: color.weight / total })
    }
  }
  return points.sort((a, b) => b.weight - a.weight || order(a.hex, b.hex) || order(a.id, b.id))
}

// The observed chip closest to the weighted centroid minimises the group's
// total squared distance in OKLab. Reuse its actual sRGB swatch for display.
function representative(group: Sample[]) {
  const center = [0, 0, 0]
  let mass = 0
  for (const point of group) {
    mass += point.weight
    for (let i = 0; i < 3; i++) center[i] += point.lab[i] * point.weight
  }
  const lab = center.map((n) => n / mass)
  return group.reduce((best, p) => (gap(p.lab, lab) < gap(best.lab, lab) ? p : best))
}

function fit(points: Sample[]) {
  const seeds = [points[0]]
  // Start each additional group where it could resolve the most error.
  while (seeds.length < 5) {
    let next: Sample | undefined
    let score = 0
    for (const point of points) {
      const d = Math.min(...seeds.map((seed) => gap(seed.lab, point.lab)))
      if (d > closeTone && d * point.weight > score) {
        score = d * point.weight
        next = point
      }
    }
    if (!next) break
    seeds.push(next)
  }

  // At most 120 photos × five chips. Cap the iterations to keep filtering
  // responsive. Distinct observed centres each own at least their seed chip.
  let centers = seeds
  for (let i = 0; ; i++) {
    const groups = centers.map((): Sample[] => [])
    for (const point of points) {
      let best = 0
      for (let j = 1; j < centers.length; j++) {
        if (gap(point.lab, centers[j].lab) < gap(point.lab, centers[best].lab)) best = j
      }
      groups[best].push(point)
    }
    const next = groups.map(representative)
    const distinct = next.filter(
      (p, j) => !next.slice(0, j).some((q) => gap(p.lab, q.lab) <= closeTone),
    )
    if (
      distinct.length === centers.length &&
      (i >= 10 || distinct.every((p, j) => p === centers[j]))
    )
      return groups
    centers = distinct
  }
}

function palette(photos: PersonalPhoto[]): SignalTone[] {
  const points = samples(photos)
  if (!points.length) return []
  const total = points.reduce((s, p) => s + p.weight, 0)
  return fit(points)
    .map((group) => {
      const amounts = new Map<string, number>()
      let mass = 0
      for (const { id, weight } of group) {
        amounts.set(id, (amounts.get(id) ?? 0) + weight)
        mass += weight
      }
      const ids = [...amounts].sort(([a, x], [b, y]) => y - x || order(a, b)).map(([id]) => id)
      return { hex: representative(group).hex, share: mass / total, ids }
    })
    .sort((a, b) => b.share - a.share || order(a.hex, b.hex))
}

export function signals(photos: PersonalPhoto[]): InsightSignals {
  const rows = photos.map((p) => traits(p.visual, library))
  const formats: InsightSignals['formats'] = { portrait: [], landscape: [], square: [] }
  const light = Array<number>(16).fill(0)
  const symmetry: string[] = [],
    detail: string[] = []
  photos.forEach(({ id, w, h, visual }, i) => {
    // Treat a 5% tolerance the same after a 90-degree rotation.
    const square = Math.min(w, h) * 100 >= Math.max(w, h) * 95
    formats[square ? 'square' : w > h ? 'landscape' : 'portrait'].push(id)
    if (rows[i][4] >= 0.75) symmetry.push(id)
    if (rows[i][3] >= 0.75) detail.push(id)
    // The 4×4 grid is row-major and already centred on each image's mean.
    for (let j = 0; j < 16; j++) light[j] += visual.layout[j] / photos.length
  })
  return {
    count: photos.length,
    palette: palette(photos),
    axes: meanAxes(rows),
    formats,
    light,
    symmetry,
    detail,
  }
}
