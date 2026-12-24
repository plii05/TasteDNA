import type { Art } from './engine'
import { all, byId, categories, personalized, vectors } from './gallery'
import { fill, eligible, seedRecipe } from './recipes'
import { rng, shuffle } from './evalRanking'

type Topic = 'color' | 'light' | 'shape'
export type Edition = {
  slug: string
  topic: Topic
  zh: string
  en: string
  copy: [string, string]
  ids: string[]
  inks: string[]
}
function set(
  slug: string,
  topic: Topic,
  zh: string,
  en: string,
  cn: string,
  english: string,
  ids: string,
  inks: string,
): Edition {
  return {
    slug,
    topic,
    zh,
    en,
    copy: [cn, english],
    ids: ids.split(' '),
    inks: inks.split(' ').map((v) => '#' + v),
  }
}
// The five inks are art-directed, separate from each photograph’s measured palette.
export const edits = [
  set(
    'ink-and-tide',
    'color',
    '海潮与朱砂',
    'Tide & vermilion',
    '从海报上卷起的鱼尾，看到富士山的赤色山脊。沿着蓝色找下去，看看红色在纸上、海边与餐桌上各占了多大一块。',
    'Follow the sweep of a fish’s tail to the red slope of Mount Fuji. Watch how much space red takes against blue, from a printed page to the dinner table.',
    'g9367027 r111654 n61032 l24854 g9361418 r172894',
    '153952 377e96 abc5bf f4e8cb cc4935',
  ),
  set(
    'bloom',
    'light',
    '花开有时',
    'In bloom',
    '睡莲浮在水面上，白樱藏在逆光里。选一枝鲜花靠近窗边，让影子也成为花束的一部分。',
    'Water lilies scatter across the pond. White blossoms dissolve into the light. Move a single stem near a window to bring its shadow into the arrangement.',
    'r136510 n61023 l13217 g141146 r143237 l3535',
    '273d38 667f67 9399b5 e8ddc5 d09ca1',
  ),
  set(
    'desert',
    'shape',
    '沙丘的弧线',
    'Desert curves',
    '在沙丘的背光处找一条弧线，再看看它如何出现在杂志封面、果实与画笔下。把轮廓放大，试着只留两块颜色。',
    'Trace the shadow of a dune, then look for that curve in a cover, a piece of fruit and a brushstroke. Crop in until only two fields of color remain.',
    'n61018 g9219473 l7486 n61021 r141639 g91122517',
    '252e40 5e4644 ac5940 e09860 ebd4b4',
  ),
  set(
    'morning',
    'light',
    '第一杯光',
    'First light',
    '从铜壶的反光到桌边的一小块亮面，留意清晨的光怎样划过器物。暗处不必照亮。',
    'From a glint on a copper kettle to a sliver of light across a table, follow morning light over familiar objects. Leave the shadows intact.',
    'l10028 l14330 r155860 l24406 l18757 r128074',
    '191e22 43433a 836143 b78e66 e8dcc3',
  ),
  set(
    'vermilion',
    'color',
    '朱红与海风',
    'Red by the sea',
    '让红裙、灯塔和一把椅子在画面里彼此呼应。搭配时先铺开大面积的海蓝，只留一处红色。',
    'A red dress, a lighthouse and a chair echo each other. Give blue room to breathe, then add one red accent.',
    'f13887 p7523 s20161 a20015 p8869 a21024',
    '274b53 629793 d6cec0 e06236 a61922',
  ),
  set(
    'citrus',
    'color',
    '柠檬色午后',
    'Citrus afternoon',
    '抬头找一面迎光的墙，低头看一双鞋落下的影子。让明黄在天空和白色衣角之间跳出来。',
    'Follow a sunlit wall up to the sky, then look down at the shadows underfoot. White and blue make the yellow sing.',
    'a24917 f23676 p25024 p10467 a24919 s50002',
    '83bde3 eee8d6 edbf50 d78d23 75522d',
  ),
  set(
    'stillness',
    'light',
    '窗边慢时光',
    'Slow mornings',
    '收起顶灯，让光从一侧进来。柔软的床单、浅色的衣服和木桌，会留下三种不同的白。',
    'Turn off the overhead light. In side light, pale linen, a cotton shirt and a wooden table each reveal a different white.',
    's50003 p3676 f19780 s50098 s50035 p1749',
    'f4f0e6 ddcbb2 c69c73 936649 4b3932',
  ),
  set(
    'noir',
    'shape',
    '黑白节拍',
    'In black & white',
    '拿掉色彩之后，衣服的轮廓和楼梯的边线都更清楚了。让一张曲线构图隔开两张直线构图。',
    'Without color, the cut of a jacket and the edges of a staircase stand out. Break up two angular frames with a curve.',
    'f4316 a10461 a7345 f24750 a24718 s5762',
    '151516 454547 827f7b c1bdb8 f1f0ef',
  ),
  set(
    'rain',
    'light',
    '雨夜霓虹',
    'After the rain',
    '雨后挑一条有橱窗的街。把灯牌留在画面边缘，让倒影、玻璃和人物接住颜色。',
    'Choose a street with shop windows after rain. Keep the sign at the edge so its color falls on glass, pavement and faces.',
    'a11893 f10552 p4572 a14802 p20712 s50006',
    '111720 29516b 588993 b65150 f4cdbc',
  ),
  set(
    'leaf',
    'color',
    '绿意入室',
    'Garden rooms',
    '把窗外的一层绿带进屋。用枝叶挡住画面的一角，再搭配木色和亚麻，给视线留一处空白。',
    'Bring green in from the garden. Frame one corner with leaves and leave a quiet space between wood and linen.',
    'f24743 s50014 p21220 f24835 s50021 s50019',
    '273a27 617550 a8b78e e0daca af8960',
  ),
  set(
    'pink',
    'color',
    '粉色余温',
    'Petal pink',
    '在低饱和的粉墙和衣料之间，加一朵颜色更深的花。把同一色系的深浅变化留给不同材质。',
    'Add a deep bloom between pale plaster and soft fabric. Let each texture carry a different shade of pink.',
    'p6745 a17356 f4001 p9843 s16332 p7652',
    '542d37 935464 c18996 deb9b6 f0e7dc',
  ),
  set(
    'grid',
    'shape',
    '城市切面',
    'City in pieces',
    '用窗格、外廊和街道的斜线做分割。拍建筑时等一个人走进画面，尺度就清楚了。',
    'Let windows, balconies and diagonals divide the frame. Wait for one passerby to bring the scale of a building into focus.',
    'a10920 a23439 f12760 a4108 a20899 a23378',
    '2f383a 545e63 9d9b94 d8d7d0 b57361',
  ),
  set(
    'dusk',
    'light',
    '日落之前',
    'Before sundown',
    '太阳快落下时，把人放远一点，保留完整的天空。等暖色沉到地平线附近，再收进下一张画面。',
    'As the sun drops, step back from your subject. Keep the sky intact and watch the warm tones settle on the horizon.',
    'f13795 p6676 p11870 p18478 p19970 a12342',
    '362e32 864638 ca6833 f4b462 f7dabe',
  ),
  set(
    'waterline',
    'shape',
    '沿海平线',
    'Waterline',
    '试着让三张海景的水平线出现在同一高度。换成泳池的边缘或长裙的下摆，继续这一条线。',
    'Align the horizons across three seascapes. Carry the line through a pool edge or the hem of a dress.',
    'f22312 p870 a24622 p3422 f12205 p4309',
    '2b4b5f 508092 9cbbb8 e3d4b4 b39373',
  ),
  set(
    'mist',
    'light',
    '山间留白',
    'Mountains in mist',
    '从最远的山脊看到身边的树梢。给灰白的雾留出足够面积，用近处的一笔深色压住画面。',
    'Look from the distant ridge to the nearest branch. Leave space for the mist, with a dark foreground to anchor the view.',
    'p11869 p3438 p9408 p1984 p1986 a10254',
    '273330 566561 97a8aa d7d9d8 e8dcd2',
  ),
  set(
    'arches',
    'shape',
    '拱门之内',
    'Through the arch',
    '从一道门向里看，下一道门就成了画框。让对称的空间一张接一张，最后用一束侧光打破节奏。',
    'Look through one doorway to frame the next. Repeat the symmetry across the series, then interrupt it with side light.',
    's21832 a21035 a24439 a16535 s24047 s50113',
    '432d22 875337 b98b62 dec29e f1e3c8',
  ),
]
export const edition = (slug: string) => edits.find((e) => e.slug === slug)
export function localDay(date: Date) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()
}
// No device identity or third-party requests. Within a visit swaps exhaust the unseen pool first.
export function dailySelection(
  day: number,
  round: number,
  history: string[],
  hidden: string[],
  muted: string[],
  seen: string[],
  positive: Art[],
  target?: number[],
) {
  const ruledOut = new Set([...seen, ...positive.map((a) => a.id)])
  const candidates = eligible(all, hidden, muted).filter((a) => !ruledOut.has(a.id))
  const recent = new Set(history)
  const rand = rng(day + round * 119)
  const ranking =
    target && positive.length ? personalized(candidates, target, positive, [], 0.35) : candidates
  const result: Art[] = []
  for (const repeat of [false, true]) {
    const pool = ranking.filter((a) => recent.has(a.id) === repeat)
    const cats = shuffle(categories, rand)
    for (const cat of cats) {
      if (result.length === categories.length) break
      if (result.some((a) => a.cat === cat)) continue
      const same = pool.filter((a) => a.cat === cat)
      const limit = target ? Math.min(6, same.length) : same.length
      if (limit) result.push(same[Math.floor(rand() * limit)])
    }
    const options = pool.filter((a) => !result.includes(a))
    result.push(
      ...shuffle(target ? options.slice(0, 18) : options, rand).slice(
        0,
        categories.length - result.length,
      ),
    )
    if (result.length === categories.length) break
  }
  return result
}

