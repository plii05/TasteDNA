import type { Art } from './engine'

/** Accept pasted CSS hex swatches and bare hex codes, with no alpha channel. */
export function normalizeHex(input: string): string {
  const digits = input.trim().toLowerCase().replace(/^#/, '')
  if (/^[\da-f]{6}$/.test(digits)) return '#' + digits
  if (/^[\da-f]{3}$/.test(digits)) return '#' + digits.replace(/./g, '$&$&')
  return ''
}

function linear(channel: string) {
  const value = parseInt(channel, 16) / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

// Convert sRGB to Oklab so equal changes in lightness or hue are more comparable.
export function oklab(hex: string) {
  const r = linear(hex.slice(1, 3))
  const g = linear(hex.slice(3, 5))
  const b = linear(hex.slice(5, 7))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

/** Rerank only this candidate list. Keep the incoming order for equal matches. */
export function matchColor(items: Art[], hex: string): Art[] {
  const color = normalizeHex(hex)
  if (!color) return items
  const [L, a, b] = oklab(color)
  return items
    .map((item) => {
      let score = Infinity
      for (const [i, swatch] of item.palette.slice(0, 5).entries()) {
        const code = normalizeHex(swatch)
        if (!code) continue
        const [l, x, y] = oklab(code)
        // Palettes are ordered by area. Give prominent colors a small head start.
        score = Math.min(score, Math.hypot(L - l, a - x, b - y) + i * 0.004)
      }
      return { item, score }
    })
    .sort((x, y) => x.score - y.score)
    .map(({ item }) => item)
}
