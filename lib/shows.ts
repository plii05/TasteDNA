import { type Art } from './engine'
import { byId } from './gallery'
import { eligible } from './recipes'
import { rng } from './evalRanking'

export type Copy = [string, string]
export type Show = {
  name: Copy
  note: Copy
  ink: string
  sides: [string[], string[]]
}

// Each room has two independently curated walls. Never fill a gap in one
// medium with a print from the other or a generic gallery recommendation.
function room(name: Copy, note: Copy, ink: string, first: string, second: string): Show {
  return { name, note, ink, sides: [first.split(' '), second.split(' ')] }
}
export const shows = [
  room(
    ['潮水的笔触', 'Brush of the tide'],
    [
      '同样望向水面，画笔和快门各自留住了浪的哪一刻？',
      'A brush and a shutter face the water. Which instant of a wave does each hold?',
    ],
    '#17616b',
    'r125234 r144967 r150083 r106088 r149665 r172828 r151904 r156858 r131338',
    'n61030 n61031 n61032 n61033 n61123 n61132 n61133 n61152 n61168 n61169 n61170 n61171 n61175',
  ),
  room(
    ['花的姿态', 'Petal & light'],
    [
      '画家用笔触留下花瓣的边缘，摄影师用光。哪一朵让你先看见了影子？',
      'A brushstroke traces the petal. A photograph draws it in light. Where do you notice a shadow first?',
    ],
    '#944345',
    'r136510 r140476 r143237 r172894 r149615 r136207 r115067 r123249 r130391 r135182 r173665 r132048',
    'l13217 l6948 l25013 l3535 l3639 l6799 l3453 l1740 l6392 l7136 l2592 l10874',
  ),
  room(
    ['山的轮廓', 'Ridge lines'],
    [
      '用目光沿着山脊走一遍。画里的远山和镜头里的山峰，哪一边的空气更轻？',
      'Let your eye follow each ridge. Where does the distance feel greater, on canvas or through a lens?',
    ],
    '#455a7d',
    'r111654 r131338 r135310 r141168 r156813 r149658 r135185 r172815 r119728 r136950',
    'n61000 n61001 n61002 n61004 n61005 n61008 n61137 n61140 n61156 n61159 n61166 n61183',
  ),
  room(
    ['入夜以后', 'After dusk'],
    [
      '从纸上的月光到天边的余晖，试着在暗处找出最亮的一笔。',
      'From moonlight on paper to a last glow on the horizon, find the brightest mark in the dark.',
    ],
    '#634573',
    'r141639 r120225 r81391 r122351 r152499 r152490 r101861 r167560',
    'n61061 n61123 n61126 n61130 n61141 n61145 n61147 n61152',
  ),
  room(
    ['纸上生灵', 'Wild on paper'],
    [
      '鱼、鸟和小兽从画幅走上织物与印刷品。它们的姿态怎样变成了纹样？',
      'Fish, birds and other creatures move from paintings to textiles and printed pages. Which gestures become patterns?',
    ],
    '#456436',
    'r147930 r149125 r152333 r147393 r151448 r152829 r174005 r152438 r136464',
    'g9367027 g141149 g141146 g141135 g141152 g141136 g141169 g141147 g9879477 g9879465 g9879433 g9879329 g9879545 g9879493',
  ),
  room(
    ['果实与枝叶', 'Fruit & foliage'],
    [
      '把桌上的果实与枝头的四季放在一起。图案里的叶片会让一颗果子显得更鲜艳吗？',
      'Fruit on the table meets foliage in pattern. Does a printed leaf bring out the color of a piece of fruit?',
    ],
    '#9e541c',
    'g155368 g141146 g194522 g141157 g141169 g141147 g78201 g141138 g141168 g141139',
    'l7486 l24854 l18757 l23029 l2817 l14151 l2014 l24831 l6879 l25076 l11399 l19731 l11386 l22998 l1955',
  ),
]

