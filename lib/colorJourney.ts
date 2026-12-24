import type { Art } from './engine'
import { matchColor, normalizeHex } from './colorMatch'

// Each of these five accents occurs in the measured palette of the corresponding photo.
// The order is also the layout order, with the first photo as the cover.
export const journeys = [
  {
    zh: '橙光海岸',
    en: 'Sunlit coast',
    colors: ['#7bc3f5', '#4193e7', '#1b6258', '#efa870', '#cd5d01'],
    ids: ['a24917', 'p1065', 'p870', 'f13795', 'p6676'],
  },
  {
    zh: '蓝调夜航',
    en: 'Blue hour',
    colors: ['#102636', '#293087', '#89b9d8', '#46556e', '#05668d'],
    ids: ['p1978', 'a4072', 'p4572', 's50039', 'f2161'],
  },
  {
    zh: '潮汐之间',
    en: 'Tidal pool',
    colors: ['#1c4b46', '#056a74', '#8cc9d4', '#dccbc9', '#cbdbdc'],
    ids: ['s20034', 'p1029', 'a15248', 's4924', 'p6061'],
  },
  {
    zh: '林间来信',
    en: 'Woodland',
    colors: ['#3e5d37', '#436e6d', '#c0c6a0', '#a69070', '#efeee7'],
    ids: ['f24835', 'p11090', 'f24743', 's50120', 'p1973'],
  },
  {
    zh: '蜂蜜日光',
    en: 'Golden hour',
    colors: ['#de8506', '#f3d295', '#f1c110', '#eed4ac', '#856c49'],
    ids: ['f3992', 'p10467', 'f23676', 's50002', 'p3676'],
  },
  {
    zh: '绯红剧场',
    en: 'Scarlet stage',
    colors: ['#a70123', '#204f3e', '#ea4b2f', '#d8cec3', '#f7ddda'],
    ids: ['f4419', 'p50066', 's50108', 's20161', 'p9231'],
  },
  {
    zh: '玫瑰信笺',
    en: 'Blush rose',
    colors: ['#985b6c', '#f3dada', '#ac7a9e', '#c98687', '#7a5a48'],
    ids: ['p6745', 'a17356', 'p16691', 'f22008', 's50024'],
  },
  {
    zh: '银盐底片',
    en: 'Silver print',
    colors: ['#5c5c5c', '#121212', '#3b3b3b', '#e2e2e2', '#eaedef'],
    ids: ['a7345', 'f24750', 'a10461', 'a24718', 'p7516'],
  },
]

export const schemes = ['curated', 'mono', 'near', 'opposite', 'triad'] as const
export type Scheme = (typeof schemes)[number]
export type Journey = {
  colors: string[]
  scheme: Scheme
  ids: string[]
  pinned: string[]
  recent: string[]
}

export function presetFor(hex: string) {
  const key = normalizeHex(hex)
  return journeys.find((p) => p.colors[0] === key)
}
function hsl(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b),
    range = hi - lo
  const light = (hi + lo) / 2
  if (!range) return { hue: 0, saturation: 0, light }
  const sector = hi === r ? (g - b) / range : hi === g ? 2 + (b - r) / range : 4 + (r - g) / range
  return { hue: (sector * 60 + 360) % 360, saturation: range / (1 - Math.abs(2 * light - 1)), light }
}
function rgb(hue: number, saturation: number, light: number) {
  const a = saturation * Math.min(light, 1 - light)
  return (
    '#' +
    [0, 8, 4]
      .map((offset) => {
        const k = (offset + hue / 30 + 12) % 12
        const value = light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
        return Math.round(Math.max(0, Math.min(1, value)) * 255)
          .toString(16)
          .padStart(2, '0')
      })
      .join('')
  )
}
export function neutral(hex: string) {
  return !hsl(normalizeHex(hex) || journeys[0].colors[0]).saturation
}

