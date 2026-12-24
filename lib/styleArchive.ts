import type { InsightSignals } from './insightSignals'
import type { Scope } from './photoInsights'

export const styleLimit = 36
type StyleStats = {
  count: number
  palette: { hex: string; share: number; count: number }[]
  axes: number[]
  formats: { landscape: number; portrait: number; square: number }
  light: number[]
  symmetry: number
  detail: number
}
export type StyleRecord = {
  id: string
  at: number
  title: string
  scope: Scope
  stats: StyleStats
  plan?: { axis: number; done: number[] }
}

const scopes: Scope[] = ['all', 'likes', 'album', 'picked', 'cooler', 'warmer']

// Store measurements only. Names, captions, keywords and exercises are rendered
// in the active language. The selected photos can subsequently be removed.
function aggregate(s: InsightSignals): StyleStats {
  return {
    count: s.count,
    palette: s.palette.map(({ hex, share, ids }) => ({ hex, share, count: ids.length })),
    axes: s.axes.slice(),
    formats: {
      landscape: s.formats.landscape.length,
      portrait: s.formats.portrait.length,
      square: s.formats.square.length,
    },
    light: s.light.slice(),
    symmetry: s.symmetry.length,
    detail: s.detail.length,
  }
}

export function snapshot(
  s: InsightSignals,
  scope: Scope,
  title: string,
  at: number,
  id: string,
): StyleRecord {
  return readRecord({ id, at, title: title.trim(), scope, stats: aggregate(s) })
}

// Only for statistical displays. Counts give the same framing and color
// evidence as the saved selection but cannot be used for photo drill-down.
export function asSignals({ stats }: StyleRecord): InsightSignals {
  const slots = (n: number): string[] => Array(n).fill('')
  return {
    count: stats.count,
    axes: stats.axes.slice(),
    palette: stats.palette.map(({ hex, share, count }) => ({ hex, share, ids: slots(count) })),
    formats: {
      landscape: slots(stats.formats.landscape),
      portrait: slots(stats.formats.portrait),
      square: slots(stats.formats.square),
    },
    light: stats.light.slice(),
    symmetry: slots(stats.symmetry),
    detail: slots(stats.detail),
  }
}

// Summing the light map in a different photo order can leave tiny rounding
// differences. Identical aggregate results do not establish photo identity.
export function sameSelection({ stats: a }: StyleRecord, signals: InsightSignals): boolean {
  const b = aggregate(signals)
  return (
    a.count === b.count &&
    a.detail === b.detail &&
    a.symmetry === b.symmetry &&
    a.formats.landscape === b.formats.landscape &&
    a.formats.portrait === b.formats.portrait &&
    a.formats.square === b.formats.square &&
    a.axes.every((v, i) => v === b.axes[i]) &&
    a.light.every((v, i) => Math.abs(v - b.light[i]) < 1e-12) &&
    a.palette.length === b.palette.length &&
    a.palette.every(
      ({ hex, count, share }, i) =>
        b.palette[i].hex === hex &&
        b.palette[i].count === count &&
        Math.abs(b.palette[i].share - share) < 1e-12,
    )
  )
}

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid style archive')
}
function fields(value: unknown, required: string[], optional?: string) {
  check(value && typeof value === 'object' && !Array.isArray(value))
  check(required.every((k) => Object.hasOwn(value, k)))
  check(Object.keys(value).every((k) => required.includes(k) || k === optional))
  return value as Record<string, unknown>
}
function integer(value: unknown, max: number, min = 0) {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max)
  return value
}

function readStats(raw: unknown): StyleStats {
  const data = fields(raw, ['count', 'palette', 'axes', 'formats', 'light', 'symmetry', 'detail'])
  const count = integer(data.count, 120, 1)
  check(Array.isArray(data.axes) && data.axes.length === 5)
  const axes = Array.from(data.axes, (n) => integer(n, 100))
  check(Array.isArray(data.light) && data.light.length === 16)
  const light = Array.from(data.light, (n: unknown) => {
    check(typeof n === 'number' && Math.abs(n) <= 1 + 1e-12)
    return n
  })
  const f = fields(data.formats, ['portrait', 'landscape', 'square'])
  const formats = {
    landscape: integer(f.landscape, count),
    portrait: integer(f.portrait, count),
    square: integer(f.square, count),
  }
  check(formats.landscape + formats.portrait + formats.square === count)
  check(Array.isArray(data.palette) && data.palette.length >= 1 && data.palette.length <= 5)
  const palette = Array.from(data.palette, (rawColor) => {
    const c = fields(rawColor, ['hex', 'share', 'count'])
    check(typeof c.hex === 'string' && /^#[\da-f]{6}$/i.test(c.hex))
    check(typeof c.share === 'number' && c.share > 0 && c.share <= 1 + 1e-12)
    const n = integer(c.count, count, 1)
    check(c.share * count <= n + 1e-10)
    return { hex: c.hex.toLowerCase(), share: c.share, count: n }
  })
  check(new Set(palette.map((p) => p.hex)).size === palette.length)
  check(palette.every((p, i) => !i || p.share <= palette[i - 1].share + 1e-12))
  check(Math.abs(palette.reduce((sum, p) => sum + p.share, 0) - 1) < 1e-8)
  return {
    count,
    axes,
    formats,
    palette,
    light,
    symmetry: integer(data.symmetry, count),
    detail: integer(data.detail, count),
  }
}

function readRecord(value: unknown): StyleRecord {
  const row = fields(value, ['id', 'at', 'title', 'scope', 'stats'], 'plan')
  check(typeof row.id === 'string' && /^style-[a-z0-9-]{1,58}$/.test(row.id))
  const at = integer(row.at, 8640000000000000)
  check(
    typeof row.title === 'string' &&
      row.title.length <= 24 &&
      !/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u.test(row.title),
  )
  const scope = scopes.find((s) => s === row.scope)
  check(scope)
  const item: StyleRecord = { id: row.id, at, title: row.title, scope, stats: readStats(row.stats) }
  if (Object.hasOwn(row, 'plan')) {
    const plan = fields(row.plan, ['axis', 'done'])
    check(Array.isArray(plan.done) && plan.done.length <= 3)
    const done = Array.from(plan.done, (step) => integer(step, 2))
    check(new Set(done).size === done.length)
    item.plan = { axis: integer(plan.axis, 4), done }
  }
  return item
}

export function readStyles(raw: unknown): StyleRecord[] {
  check(Array.isArray(raw) && raw.length <= styleLimit)
  const records = Array.from(raw, readRecord)
  check(new Set(records.map((r) => r.id)).size === records.length)
  return records
}
