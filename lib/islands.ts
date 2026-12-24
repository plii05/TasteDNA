import type { Art } from './engine'
import { normalizeHex, oklab } from './colorMatch'

// Left to right, cool to warm. The two rows separate airier and denser images.
// These are names for groups, not a prediction of the subject of a given work.
const names = [
  [
    '潮汐晴蓝',
    'Tidal Blue',
    '#367e9b',
    '冷色鲜明，画面通透，细节较少。',
    'Vivid cool colors and fewer details.',
  ],
  [
    '霜白晨光',
    'First Frost',
    '#7a979e',
    '亮度高，色彩很淡，整体偏冷。',
    'Pale colors, high brightness and a cool cast.',
  ],
  [
    '暖纸微光',
    'Warm Paper',
    '#bd914c',
    '暖色偏浅，画面明亮，饱和度较低。',
    'Soft warm tones, bright light and subdued color.',
  ],
  [
    '橘色盛夏',
    'High Summer',
    '#cf5833',
    '暖色浓郁，画面较亮，色彩鲜明。',
    'Intense warm colors with a bright overall tone.',
  ],
  [
    '靛蓝夜幕',
    'Indigo Night',
    '#415583',
    '画面偏暗，冷色调浓郁。',
    'Dark images with rich, cool colors.',
  ],
  [
    '雨后银灰',
    'Silver Rain',
    '#687480',
    '冷灰色调偏暗，明暗层次分明。',
    'Muted cool tones, deep shadows and bright highlights.',
  ],
  [
    '林间肌理',
    'Forest Grain',
    '#657e52',
    '细节密集，明暗交错，左右光影差异较大。',
    'Dense textures with uneven light across the frame.',
  ],
  [
    '琥珀暮色',
    'Amber Dusk',
    '#9e5037',
    '暗调中带着暖色，画面细节较少。',
    'Deep warm tones with simpler shapes.',
  ],
]
export const islandTitle = (id: number, zh: boolean) => names[id]?.[zh ? 0 : 1] ?? ''
export const islandColor = (id: number) => names[id]?.[2] ?? '#808080'
export const islandText = (id: number, zh: boolean) => names[id]?.[zh ? 3 : 4] ?? ''

// Five pixel percentiles, mean Oklab palette (L, 4a + .5, 4b + .5), and
// the lightness range of its colors. Each palette is sorted by covered area.
// Rank weights 5:4:3:2:1 give the predominant colors more influence.
const weights = [1, 1, 0.9, 0.7, 0.2, 0.45, 2, 4, 0.4]
const mass = weights.reduce((s, x) => s + x, 0)
const cache = new WeakMap<Art, number[]>()
function features(art: Art) {
  const prior = cache.get(art)
  if (prior) return prior
  const colors = art.palette.slice(0, 5).map(normalizeHex).filter(Boolean).map(oklab)
  const axes = weights.slice(0, 5).map((_, i) => (Number.isFinite(art.v[i]) ? art.v[i] : 0.5))
  const result = [...axes, 0.5, 0.5, 0.5, 0]
  if (colors.length) {
    const total = colors.reduce((sum, _, i) => sum + 5 - i, 0)
    const mean = (j: number) => colors.reduce((sum, c, i) => sum + c[j] * (5 - i), 0) / total
    const light = colors.map((c) => c[0])
    result[5] = mean(0)
    result[6] = 0.5 + 4 * mean(1)
    result[7] = 0.5 + 4 * mean(2)
    result[8] = Math.max(...light) - Math.min(...light)
  }
  cache.set(art, result)
  return result
}

function squared(p: number[], q: number[]) {
  let d = 0
  for (let i = 0; i < weights.length; i++) d += weights[i] * (p[i] - q[i]) ** 2
  return d
}

export function islandDistance(a: Art, b: Art) {
  return Math.sqrt(squared(features(a), features(b)) / mass)
}