/** Hue offsets apply only to chromatic colors. Keep the anchor exact, even at gamut edges. */
export function harmony(input: string, requested?: Scheme): Pick<Journey, 'colors' | 'scheme'> {
  const base = normalizeHex(input) || journeys[0].colors[0]
  const preset = presetFor(base)
  if (preset && (!requested || requested === 'curated'))
    return { colors: [...preset.colors], scheme: 'curated' }
  const { hue, saturation, light } = hsl(base)
  const scheme = !saturation ? 'mono' : !requested || requested === 'curated' ? 'near' : requested
  const offsets = {
    mono: [0, 0, 0, 0],
    near: [-30, -15, 15, 30],
    opposite: [0, 0, 180, 180],
    triad: [120, 120, -120, -120],
  }[scheme]
  const levels = {
    mono: [0.13, 0.35, 0.66, 0.88],
    near: [0.26, 0.48, 0.7, 0.88],
    opposite: [0.28, 0.82, 0.7, 0.38],
    triad: [0.32, 0.8, 0.7, 0.39],
  }[scheme]
  const colors = [base]
  offsets.forEach((offset, i) => {
    // Avoid a duplicate of the anchor in a monochrome ramp while retaining its order.
    const l = levels[i]
    const tone = offset === 0 && Math.abs(light - l) < 0.065 ? l + (light >= l ? -0.095 : 0.095) : l
    const chroma = scheme === 'mono' ? saturation : Math.min(0.85, saturation * (i % 2 ? 0.68 : 0.94))
    const next = rgb(hue + offset, chroma, tone)
    colors.push(
      colors.includes(next) ? rgb(hue + offset, chroma, tone + (tone > 0.5 ? -0.055 : 0.055)) : next,
    )
  })
  return { scheme, colors }
}

type Change =
  | { kind: 'palette'; base: string; scheme?: Scheme }
  | { kind: 'swap'; id?: string }
  | { kind: 'repair' }

/** A photo can only occupy one position. Claim retained positions before fitting empty ones.
 * Muted and hidden items are removed by the caller, including during history navigation. */
export function composeJourney(
  pool: Art[],
  previous?: Journey,
  change: Change = { kind: 'repair' },
): Journey {
  const palette =
    change.kind === 'palette'
      ? harmony(change.base, change.scheme)
      : previous
        ? { colors: previous.colors, scheme: previous.scheme }
        : harmony('')
  const prior = previous?.ids ?? []

  const byId = new Map(pool.map((a) => [a.id, a]))
  const size = Math.min(byId.size, palette.colors.length)
  const pinned = (previous?.pinned ?? []).filter((id) => byId.has(id) && prior.includes(id))
  const replace = change.kind === 'swap' ? change.id : undefined
  const slots = Array<string>(size).fill('')
  const retained = prior.filter(
    (id) =>
      byId.has(id) &&
      (pinned.includes(id) || change.kind === 'repair' || (replace && replace !== id)),
  )
  // Shrinking the gallery can remove a slot. Preserve all remaining locks even then.
  for (const id of retained) if (prior.indexOf(id) < size) slots[prior.indexOf(id)] = id
  for (const id of retained) if (!slots.includes(id)) slots[slots.indexOf('')] = id
  const recent =
    change.kind === 'swap'
      ? [...(previous?.recent ?? []).filter((id) => !prior.includes(id)), ...prior]
      : change.kind === 'repair'
        ? (previous?.recent ?? [])
        : []
  const curated =
    palette.scheme === 'curated' && (!previous || change.kind === 'palette')
      ? presetFor(palette.colors[0])
      : undefined
  if (curated)
    curated.ids.forEach((id, i) => {
      if (i < size && !slots[i] && byId.has(id) && !slots.includes(id)) slots[i] = id
    })
  const remaining = Array.from(byId.values()).filter((a) => !slots.includes(a.id))
  for (let i = 0; i < size; i++) {
    if (slots[i]) continue
    const arranged = matchColor(remaining, palette.colors[i])
    // Favor nearby colors from a different domain if ranks are close. On shuffle, exhaust
    // fresh matches first, then rotate in older photos before the current ones.
    let min = Infinity,
      pick = ''
    const used = slots.filter(Boolean).map((id) => byId.get(id)!.cat)
    for (const [rank, a] of arranged.entries()) {
      const age = recent.indexOf(a.id)
      const repeat = age < 0 ? 0 : 1 + age / Math.max(1, recent.length)
      const penalty =
        change.kind === 'swap'
          ? (repeat + Number(prior.includes(a.id)) * 2 + Number(prior[i] === a.id) * 2) *
            (pool.length + 12)
          : 0
      const score = rank + used.filter((cat) => a.cat === cat).length * 2.5 + penalty
      if (score < min) {
        min = score
        pick = a.id
      }
    }
    slots[i] = pick
    remaining.splice(
      remaining.findIndex((a) => a.id === pick),
      1,
    )
  }
  return { ...palette, ids: slots, pinned, recent }
}
