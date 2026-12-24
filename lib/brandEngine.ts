import type { Art } from './engine'
import { axes, vectors } from './gallery'
import { nearestClipScores } from './clipScores'
import { normalizeHex, oklab } from './colorMatch'
import { toneName } from './photoInsights'
import { margin, type BrandColors, type Kit } from './brandTypes'

type Request = {
  pool: Art[]
  positive: Art[]
  target?: number[]
  zh: boolean
  round: number
  reference?: string[]
}
type Suggestion = {
  kit: Kit
  ids: string[]
  reasons: string[]
  keywords: string[]
  personal: boolean
}
function luminance(code: string) {
  const linear = (i: number) => {
    const x = parseInt(code.slice(i, i + 2), 16) / 255
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5)
}
export function contrast(ink: string, paper: string) {
  const a = normalizeHex(ink),
    b = normalizeHex(paper)
  if (!a || !b) return 0
  const x = luminance(a),
    y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
export function readable(ink: string, paper: string) {
  if (contrast(ink, paper) >= 4.5) return normalizeHex(ink)
  return contrast('#fff', paper) > contrast('#000', paper) ? '#ffffff' : '#000000'
}

type Pair = [string, string]
type Edition = {
  title: Pair
  ids: string[]
  style: Omit<Kit, 'name'>
  tags: Pair[]
}
// The introductory editions are fixed sets of actual works, never attributed to a visitor.
const editions: Edition[] = [
  {
    title: ['潮汐手记', 'Tidal Notes'],
    ids: ['n61030', 'a24622', 'n61169', 'n61175'],
    style: {
      colors: ['#f8f6ed', '#153438', '#0b5f77', '#9bc6c1', '#e87147'],
      face: 'editorial',
      composition: 'split',
      space: 'regular',
      align: 'left',
    },
    tags: [
      ['海岸', 'Coast'],
      ['自然光', 'Daylight'],
      ['海蓝', 'Ocean blue'],
    ],
  },
  {
    title: ['沙丘来信', 'Dune Letters'],
    ids: ['n61018', 'a20707', 'n61154', 'n61021'],
    style: {
      colors: ['#f9ecdc', '#49261d', '#ac4f30', '#e2b580', '#416474'],
      face: 'book',
      composition: 'frame',
      space: 'airy',
      align: 'center',
    },
    tags: [
      ['沙丘', 'Dunes'],
      ['暖色', 'Warm'],
      ['肌理', 'Texture'],
    ],
  },
  {
    title: ['城市折面', 'City Facets'],
    ids: ['a4573', 'a10461', 'a14854', 'a7345'],
    style: {
      colors: ['#111b27', '#e7eef1', '#8fb7ce', '#465972', '#e5d459'],
      face: 'sans',
      composition: 'gallery',
      space: 'compact',
      align: 'left',
    },
    tags: [
      ['建筑', 'Architecture'],
      ['几何', 'Geometry'],
      ['冷色', 'Cool'],
    ],
  },
  {
    title: ['山林来风', 'Forest Air'],
    ids: ['n61042', 'n61035', 'n61078', 'n61086'],
    style: {
      colors: ['#eaefde', '#1b332c', '#3a624c', '#bac59b', '#b26b46'],
      face: 'editorial',
      composition: 'frame',
      space: 'regular',
      align: 'center',
    },
    tags: [
      ['森林', 'Forest'],
      ['自然', 'Organic'],
      ['宁静', 'Quiet'],
    ],
  },
]
const at = (zh: boolean) => (p: Pair) => p[zh ? 0 : 1]
const blank = () => Array<number>(8).fill(0.5)
function mean(works: Art[]) {
  if (!works.length) return blank()
  return blank().map((_, i) => works.reduce((n, a) => n + a.v[i], 0) / works.length)
}
function distance(a: number[], b: number[]) {
  return Math.sqrt(a.reduce((d, x, i) => d + (x - b[i]) ** 2, 0) / a.length)
}
function blend(a: number[], b: number[], amount: number) {
  return a.map((v, i) => v * (1 - amount) + b[i] * amount)
}
// Rank against the full profile, then anchor supporting images to the lead's
// visual character. A new round changes the lead among nearby candidates.
function select(pool: Art[], seeds: Art[], v: number[], likes: Set<string>, round: number) {
  if (seeds.length === 4) return seeds
  const work = seeds.slice()
  const used = new Set(work.map((a) => a.id))
  const rank = (target: number[]) => {
    const candidates = pool.filter((a) => !used.has(a.id))
    const seeds = work.map((a) => vectors[a.id]).filter(Array.isArray)
    const embeddings = candidates.map((a) => vectors[a.id])
    const similarity =
      seeds.length && embeddings.every(Array.isArray)
        ? nearestClipScores(embeddings, seeds)
        : undefined
    return candidates
      .map((a, i) => ({
        a,
        cost: distance(a.v, target) - (likes.has(a.id) ? 0.065 : 0) - 0.36 * (similarity?.[i] ?? 0),
      }))
      .sort((a, b) => a.cost - b.cost || a.a.id.localeCompare(b.a.id))
      .map((k) => k.a)
  }
  if (!work.length && pool.length) {
    const best = rank(v)
    const lead = best[round % Math.min(12, best.length)]
    work.push(lead)
    used.add(lead.id)
  }
  const rest = rank(blend(v, mean(work), 0.38))
  const skip = Math.min(Math.max(0, rest.length - (4 - work.length)), (round % 4) * 2)
  return work.concat(rest.slice(skip, skip + 4 - work.length))
}

function tint(hex: string, base: string, ratio: number) {
  return (
    '#' +
    [1, 3, 5]
      .map((i) => {
        const lo = parseInt(hex.slice(i, i + 2), 16),
          hi = parseInt(base.slice(i, i + 2), 16)
        return Math.round(lo + (hi - lo) * ratio)
          .toString(16)
          .padStart(2, '0')
      })
      .join('')
  )
}
function palette(works: Art[], dark: boolean, variation: number): BrandColors {
  const codes = Array.from(
    new Set(works.flatMap((a) => a.palette.map(normalizeHex).filter(Boolean))),
  )
  if (!codes.length) codes.push('#486371')
  // Keep the dominant hue. Favor more vivid samples near the middle of the
  // lightness range. Very bright or very dark swatches can still tint the paper.
  const points = codes
    .map((hex, i) => {
      const [l, a, b] = oklab(hex)
      return { hex, l, a, b, score: Math.hypot(a, b) - 0.16 * Math.abs(0.56 - l) - i * 0.0017 }
    })
    .sort((x, y) => y.score - x.score)
  const pick = points[variation % Math.min(3, points.length)]
  const base = dark ? '#101317' : '#fcfcf9'
  const black = '#151921',
    white = '#fffefa'
  const primary =
    pick.l < 0.37
      ? tint(pick.hex, white, 0.28)
      : pick.l > 0.78
        ? tint(pick.hex, black, 0.32)
        : pick.hex
  const paper = tint(primary, base, 0.925)
  // The main color is also used for small subtitles. Move it only as far
  // as necessary toward the text color to reach the same readability target.
  let title = primary
  for (let i = 1; i <= 20 && contrast(title, paper) < 4.5; i++) {
    title = tint(primary, dark ? white : black, i / 20)
  }
  const ink = tint(primary, dark ? white : black, 0.855)
  const secondary = tint(primary, paper, 0.58)
  const accentScore = (p: typeof pick) =>
    Math.hypot(p.a - pick.a, p.b - pick.b) - 0.2 * Math.abs(0.58 - p.l)
  const accent = points.sort((a, b) => accentScore(b) - accentScore(a))[0]
  const spot =
    accentScore(accent) > 0.065 && contrast(accent.hex, paper) > 1.5
      ? accent.hex
      : pick.b > 0
        ? dark
          ? '#9dcbdf'
          : '#376683'
        : dark
          ? '#ffab70'
          : '#c85a33'
  return [paper, readable(ink, paper), title, secondary, spot]
}

function design(works: Art[], v: number[], round: number, zh: boolean) {
  const variation = round % 3
  const colors = palette(works, v[2] < 0.41, variation)
  const modern = v[5] * 0.7 + v[6] * 0.3
  const type: Kit['face'][] =
    modern > 0.57
      ? ['sans', 'editorial', 'book']
      : modern < 0.42
        ? ['book', 'editorial', 'sans']
        : ['editorial', 'sans', 'book']
  const composition: Kit['composition'][] =
    v[3] > 0.6 || v[7] > 0.64
      ? ['gallery', 'split', 'frame']
      : v[4] > 0.57 || v[3] < 0.39
        ? ['frame', 'gallery', 'split']
        : ['split', 'frame', 'gallery']
  const face = type[variation]
  const space = v[3] < 0.4 ? 'airy' : v[3] > 0.62 ? 'compact' : 'regular'
  const align = v[4] > 0.56 ? 'center' : 'left'
  const ending: Record<Kit['composition'], Pair> = {
    frame: ['映像', 'Frames'],
    gallery: ['图谱', 'Atlas'],
    split: ['手记', 'Notes'],
  }
  const layout = composition[variation]
  const tone = toneName(colors[2], zh)
  const prefix: Record<string, string> = {
    墨黑: '水墨',
    柔白: '月白',
    浅灰: '霜灰',
    中灰: '烟灰',
    炭灰: '石墨',
    蓝灰: '雾蓝',
    灰绿: '青苔',
    粉灰: '藕粉',
    暖灰: '亚麻',
    深棕: '胡桃',
    棕褐: '赭石',
    米色: '细沙',
    粉红: '蔷薇',
    红色: '绯红',
    砖红: '陶土',
    橘红: '朱砂',
    橙色: '琥珀',
    黄色: '金盏',
    绿色: '林间',
    深青: '松石',
    青色: '青瓷',
    深蓝: '靛蓝',
    蓝色: '海蓝',
    紫色: '藤紫',
  }
  const name = zh ? (prefix[tone] ?? tone) + ending[layout][0] : tone + ' ' + ending[layout][1]
  const kit: Kit = { name, colors, face, composition: layout, space, align }
  const labels = axes(zh)
  const traits = v
    .map((x, i) => ({ weight: Math.abs(x - 0.5), name: labels[i][Number(x > 0.5)] }))
    .sort((a, b) => b.weight - a.weight)
  const keywords = Array.from(
    new Set([tone, ...traits.filter((t) => t.weight > 0.04).map((t) => t.name)]),
  ).slice(0, 3)
  return { kit, keywords }
}

function note(kit: Kit, zh: boolean) {
  const t = at(zh)
  const type = {
    sans: t([
      '标题与正文都用无衬线体，靠字重分层。',
      'Use sans serif throughout, with a heavier headline.',
    ]),
    editorial: t([
      '衬线标题搭配无衬线正文，让两个层级一眼可辨。',
      'A serif headline separates the title from the sans serif copy.',
    ]),
    book: t([
      '标题和正文都用衬线体，延续书页的节奏。',
      'Serifs carry the rhythm of a printed page from title to text.',
    ]),
  }
  const layout = {
    frame: t(['边框突出主图', 'Frame the main image']),
    gallery: t(['多图并置，形成节奏', 'Set images side by side']),
    split: t(['图文分区', 'Give text and images separate space']),
  }
  const align = kit.align === 'center' ? t(['居中', 'center']) : t(['左对齐', 'left-align'])
  const pad = margin(kit) + '%'
  return [
    type[kit.face],
    t([
      layout[kit.composition] + '，文字' + align + '，基础边距取短边的 ' + pad + '。',
      layout[kit.composition] +
        ', ' +
        align +
        ' text and leave ' +
        pad +
        ' of the short edge as margin.',
    ]),
  ]
}

export function suggestKit({
  pool,
  positive,
  target,
  zh,
  round,
  reference = [],
}: Request): Suggestion {
  const t = at(zh)
  const step = Number.isSafeInteger(round) && round >= 0 ? round : 0
  const open = new Map(pool.map((a) => [a.id, a]))
  function accepted(ids: string[]) {
    return [...new Set(ids)].map((id) => open.get(id)).filter((a): a is Art => !!a)
  }
  const refs = accepted(reference).slice(0, 4)
  const liked = accepted(positive.map((a) => a.id))
  const profile =
    target?.length === 8 && target.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
      ? target
      : undefined
  const personal = !!pool.length && !refs.length && !!(liked.length || profile)
  const examples = editions.filter((e) => open.has(e.ids[0]))
  const demo =
    !personal && !refs.length && examples.length ? examples[step % examples.length] : undefined
  const seeds = demo ? accepted(demo.ids) : refs
  const aim = seeds.length ? mean(seeds) : !pool.length ? blank() : (profile ?? mean(liked))
  const selected = select(
    [...open.values()],
    seeds,
    aim,
    new Set(personal ? liked.map((a) => a.id) : []),
    step,
  )
  const ids = selected.map((a) => a.id)
  const basis = seeds.length ? seeds : selected
  const v = personal ? blend(aim, mean(basis), 0.25) : mean(basis)
  const { kit, keywords } = demo
    ? {
        kit: {
          name: t(demo.title),
          ...demo.style,
          colors: demo.style.colors.slice() as BrandColors,
        },
        keywords: demo.tags.map(t),
      }
    : design(basis, v, step, zh)
  const source = !ids.length
    ? t(['当前没有可用作品，先试用基础样式。', 'No visible works. A starter style is shown.'])
    : refs.length
      ? t([
          '以指定的 ' + refs.length + ' 张作品为依据，保留选图顺序。',
          'Style based on your ' +
            refs.length +
            ' selected ' +
            (refs.length === 1 ? 'image' : 'images') +
            ' in order.',
        ])
      : personal
        ? profile
          ? t([
              '按审美画像的八项视觉特征匹配选图。',
              'Matched to eight dimensions of your taste profile.',
            ])
          : t(['按你选过的作品匹配相近的画面。', 'Matched to works you previously picked.'])
        : demo
          ? t([
              '这组示例取自内置图库，可换成自己的选图。',
              'This sample uses the gallery. Choose images to personalize it.',
            ])
          : t([
              '从可用图库选取视觉特征接近的作品。',
              'Grouped visually similar works from the available gallery.',
            ])
  const main = toneName(kit.colors[2], zh),
    accent = toneName(kit.colors[4], zh)
  const colors = t([
    '以' +
      main +
      '为主色，用' +
      accent +
      '点缀，' +
      (luminance(kit.colors[0]) < 0.5 ? '深底衬浅字。' : '浅底衬深字。'),
    'Use ' +
      main.toLowerCase() +
      ' as the main color and ' +
      accent.toLowerCase() +
      ' for accents.',
  ])
  return { kit, ids, reasons: [source, colors, ...note(kit, zh)], keywords, personal }
}
