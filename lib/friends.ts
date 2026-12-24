import type { Art } from './engine'

// 31 symbols, omitting 0/O and 1/I/L. Thirty intervals preserve both endpoints
// and the exact neutral point. No gallery ID, timestamp or vote is transmitted.
const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const levels = alphabet.length - 1

function checkDigits(digits: number[]) {
  // Sum and position-weighted sum modulo 31 catch every single substitution
  // and any swap of distinct payload symbols. This is not authentication.
  const sum = digits.reduce((a, x) => a + x, 0)
  const weighted = digits.reduce((a, x, i) => a + x * (i + 1), 0)
  return alphabet[sum % alphabet.length] + alphabet[weighted % alphabet.length]
}

export function tasteCode(target: number[]) {
  if (target.length !== 8 || !Array.from(target).every((x) => Number.isFinite(x) && x >= 0 && x <= 1)) {
    throw new RangeError('Expected eight normalized preferences')
  }
  const digits = target.map((x) => Math.round(x * levels))
  const body = digits.map((x) => alphabet[x]).join('')
  return `TD1-${body.slice(0, 4)}-${body.slice(4)}-${checkDigits(digits)}`
}

export function readTasteCode(input: string): number[] | null {
  if (input.length > 64 || !/^[\x09\x0a\x0d\x20-\x7e]*$/.test(input)) return null
  const code = input.trim().toUpperCase()
  if (!/^TD1(?:-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{2}|[A-Z0-9]{10})$/.test(code)) return null
  const body = code.replaceAll('-', '').slice(3)
  const digits = [...body.slice(0, 8)].map((c) => alphabet.indexOf(c))
  if (digits.includes(-1) || checkDigits(digits) !== body.slice(8)) return null
  return digits.map((x) => x / levels)
}

const gap = (a: number[], b: number[]) => Math.hypot(...a.map((x, i) => x - b[i])) / Math.sqrt(a.length)

// Compare the same quantized snapshots on both sides, even for the local owner.
export function compareTastes(mine: number[], other: number[]) {
  const left = readTasteCode(tasteCode(mine))!
  const right = readTasteCode(tasteCode(other))!
  const traits = left.map((x, i) => ({
    i,
    left: x,
    right: right[i],
    // In code steps to avoid rounding noise at the shared-trait threshold.
    difference: Math.round(Math.abs(x - right[i]) * levels),
    strength: Math.round(Math.min(Math.abs(x - 0.5), Math.abs(right[i] - 0.5)) * levels),
  }))
  const shared = traits
    .filter((axis) => axis.strength >= 3 && (axis.left - 0.5) * (axis.right - 0.5) > 0)
    .sort((a, b) => b.strength - a.strength || a.difference - b.difference)
  const contrast = [...traits].sort((a, b) => b.difference - a.difference)[0]
  return { left, right, traits, shared, contrast, score: Math.round(100 * (1 - gap(left, right))) }
}

// Favor images that work for both viewers. A small diversity bonus breaks
// up near-duplicate compositions without overwhelming the joint preference.
export function jointSelection(items: Art[], left: number[], right: number[], hidden: string[]) {
  const skip = new Set(hidden)
  const pool = items
    .filter((x) => !skip.has(x.id))
    .map((art) => {
      const a = gap(art.v, left),
        b = gap(art.v, right)
      return { art, distance: 0.6 * Math.max(a, b) + 0.4 * ((a + b) / 2), variety: 1 }
    })
  const result: Art[] = []
  while (pool.length && result.length < 6) {
    let idx = 0,
      best = Infinity
    for (const [i, item] of pool.entries()) {
      const cost = item.distance - 0.16 * item.variety
      if (cost < best) {
        best = cost
        idx = i
      }
    }
    const { art } = pool.splice(idx, 1)[0]
    result.push(art)
    for (const item of pool) item.variety = Math.min(item.variety, gap(item.art.v, art.v))
  }
  return result
}

/** Only a valid, quantized code is carried inside the local fragment during a test. */
export function matchRoute(hash: string) {
  const match = /^#(?:(home|test)\?)?taste=(TD1-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{2})$/i.exec(hash)
  if (!match || !readTasteCode(match[2])) return null
  return {
    page:
      match[1] === 'home'
        ? ('home' as const)
        : match[1] === 'test'
          ? ('test' as const)
          : ('friends' as const),
    code: match[2],
  }
}
export function matchFragment(page: string, code: string) {
  if (!code || !readTasteCode(code) || !['home', 'test', 'friends'].includes(page)) return page
  return (page === 'friends' ? '' : page + '?') + 'taste=' + tasteCode(readTasteCode(code)!)
}