// Frozen weighted k-means centroids of the full 608-work catalog. Initialize
// (saturation, warmth, brightness) on the .2/.8 cube, others at .5, and
// alternate nearest assignment and means to convergence. Filtering the viewer's
// catalog must never move a work to a different island. No stored member IDs.
const centers = [
  [
    0.7117043, 0.0769087, 0.5513848, 0.3829826, 0.5612891, 0.6251785, 0.4282093, 0.4224924,
    0.4712728,
  ],
  [
    0.1265165, 0.3292814, 0.8240371, 0.4227052, 0.5060485, 0.7277143, 0.5076862, 0.5225551,
    0.5254094,
  ],
  [
    0.371467, 0.7424011, 0.7892308, 0.4878571, 0.5909418, 0.7104277, 0.5362804, 0.6404382,
    0.4591784,
  ],
  [
    0.8200051, 0.9233532, 0.5737506, 0.5777962, 0.5107316, 0.6374545, 0.605867, 0.7503795,
    0.4636869,
  ],
  [
    0.7835923, 0.1645385, 0.1466038, 0.3222442, 0.6508173, 0.4171505, 0.490119, 0.4657437,
    0.5334802,
  ],
  [
    0.2712625, 0.3032646, 0.3563271, 0.5507646, 0.367174, 0.5247959, 0.4989403, 0.5166492,
    0.5816335,
  ],
  [
    0.5528779, 0.5894403, 0.372874, 0.8346792, 0.2834818, 0.5292658, 0.5223534, 0.5904954,
    0.5862604,
  ],
  [
    0.7292286, 0.6423186, 0.1573757, 0.3062729, 0.6293014, 0.4282495, 0.5466577, 0.6242439,
    0.479842,
  ],
]

export function islandOf(a: Art): number {
  const p = features(a)
  let best = Infinity,
    id = 0
  for (let i = 0; i < centers.length; i++) {
    const d = squared(p, centers[i])
    if (d < best) {
      best = d
      id = i
    }
  }
  return id
}

function unique(list: readonly Art[]) {
  return Array.from(new Map(list.map((a) => [a.id, a])).values()).sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  )
}

// A representative of exactly the given pool, including filtered views.
export function islandCover(list: readonly Art[]): Art | undefined {
  if (!list.length) return
  const items = unique(list)
  const center = weights.map(
    (_, i) => items.reduce((sum, a) => sum + features(a)[i], 0) / items.length,
  )
  let best = Infinity,
    result: Art | undefined
  for (const a of items) {
    const d = squared(features(a), center)
    if (d < best) {
      best = d
      result = a
    }
  }
  return result
}

export function nearWorks(a: Art, list: readonly Art[], limit: number): Art[] {
  if (!Number.isFinite(limit) || limit < 1) return []
  return unique(list)
    .filter((b) => b.id !== a.id)
    .map((b) => ({ b, d: islandDistance(a, b) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, Math.floor(limit))
    .map(({ b }) => b)
}

// Describe the strongest shared departure from the middle of the gallery.
// Fall back to an observed difference when the pair has no strong shared trait.
const traits = [
  ['色彩都柔和', '色彩都浓郁', 'muted colors', 'vivid colors', '饱和度', 'saturation'],
  ['色调都偏冷', '色调都偏暖', 'cool tones', 'warm tones', '冷暖', 'warmth'],
  ['画面都偏暗', '画面都明亮', 'dark tones', 'bright lighting', '亮度', 'brightness'],
  ['细节都较少', '细节都丰富', 'sparse detail', 'rich detail', '细节密度', 'detail'],
  [
    '左右明暗差异都较大',
    '左右明暗都较对称',
    'uneven lighting',
    'symmetric lighting',
    '明暗对称度',
    'light symmetry',
  ],
]
export function islandReason(a: Art, b: Art, zh: boolean): string {
  const p = features(a),
    q = features(b)
  let shared = 0.14,
    best = -1,
    different = 0
  for (let i = 0; i < traits.length; i++) {
    const x = p[i] - 0.5,
      y = q[i] - 0.5
    const strength = Math.min(Math.abs(x), Math.abs(y))
    if (x * y > 0 && strength > shared) {
      shared = strength
      best = i
    }
    if (Math.abs(x - y) > Math.abs(p[different] - q[different])) different = i
  }
  if (best >= 0) {
    const word = traits[best][(zh ? 0 : 2) + (p[best] > 0.5 ? 1 : 0)]
    return zh ? word : 'Both have ' + word
  }
  if (Math.abs(p[different] - q[different]) >= 0.12)
    return zh ? traits[different][4] + '差异最明显' : 'Largest change in ' + traits[different][5]
  return zh ? '亮度和冷暖相近' : 'Similar brightness and warmth'
}