export const lenses = [
  {
    axis: 2,
    name: ['光线', 'Light'],
    ends: [
      ['暗', '亮'],
      ['Dark', 'Bright'],
    ],
  },
  {
    axis: 1,
    name: ['色温', 'Warmth'],
    ends: [
      ['冷', '暖'],
      ['Cool', 'Warm'],
    ],
  },
  {
    axis: 3,
    name: ['疏密', 'Detail'],
    ends: [
      ['疏', '密'],
      ['Sparse', 'Dense'],
    ],
  },
] as const

export function exhibitionDay(now: number) {
  const date = new Date(now)
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
  return { day, featured: ((day % shows.length) + shows.length) % shows.length }
}
export type Wall = [Art[], Art[]]
export function walls(show: Show, hidden: string[], muted: string[]): Wall {
  const side = (ids: string[]) =>
    eligible(
      ids.map((id) => byId[id]),
      hidden,
      muted,
    )
  return [side(show.sides[0]), side(show.sides[1])]
}
export type Hanging = {
  slots: (Art | null)[]
  pins: string[]
  round: number
  focus: number
  profile?: number[]
}
export const prints = (h: Hanging) => h.slots.filter((art): art is Art => !!art)

export function canRehang(pool: Wall, h: Hanging) {
  const used = new Set(prints(h))
  return pool.some(
    (side, i) =>
      side.some((art) => !used.has(art)) &&
      h.slots.some((art, j) => art && j % 2 === i && !h.pins.includes(art.id)),
  )
}

export function pin(h: Hanging, id: string) {
  if (!h.slots.some((item) => item?.id === id)) return h
  return { ...h, pins: h.pins.includes(id) ? h.pins.filter((key) => key !== id) : [...h.pins, id] }
}

// Pick contrasts for three different readings. A pin stays at the same
// position. When a wall runs short, preserve every remaining genuine work.
export function hang(pool: Wall, day: number, previous?: Hanging, profile?: number[]): Hanging {
  const round = previous ? previous.round + 1 : 0
  const random = rng(day * 61 + round * 8999)
  const slots: (Art | null)[] = Array(lenses.length * 2).fill(null)
  const reserved = new Set<string>()
  for (let i = 0; i < slots.length; i++) {
    const held = previous?.slots[i]
    if (
      held &&
      previous?.pins.includes(held.id) &&
      pool[i % 2].includes(held) &&
      !reserved.has(held.id)
    ) {
      slots[i] = held
      reserved.add(held.id)
    }
  }
  const pins = [...reserved]
  // Personalization should be free to select the best matches already on
  // display. A normal refresh favors new work over everything except pins.
  const refreshing = previous && Boolean(previous.profile) === Boolean(profile)
  const shown = new Set(refreshing ? prints(previous) : [])
  const candidates = (i: number): (Art | null)[] => {
    if (slots[i]) return [slots[i]]
    const available = pool[i % 2].filter((a) => !reserved.has(a.id))
    return available.length ? available : [null]
  }
  const score = (a: Art | null, i: number) => {
    if (!a || slots[i]) return 0
    const affinity = profile
      ? 1 - Math.sqrt(a.v.reduce((sum, x, k) => sum + (x - profile[k]) ** 2, 0) / 8)
      : 0
    return 2.5 * affinity - (shown.has(a) ? 5 : 0) - (refreshing && previous.slots[i] === a ? 2 : 0)
  }
  for (const [j, lens] of lenses.entries()) {
    const i = 2 * j,
      left = candidates(i),
      right = candidates(i + 1)
    let best = -Infinity
    let pair: (Art | null)[] = []
    for (const a of left)
      for (const b of right) {
        const contrast = a && b ? Math.abs(a.v[lens.axis] - b.v[lens.axis]) : 0
        const value = contrast + random() * (profile ? 0.14 : 0.55) + score(a, i) + score(b, i + 1)
        if (value > best) {
          best = value
          pair = [a, b]
        }
      }
    pair.forEach((art, k) => {
      slots[i + k] = art
      if (art) reserved.add(art.id)
    })
  }
  const prior = previous?.focus ?? 0
  const focus =
    slots[prior * 2] || slots[prior * 2 + 1]
      ? prior
      : Math.max(0, Math.floor(slots.findIndex(Boolean) / 2))
  return { slots, pins, round, focus, profile }
}
