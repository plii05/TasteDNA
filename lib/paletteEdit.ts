import { normalizeHex } from './colorMatch'

export type Scene = 'poster' | 'web'
export type Mix = { colors: string[]; shares: number[] }

// Ratios are editable design suggestions, independent of the area occupied in a photo.
const presets = [[100], [65, 35], [60, 30, 10], [55, 25, 12, 8], [50, 25, 12, 8, 5]]
export function startMix(input: string[]): Mix {
  const colors = input.map(normalizeHex)
  const preset = presets[colors.length - 1]
  if (!preset || colors.some((x) => !x)) throw new Error('Expected one to five hex colors')
  return { colors, shares: [...preset] }
}

// Redistribute the balance proportionally. Each swatch keeps at least one percent.
// Allocate leftover points by largest remainders so the displayed integers add up to 100.
export function setShare(shares: number[], index: number, amount: number) {
  if (shares.length < 2 || !shares[index] || !Number.isFinite(amount)) return shares
  const value = Math.min(101 - shares.length, Math.max(1, Math.round(amount)))
  if (value === shares[index]) return shares
  const rest = shares.map((_, i) => i).filter((i) => index !== i)
  const excess = 100 - shares[index] - rest.length
  const budget = 100 - value - rest.length
  const weights = shares.map((s) => (excess ? (s - 1) / excess : 1 / rest.length))
  const exact = weights.map((w) => w * budget)
  const result = exact.map((n, i) => (i === index ? value : 1 + Math.floor(n)))
  const missing = 100 - result.reduce((a, b) => a + b, 0)
  rest.sort((a, b) => (exact[b] % 1) - (exact[a] % 1))
  for (const i of rest.slice(0, missing)) result[i]++
  return result
}

export function swapBase(colors: string[], index: number) {
  const next = [...colors]
  if (next[index]) [next[0], next[index]] = [next[index], next[0]]
  return next
}

function checked(mix: Mix) {
  const { colors } = startMix(mix.colors)
  const shares = mix.shares
  if (
    shares.length !== colors.length ||
    !shares.every((n) => Number.isInteger(n) && n >= 1) ||
    shares.reduce((sum, n) => sum + n, 0) !== 100
  )
    throw new Error('Expected positive shares totaling 100')
  return { colors, shares }
}

// Choose the more legible of pure black and white for opaque sRGB backgrounds.
export function lettering(hex: string) {
  const channels = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  const brightness = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
  return brightness + 0.05 > Math.sqrt(0.0525) ? '#000000' : '#ffffff'
}

export function paletteCss(mix: Mix) {
  const { colors, shares } = checked(mix)
  return [
    ':root {',
    ...colors.flatMap((color, i) => [
      '  --taste-color-' + (i + 1) + ': ' + color + ';',
      '  --taste-ink-' + (i + 1) + ': ' + lettering(color) + ';',
      '  --taste-share-' + (i + 1) + ': ' + shares[i] + '%;',
    ]),
    '}',
    '',
  ].join('\n')
}

// Both preview and downloadable artwork use the same vector, with no linked assets.
// Only validated hex colors and integers can enter the SVG.
export function paletteSvg(mix: Mix, scene: Scene, legend = true) {
  const { colors, shares } = checked(mix)
  const height = legend ? 576 : 464
  const [bg, panel = lettering(bg), sun = bg, mountain = panel, foreground = sun] = colors
  const ink = lettering(bg)
  const line = lettering(panel)
  const poster = `
    <path d="M38 75H762" stroke="${ink}"/>
    <g fill="${ink}">
      <text x="38" y="50" font-size="22" font-weight="bold" letter-spacing="4">ATELIER</text>
      <text x="762" y="50" text-anchor="end" font-size="20">STUDY 01</text>
      <text x="30" y="210" font-family="Georgia,serif" font-size="128" letter-spacing="-6">Still</text>
      <text x="30" y="315" font-family="Georgia,serif" font-size="128" font-style="italic" letter-spacing="-6">Life.</text>
      <text x="38" y="392" font-size="19" letter-spacing="4">FORM &amp; COLOR</text>
    </g>
    <defs><clipPath id="arch"><path d="M350 405V270a206 162 0 1 1 412 0V405Z"/></clipPath></defs>
    <g clip-path="url(#arch)">
      <rect x="350" y="100" width="412" height="310" fill="${panel}"/>
      <circle cx="645" cy="218" r="73" fill="${sun}"/>
      <path d="M315 387Q500 148 786 328V410H315Z" fill="${mountain}"/>
      <path d="M389 410Q605 401 782 228V410Z" fill="${foreground}"/>
      <g fill="none" stroke="${line}" stroke-width="1.5" opacity=".62">
        ${Array.from({ length: 19 }, (_, i) => `<path d="M${347 + i * 10} 408 Q${555 + i * 8} 195 ${348 + i * 7} 63"/>`).join('')}
      </g>
    </g>`
  const web = `
    <g fill="${ink}">
      <text x="40" y="54" font-size="35" font-family="Georgia,serif">Atlas Journal</text>
      <text x="758" y="53" text-anchor="end" font-size="20" letter-spacing="3">ARCHIVE   /   06</text>
      <path d="M40 87H760" stroke="${ink}"/>
      <text x="40" y="153" font-size="17" letter-spacing="4">FIELD NOTES</text>
      <text x="37" y="236" font-family="Georgia,serif" font-size="68" letter-spacing="-2">A softer</text>
      <text x="37" y="301" font-family="Georgia,serif" font-size="68" font-style="italic" letter-spacing="-2">horizon</text>
    </g>
    <rect x="40" y="338" width="183" height="52" rx="26" fill="${panel}"/>
    <text x="65" y="371" fill="${line}" font-size="21">Read story</text>
    <path d="M175 364H202M192 354l10 10-10 10" fill="none" stroke="${line}" stroke-width="2"/>
    <rect x="365" y="120" width="395" height="276" fill="${panel}"/>
    <circle cx="484" cy="212" r="58" fill="${sun}"/>
    <path d="M365 280L429 243 504 261 660 171 760 211V396H365Z" fill="${mountain}"/>
    <path d="M365 331L573 238 695 279 760 258V396H365Z" fill="${bg}"/>
    <path d="M365 272L518 311 567 301 645 338 760 306V396H365Z" fill="${foreground}"/>
    <path d="M365 381L510 347 633 375 760 350V396H365Z" fill="${panel}"/>`
  let left = 0
  const ribbon = colors
    .map((c, i) => {
      const width = shares[i] * 8
      const stripe = `<rect x="${left}" y="436" width="${width}" height="28" fill="${c}"/>`
      left += width
      return stripe
    })
    .join('')
  const labels = colors
    .map((c, i) => {
      const x = ((i + 0.5) * 800) / colors.length
      return `<rect x="${x - 49}" y="488" width="98" height="10" rx="5" fill="${c}" stroke="#cccccc"/>
      <text x="${x}" y="528" font-size="21" font-weight="bold">${c.toUpperCase()}</text>
      <text x="${x}" y="554" font-size="18">${shares[i]}%</text>`
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="${height}" viewBox="0 0 800 ${height}" font-family="Arial,sans-serif">
    <rect width="800" height="436" fill="${bg}"/>
    ${scene === 'poster' ? poster : web}
    ${ribbon}
    ${legend ? `<rect y="464" width="800" height="112" fill="#faf9f6"/><g text-anchor="middle" fill="#161616">${labels}</g>` : ''}
  </svg>`
}
