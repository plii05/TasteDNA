import type { Art } from './engine'
import { axes, byId, label, tags, vectors } from './studioGallery'
import { nearestClipScores } from './clipScores'
import { boardColors } from './poster'
import { lettering } from './paletteEdit'
import { normalizeHex, oklab } from './colorMatch'
import { toneName } from './photoInsights'
import { nearestColor } from './translate'

export const contrastInk = (background: string) => lettering(normalizeHex(background) || '#ffffff')

function tint(color: string, base: number, share: number) {
  return (
    '#' +
    [1, 3, 5]
      .map((i) => {
        const value = parseInt(color.slice(i, i + 2), 16)
        return Math.round(value * share + base * (1 - share))
          .toString(16)
          .padStart(2, '0')
      })
      .join('')
  )
}

function hints(works: Art[], means: number[], colors: string[], zh: boolean) {
  // Prefer traits supported by a majority. Avoid a strong adjective when the
  // board is evenly split; real swatch names still describe a mixed palette.
  const labels = axes(zh)
  const strengths = means
    .map((mean, i) => {
      const side = mean > 0.5
      const aligned = works.filter((a) => (side ? a.v[i] >= 0.6 : a.v[i] <= 0.4)).length
      return {
        i,
        name: labels[i][Number(side)],
        strength: aligned > works.length / 2 ? Math.abs(mean - 0.5) : 0,
      }
    })
    .filter((row) => row.strength >= 0.1)
    .sort((a, b) => b.strength - a.strength)
  const frequencies = new Map<string, number>()
  for (const work of works)
    for (const tag of tags(work)) frequencies.set(tag, (frequencies.get(tag) ?? 0) + 1)
  // The gallery's semantic tags can also describe the traits above. Use
  // subject, lighting or medium for a complementary description when possible.
  const equivalents: Record<string, number> = {
    saturated: 0,
    pastel: 0,
    minimal: 3,
    ornate: 3,
    vintage: 5,
    modern: 5,
    organic: 6,
    industrial: 6,
    serene: 7,
    dynamic: 7,
  }
  const traits = strengths.slice(0, 2)
  const common = [...frequencies]
    .filter(([key, n]) => n > works.length / 2 && !traits.some((t) => t.i === equivalents[key]))
    .sort((a, b) => b[1] - a[1])
    .map(([key]) => label(key, zh))
  const names = new Set([...traits.map((t) => t.name), ...common])
  if (names.size < 2) {
    // Name the most chromatic swatch first, not necessarily the darkest one.
    const chroma = (hex: string) => Math.hypot(...oklab(hex).slice(1))
    for (const hex of colors.slice().sort((a, b) => chroma(b) - chroma(a))) {
      names.add(toneName(hex, zh))
      if (names.size >= 2) break
    }
  }
  return [...names].slice(0, 3)
}

function unique(items: Art[]) {
  return [...new Map(items.filter((a) => Object.hasOwn(byId, a.id)).map((a) => [a.id, a])).values()]
}

export function moodStyle(works: Art[], pool: Art[], zh: boolean) {
  // Z-order and repeated layers should not change the theme.
  const board = unique(works).sort((a, b) => a.id.localeCompare(b.id))
  const used = new Set(board.map((a) => a.id))
  const available = unique(pool).filter((a) => !used.has(a.id))
  if (!board.length)
    return {
      colors: [] as string[],
      tags: [] as string[],
      suggestions: available.slice(0, 8),
      background: '#ffffff',
      ink: '#191919',
    }
  const colors = boardColors(board)
  while (colors.length < 5) colors.push(colors.at(-1) ?? '#ffffff')
  const means = board[0].v.map((_, i) => board.reduce((sum, a) => sum + a.v[i], 0) / board.length)
  const semantic = board.filter((a) => vectors[a.id])
  const core = available.filter((a) => vectors[a.id])
  const scores = nearestClipScores(
    core.map((a) => vectors[a.id]),
    semantic.map((a) => vectors[a.id]),
  )
  const affinity = new Map(core.map((a, i) => [a.id, semantic.length ? scores[i] : 0]))
  // Favor prominent candidate colors that fit the board's swatches. The
  // mean visual profile and closest semantic exemplar supply separate cues.
  const palette = { ...board[0], palette: colors }
  const suggestions = available
    .map((a) => {
      let weight = 0,
        distance = 0
      a.palette.forEach((hex, j) => {
        weight += 1 / (j + 1)
        distance += nearestColor(hex, palette).gap / (j + 1)
      })
      const rms = Math.sqrt(a.v.reduce((d, x, k) => d + (x - means[k]) ** 2, 0) / means.length)
      return {
        a,
        cost: (1.8 * distance) / weight + 0.38 * rms + 0.24 * (1 - (affinity.get(a.id) ?? 0)),
      }
    })
    .sort((a, b) => a.cost - b.cost)
    .slice(0, 8)
    .map((r) => r.a)
  // Only paper and ink are mixed. The downloadable palette remains literal.
  const background = tint(colors[2], 255, 0.14)
  const ink = tint(colors[0], 0, 0.36)
  return { colors, tags: hints(board, means, colors, zh), suggestions, background, ink }
}
