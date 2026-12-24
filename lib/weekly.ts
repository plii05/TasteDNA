import type { Board } from '../app/Boards'
import { all, byId, personalized } from './gallery'
import type { Art } from './engine'
import { oklab } from './colorMatch'
import { eligible } from './recipes'
import { projectName } from './space'
import { rng } from './evalRanking'

// The swatch is an editorial color prompt. The swatches shown beside the prints
// are measured from each photograph and may differ from this reference color.
const themes = [
  [
    '#447FA7',
    '风吹过海面',
    'Wind on water',
    '从近处的一抹蓝，看到远处几乎消失的地平线。',
    'Follow a patch of blue out to a nearly invisible horizon.',
  ],
  [
    '#BB5141',
    '朱红落款',
    'Signed in red',
    '有时只要很小的一笔红，就能改变视线的落点。',
    'Notice how even a small mark of red gives the eye somewhere to land.',
  ],
  [
    '#738456',
    '叶片的背面',
    'Under a leaf',
    '找找那些不显眼的绿。它们藏在阴影里，还是占据了整幅画面？',
    'Look for a quiet green. Does it hide in shadow or fill the frame?',
  ],
  [
    '#D39B44',
    '午后的琥珀',
    'Amber hours',
    '留意暖黄经过不同材质时，哪里发亮，哪里变暗。',
    'See how amber catches the light on one surface and sinks into another.',
  ],
  [
    '#464763',
    '暮色将至',
    'Into dusk',
    '在蓝与紫的交界处，看轮廓怎样慢慢融进背景。',
    'Watch edges fade into the background where blue meets violet.',
  ],
  [
    '#D49C9A',
    '一封粉色的信',
    'Letters in rose',
    '把粉色放在灰、棕和白旁边，看看它的温度如何改变。',
    'Read the shifts in warmth as pink meets grey, brown or white.',
  ],
  [
    '#46847F',
    '潮汐之间',
    'Between tides',
    '把目光留给蓝绿之间的细微变化，试着找出最接近水面的颜色。',
    'Trace the shifts from blue to green. Which shade reminds you of water?',
  ],
  [
    '#AB6C45',
    '陶土与火',
    'Clay and fire',
    '从一块暖棕色开始，留意粗糙的边缘和柔和的反光。',
    'Start with warm brown. Look for rough edges and gentle reflections.',
  ],
  [
    '#9EA9BB',
    '薄雾来信',
    'Soft horizons',
    '当画面褪去浓烈的颜色，远近还能靠什么分辨？',
    'When intense color fades, what still gives an image depth?',
  ],
  [
    '#733F53',
    '莓果与暗影',
    'Berry shadows',
    '找找最暗的地方，看看深红怎样过渡到黑。',
    'Look into the darkest corners and follow the red as it turns to black.',
  ],
  [
    '#BFB48B',
    '麦田边上',
    'Edge of a field',
    '让目光从浅金色出发，找出色彩里最接近纸张的部分。',
    'Move from pale gold toward the softest shades of paper.',
  ],
  [
    '#4C5B49',
    '林间停留',
    'Forest pause',
    '在深绿中停一会儿，观察明暗如何勾出层次。',
    'Pause in the dark greens and notice how light separates the layers.',
  ],
] as const

// Convert the local calendar date, not an elapsed count of 24-hour intervals.
// This also keeps the same edition through daylight-saving changes.
const day = 86400000
const epoch = Date.UTC(2024, 0, 1)
export function weekKey(now: number) {
  const d = new Date(now)
  const monday = new Date(
    Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)),
  )
  return monday.toISOString().slice(0, 10).replaceAll('-', '')
}
function dateOf(key: string) {
  return Date.UTC(+key.slice(0, 4), +key.slice(4, 6) - 1, +key.slice(6, 8))
}
export function weekInfo(key: string, zh: boolean) {
  const monday = dateOf(key)
  const slot = Math.floor((monday - epoch) / (7 * day))
  const [ink, cn, en, intro, line] =
    themes[((slot % themes.length) + themes.length) % themes.length]
  const end = new Date(monday + 6 * day).toISOString().slice(0, 10).replaceAll('-', '.')
  const start = key.slice(0, 4) + '.' + key.slice(4, 6) + '.' + key.slice(6)
  const stamp = start + ' – ' + (end.slice(0, 4) === key.slice(0, 4) ? end.slice(5) : end)
  return { key, ink, title: zh ? cn : en, intro: zh ? intro : line, stamp, start }
}