export function related(e: Edition, hidden: string[], muted: string[], anchor?: Art) {
  const seeds = anchor ? [anchor] : e.ids.map((id) => byId[id])
  const candidates = eligible(all, hidden, muted).filter((a) => !e.ids.includes(a.id))
  const similarities = candidates.map((a) => ({
    a,
    score: Math.max(
      ...seeds.map((b) => vectors[a.id].reduce((s, x, i) => s + x * vectors[b.id][i], 0)),
    ),
  }))
  return similarities
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((r) => r.a)
}

export function openRecipe(ids: string[], hidden: string[], muted: string[]) {
  const pool = eligible(all, hidden, muted)
  const picks = pool.filter((a) => ids.includes(a.id))
  const target = picks.length
    ? picks[0].v.map((_, i) => picks.reduce((s, a) => s + a.v[i], 0) / picks.length)
    : undefined
  const r = seedRecipe(target)
  const complete = fill({ ...r, ids, pinned: ids }, pool)
  return { ...complete, pinned: complete.pinned.slice(0, 2) }
}

export type Constraints = {
  shape?: 'tall' | 'wide' | 'square'
  tone?: 'light' | 'dark' | 'warm' | 'cool'
  savedOnly?: boolean
  fresh?: boolean
}
export function refine(items: Art[], filters: Constraints, saved: string[], seen: string[]) {
  const favorites = new Set(saved),
    used = new Set(seen)
  return items.filter((a) => {
    const shape = a.w / a.h < 0.8 ? 'tall' : a.w / a.h > 1.25 ? 'wide' : 'square'
    return (
      (!filters.shape || shape === filters.shape) &&
      (!filters.savedOnly || favorites.has(a.id)) &&
      (!filters.fresh || (!used.has(a.id) && !favorites.has(a.id))) &&
      (!filters.tone ||
        { light: a.v[2] >= 0.66, dark: a.v[2] <= 0.34, warm: a.v[1] >= 0.66, cool: a.v[1] <= 0.34 }[
          filters.tone
        ])
    )
  })
}

// Preserve the input order in the DOM and let every next work start in the
// shortest column, keeping early recommendations on the first screen.
export function masonry(items: Art[], width: number, shape: 'natural' | 'contact' = 'natural') {
  const narrow = width < 600
  const columns = narrow ? 2 : width < 940 ? 3 : 4
  const gap = narrow ? 10 : 16
  const w = Math.max(1, (width - gap * (columns - 1)) / columns)
  const offsets = Array<number>(columns).fill(0)
  const rects = items.map((a) => {
    const col = offsets.indexOf(Math.min(...offsets))
    const h = shape === 'contact' ? w : (w * a.h) / a.w
    const box = { top: offsets[col], left: (gap + w) * col, width: w, height: h }
    offsets[col] += h + gap
    return box
  })
  return { height: Math.max(0, Math.max(...offsets) - gap), rects }
}
