import type { Art } from './engine'
import { profileWords, stylePrototypes } from './gallery'

// Describe each template as a scene. The words under it belong to the viewer.
const scenes: Record<string, [string, string]> = {
  'Quiet Minimalist': [
    '一束光，一把椅子，剩下的都留白。',
    'One chair in a pool of light. Room for the eye to rest.',
  ],
  'Urban Romantic': [
    '暮色合拢，街角亮起一盏琥珀色的灯。',
    'At dusk, an amber lamp comes on at the corner.',
  ],
  'Soft Explorer': [
    '晨光穿过薄雾，草叶的边缘慢慢亮起来。',
    'Morning mist lifts. Each blade of grass catches the light.',
  ],
  'Analog Dreamer': [
    '旧相纸微微泛黄，夏天还停在取景框里。',
    'The print has faded, but summer is still in the frame.',
  ],
  'Modern Classic': [
    '拱门套着拱门，光落在正中央。',
    'One arch frames another. Light falls down the middle.',
  ],
  'Bold Expressionist': [
    '一笔朱红划过画布，颜色有了声音。',
    'A stroke of vermilion cuts across the canvas like a chord.',
  ],
  'Coastal Nomad': [
    '海天相接，一道白浪划开深浅不同的蓝。',
    'A line of foam divides two shades of blue.',
  ],
  'Organic Modernist': [
    '利落的窗框里，树影随风舒展。',
    'A crisp window frame holds the sway of branches.',
  ],
  'Midnight Poet': [
    '夜色沉入深蓝，月光只描出一道轮廓。',
    'Midnight blue. A rim of moonlight along the silhouette.',
  ],
  'Graphic Purist': [
    '玻璃映着钢梁，线与面恰好对齐。',
    'Steel reflected in glass. Every line finds its edge.',
  ],
  'Electric Drift': [
    '雨后的车窗上，霓虹拖出一道道亮线。',
    'After the rain, neon streaks across the car window.',
  ],
  'Wild Observer': [
    '枝叶交错，目光跟着一只飞鸟穿过林间。',
    'Follow a bird through the tangle of branches.',
  ],
}

// Match style() exactly, including its original order for equidistant templates.
// Rank unrounded squared distances. Never present the scores as probabilities.
export function closestStyles(target: number[], zh: boolean) {
  return stylePrototypes
    .map(([name, cn, coordinates]) => {
      const v = coordinates.map((n) => n / 10)
      const error = v.reduce((sum, n, i) => sum + (n - target[i]) ** 2, 0)
      return { name, title: zh ? cn : name, subtitle: scenes[name][zh ? 0 : 1], v, error }
    })
    .sort((a, b) => a.error - b.error)
    .slice(0, 3)
}

export function persona(target: number[], zh: boolean) {
  const { title, subtitle } = closestStyles(target, zh)[0]
  return { title, subtitle, words: profileWords(target, zh) }
}

// Default to the trait which contributes most to the leading style's
// advantage over its neighbour. Keep the axis fixed on manual comparison.
export function distinguishingTrait(target: number[], primary: number[], other: number[]) {
  const gains = target.map((x, i) => (x - other[i]) ** 2 - (x - primary[i]) ** 2)
  return gains.indexOf(Math.max(...gains))
}

export function personaEvidence(positive: Art[], axis: number) {
  const works = [...new Map(positive.map((a) => [a.id, a])).values()]
  works.sort((a, b) => a.v[axis] - b.v[axis])
  const first = works[0],
    last = works.at(-1)
  // When the endpoint values are the same at display precision, show a
  // single example instead of implying a contrast.
  const pair = first && last && Math.round(100 * first.v[axis]) !== Math.round(100 * last.v[axis])
  return { count: works.length, examples: pair ? [first, last] : works.slice(0, 1) }
}

// Comparatives describe a direction relative to this template, even if both
// points lie on the same side of the midpoint.
const shifts = [
  [
    ['更柔和的色彩', '更浓郁的色彩'],
    ['more muted colors', 'richer colors'],
  ],
  [
    ['更冷的色调', '更暖的色调'],
    ['cooler tones', 'warmer tones'],
  ],
  [
    ['更暗的画面', '更明亮的画面'],
    ['darker images', 'brighter images'],
  ],
  [
    ['更多留白', '更丰富的细节'],
    ['more open space', 'finer detail'],
  ],
  [
    ['更自由的构图', '更对称的构图'],
    ['freer compositions', 'more symmetrical compositions'],
  ],
  [
    ['更复古的风格', '更现代的风格'],
    ['a more vintage look', 'a more modern look'],
  ],
  [
    ['更自然的材质', '更强的工业感'],
    ['more organic textures', 'a more industrial look'],
  ],
  [
    ['更宁静的氛围', '更强的动感'],
    ['quieter scenes', 'more movement'],
  ],
]
export function traitContrast(
  axis: number,
  value: number,
  reference: number,
  title: string,
  zh: boolean,
) {
  if (Math.abs(value - reference) < 5) {
    return zh
      ? '这一项，你的偏好和「' + title + '」很接近。'
      : 'Your taste is close to ' + title + ' on this trait.'
  }
  const direction = shifts[axis][zh ? 0 : 1][Number(value > reference)]
  return zh
    ? '和「' + title + '」相比，你更偏爱' + direction + '。'
    : 'Compared with ' + title + ', you favor ' + direction + '.'
}