export function closestInk(art: Art, ink: string) {
  const target = oklab(ink)
  const near = art.palette.map((swatch, i) => {
    const [l, a, b] = oklab(swatch)
    return { swatch, cost: Math.hypot(l - target[0], a - target[1], b - target[2]) + i * 0.004 }
  })
  return near.sort((a, b) => a.cost - b.cost)[0]
}

export type WeeklyInput = {
  key: string
  positive: Art[]
  target: number[]
  hidden: string[]
  muted: string[]
  boards: Board[]
}
export type Draft = { key: string; ids: string[]; personal: boolean; round: number; seen: string[] }
export function issue(input: WeeklyInput, previous?: Draft): Draft {
  const { key, positive, target, hidden, muted, boards } = input
  const source = eligible(all, hidden, muted)
  const liked = eligible(positive, hidden, muted)
  const personal = liked.length > 0
  const prior = previous?.key === key ? previous : undefined
  const seen = new Set(prior?.seen)
  const round = (prior?.round ?? -1) + 1
  const saved = new Set(boards.filter((b) => b.id.startsWith('week-')).flatMap((b) => b.ids))
  const familiar = new Set(positive.map((a) => a.id))
  const ink = weekInfo(key, false).ink
  const rand = rng(+key + round * 7411)
  const sorted = source.map((a) => ({ a, d: closestInk(a, ink).cost })).sort((a, b) => a.d - b.d)
  // Prefer prints that haven't appeared this session. Start with the nearest
  // colors and rank those works again for the reader, retaining subject variety.
  const result: Art[] = []
  for (const repeat of [false, true]) {
    const pool = sorted.filter(({ a }) => seen.has(a.id) === repeat).slice(0, 96)
    const ranked = personal
      ? personalized(
          pool.map((r) => r.a),
          target,
          liked,
          [],
          0.22,
        )
      : []
    const rank = new Map(ranked.map((a, i) => [a.id, i]))
    const scored = pool.map(({ a, d }, i) => ({
      a,
      cost:
        d * 2 +
        i * 0.001 +
        (rank.get(a.id) ?? 0) * 0.0016 +
        rand() * 0.059 +
        (familiar.has(a.id) ? 0.22 : 0) +
        (saved.has(a.id) ? 0.1 : 0),
    }))
    while (result.length < 6 && scored.length) {
      const score = (item: (typeof scored)[number]) =>
        item.cost + 0.12 * result.filter((a) => a.cat === item.a.cat).length
      scored.sort((a, b) => score(a) - score(b))
      result.push(scored.shift()!.a)
    }
    if (result.length === 6) break
  }
  const ids = result.map((a) => a.id)
  const history = new Set([...seen, ...ids])
  return { key, ids, personal, round, seen: history.size >= source.length ? ids : [...history] }
}

export function issueBoard(
  key: string,
  ids: string[],
  boards: Board[],
  zh: boolean,
  now: number,
): Board | undefined {
  const clean = [...new Set(ids)].filter((id) => Object.hasOwn(byId, id)).slice(0, 6)
  if (!clean.length) return
  const { title, intro, start, ink } = weekInfo(key, zh)
  const base = 'week-' + key + '-'
  while (boards.some((b) => b.id === base + now)) now++
  return {
    id: base + now,
    ids: clean,
    name: projectName(start + ' · ' + title, title, boards),
    projectOnly: true,
    note: (zh ? '灵感周刊' : 'Taste Weekly') + ' · ' + ink.toUpperCase() + '\n' + intro,
  }
}
export function issues(boards: Board[], today: string, hidden: string[], muted: string[]) {
  const visible = new Set(eligible(all, hidden, muted).map((a) => a.id))
  return boards
    .flatMap((b) => {
      const key = /^week-(\d{8})-\d+$/.exec(b.id)?.[1]
      if (!key || key > today || key < '19000101') return []
      const date = new Date(dateOf(key))
      if (date.getUTCDay() !== 1 || date.toISOString().slice(0, 10).replaceAll('-', '') !== key)
        return []
      return [
        { key, id: b.id, name: b.name, ids: b.ids.filter((id) => visible.has(id)).slice(0, 6) },
      ]
    })
    .reverse()
    .sort((a, b) => b.key.localeCompare(a.key))
}

export function coverFirst(ids: string[], id: string) {
  if (!ids.includes(id)) return ids
  return [id, ...ids.filter((k) => k !== id)]
}
