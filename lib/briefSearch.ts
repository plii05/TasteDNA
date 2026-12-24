// Local search for creative briefs. Reuse the catalog parser for full titles,
// artists and exclusions. New phrases distinguish intended uses (e.g.
// a phone wallpaper) from objects depicted (e.g. patterned wallpaper).
import type { Art } from './engine'
import {
  all,
  byVector,
  category,
  interpretSearch,
  label,
  personalized,
  tags,
  terms,
} from './gallery'
import { createSearchParser, searchFacet, type SearchParts } from './search'
import { applyTextFilters, rankTitleMatches, searchLabel } from './searchResults'
import { catalogNames, normalize } from './searchCatalog'
import { eligible } from './recipes'
import { refine } from './edits'
import { oklab } from './colorMatch'

export type BriefInput = {
  query: string
  positive: Art[]
  target: number[]
  hidden: string[]
  muted: string[]
  zh: boolean
  personal: boolean
}

const ids = (text: string) => new Set(text.trim().split(/\s+/))
// Editorial figure index checked against the local prints. Include depicted
// figures, swimmers and close-ups of hands. Ambiguous distant figures should
// not surface on either side of a people filter.
const figures = ids(`
p24705 p11869 p1029 p4309 p24960 p3438 p20872 p15484 p4310 p9408 p11823 p11861 p20712 p701 p23489 p9843 p1570 p1973
a11893 a24439 a11887 a21040 a21024 a15694 a16535 a24824 a24718 a13890 a14802 a4288 a10358 a24622
s50006 s50077 s50083 s24628 s24047 s16062 s23257
n61020 n61168 n61171
l10028 l21751 l24406 l24854 l10659 l21522 l14151 l17953 l19517 l18232 l7129 l19731 l9 l6392 l20145 l21493 l2592 l10874
r135299 r172828 r155860 r103244 r128394 r131338 r128074 r111676 r125249 r152444 r150083 r108452 r140161 r120225 r102578 r81391 r160136 r122351 r131337 r156813 r126086 r135382 r148297 r147938 r152499 r128072 r151904 r101861 r127571 r91231 r152505 r167142 r130163 r74228 r136950
g224572 g9192628 g91124875 g9619603 g9219473 g91123507 g949018 g9361418 g91100926 g91122791 g91071300 g91123519 g9192656 g91070994 g91070986 g9171432 g9361092 g9171278 g9274201 g924352 g9198038 g9171174 g91071306 g953172 g91123237 g9171310 g91124664 g9907978 g9361116 g9274507 g91123543 g952273 g91123111 g9908044 g9435183 g953244 g9219309 g9435097 g91081485 g9193052 g91147150
`)
const unclear = ids(
  `p11927 p11090 a4563 a21035 a10855 a13898 a15425 a18729 a17063 a12507 a6668 s1979 s22558 l25111 l18757 l8032 n61026 n61133 n61175 r142579 r129859 r149413 r141168 r124814 r145426 r172815 r152490 r119728 r128392 r142642 r134072 r167560 r111470 r136464 r156858 g9360938 g91314905`,
)
const person = (a: Art) => (a.cat === 'fashion' && a.id !== 'f11464') || figures.has(a.id)

// Strong subject evidence for the most common briefs. A semantic query for
// woods can otherwise return wallpaper samples, grass or unrelated portraits.
// Each group stays available to CLIP for ranking within the curated subject.
const shore = ids(
  `p7523 p1029 p4309 p4287 p6061 p19970 p15484 p6676 p4310 p1198 p870 p3406 p3422 p11861 n61030 n61031 n61032 n61033 n61063 n61073 n61087 n61123 n61132 n61133 n61152 n61162 n61168 n61169 n61170 n61171 n61175 f12205 f22312 f24986 r125234 r144967 r106088 r150083 r149665 a12342`,
)
const subjects: Record<string, Set<string>> = {
  beach: shore,
  coastal: shore,
  sea: shore,
  flower: ids(
    `p24705 p16691 p20872 p6745 p7652 p13763 p15241 p50007 p50066 p1749 p11823 p9843 p19890 l13217 l6948 l4673 l25013 l3535 l3639 l6799 l3453 l1740 l6392 l7136 l2592 l10874 n61023 n61025 n61026 a11965 s50027 s50031 f22008 f12443 r136510 r140476 r143237 r172894 r147930 r149615 r136207 r115067 r123249 r130391 r135182 r149612 r173665 r152438 r132048 g155368 g141146 g194522 g141157 g141169 g141147 g9879477 g72480 g141138 g141168 g127613 g141139 g9193052`,
  ),
  forest: ids(
    `p1984 p21220 p3438 p4199 p23489 p1570 p1973 n61035 n61036 n61038 n61039 n61040 n61041 n61042 n61044 n61045 n61047 n61052 n61055 n61058 n61061 n61071 n61077 n61078 n61084 n61085 n61086 n61098 n61105 n61112 n61114 a10254 r129859 r125249 r160136 r149658 r156813 r172815 r128392 r134072 g9171310 g9193322`,
  ),
  city: ids(
    `p4572 p20508 p20712 a11893 a4563 a834 a6481 a10855 a15694 a15425 a16482 a4304 a14854 a24824 a10920 a14802 a23649 a4072 a2575 a5514 a18729 a12507 a11453 a5449 a15248 a4108 a8639 a18274 f12760 f8997 f8331 f975 f4959 f8593 r103244 r120225 r122351 r111470 r156858 r74228 g9907733 g91314905`,
  ),
  night: ids(
    `p4572 p20712 p1978 p20508 a11893 a834 a10855 a14802 a4072 a2575 a4304 a14854 f10552 f4383 f4401 f11155 n61061 n61141 n61145 n61147 r141639 r120225 r144967 r81391 r122351 r152490 r156858 g91123507`,
  ),
}
/** Only name a subject when every page is in that editorial collection. */
export function sharedSubject(works: Art[]) {
  if (!works.length) return
  return (['sea', 'forest', 'flower', 'night', 'city'] as const).find((key) =>
    works.every((art) => subjects[key].has(art.id)),
  )
}
type Filter = { name: [string, string]; query?: [string, string]; test: (a: Art) => boolean }
const filters: Record<string, Filter> = {
  people: { name: ['人物', 'People'], test: person },
  photos: { name: ['照片', 'Photos'], test: (a) => a.cat !== 'art' && a.cat !== 'design' },
  illustration: {
    name: ['绘画与设计', 'Art & design'],
    query: ['插画', 'Illustration'],
    test: (a) => a.cat === 'art' || a.cat === 'design',
  },
  phone: {
    name: ['手机壁纸 · 竖图', 'Phone wallpaper · Vertical'],
    query: ['手机壁纸', 'Phone wallpaper'],
    test: (a) => refine([a], { shape: 'tall' }, [], []).length > 0,
  },
  desktop: {
    name: ['桌面壁纸 · 横图', 'Desktop wallpaper · Horizontal'],
    query: ['桌面壁纸', 'Desktop wallpaper'],
    test: (a) => refine([a], { shape: 'wide' }, [], []).length > 0,
  },
  coverLayout: {
    name: ['封面用图 · 竖图', 'Cover image · Vertical'],
    query: ['做封面', 'Cover image'],
    test: (a) => refine([a], { shape: 'tall' }, [], []).length > 0,
  },
  posterLayout: {
    name: ['海报用图 · 竖图', 'Poster background · Vertical'],
    query: ['海报底图', 'Poster background'],
    test: (a) => refine([a], { shape: 'tall' }, [], []).length > 0,
  },
}
// Color words are retrieval hints. Only promote works with corresponding
// measured swatches, and use the same evidence when a color is excluded.
const colors = new Set(['black', 'white', 'red', 'pink', 'brown', 'yellow', 'green', 'blue'])
function family(hex: string): string {
  const [l, a, b] = oklab(hex)
  const c = Math.hypot(a, b)
  if (l < 0.23 && c < 0.04) return 'black'
  if (l > 0.9 && c < 0.035) return 'white'
  if (c < 0.037) return ''
  const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360
  if (h >= 190 && h < 278) return 'blue'
  if (h >= 120 && h < 190) return 'green'
  if (h >= 75 && h < 120 && l > 0.62) return 'yellow'
  if (h >= 34 && h < 85 && l <= 0.62) return 'brown'
  if ((h >= 320 || h < 24) && l > 0.66) return 'pink'
  if (h >= 350 || h < 35) return 'red'
  return ''
}
const swatches = new Map(all.map((a) => [a.id, a.palette.map(family)]))
export const hasColor = (a: Art, key: string) => swatches.get(a.id)?.includes(key) === true
const phrases: Record<string, string[]> = {
  people: [
    '人物',
    '人像',
    '人群',
    '行人',
    '路人',
    '人影',
    '人物照',
    'people',
    'person',
    'figures',
    'human figures',
    'portraits',
    'crowds',
    'pedestrians',
  ],
  photos: ['照片', '实拍', '实景照片', 'photo', 'photos', 'photographs', 'photograph'],
  illustration: ['插画', '插图', 'illustration', 'illustrations', 'illustrated'],
  phone: [
    '手机壁纸',
    '手机锁屏',
    '手机桌面',
    '锁屏壁纸',
    '手机背景',
    '竖屏壁纸',
    'phone wallpaper',
    'mobile wallpaper',
    'phone background',
    'lock screen',
    'iphone wallpaper',
  ],
  desktop: [
    '桌面壁纸',
    '电脑桌面',
    '电脑壁纸',
    '桌面背景',
    '横屏壁纸',
    'desktop wallpaper',
    'desktop background',
    'laptop wallpaper',
  ],
  coverLayout: [
    '封面用图',
    '做封面图',
    '做封面',
    '当封面',
    '作封面',
    '封面图',
    '封面背景',
    '做书封',
    '做杂志封面',
    'cover image',
    'cover photo',
    'for a cover',
    'as a cover',
    'for a book cover',
    'for a magazine cover',
  ],
  posterLayout: [
    '海报底图',
    '海报背景',
    '海报用图',
    '做海报背景',
    '做海报底图',
    '做海报',
    '做一张海报',
    '当海报',
    'poster background',
    'for a poster',
    'as a poster',
  ],
  'soft-focus': [
    '柔和的光线',
    '光线柔和',
    '柔和光线',
    '柔和的光',
    '柔和光',
    '柔和',
    '柔美',
    'soft lighting',
    'softly lit',
    'soft',
  ],
  serene: [
    '平和',
    '宁静感',
    '安静点',
    '静谧一点',
    '治愈系',
    '治愈感',
    'tranquil',
    'tranquility',
    'relaxing',
  ],
  minimal: ['多留白', '留白多', '简约风', '干净简约', '空旷', 'uncluttered', 'clean lines'],
  warm: ['温暖', '偏暖色', '暖一点', 'warmer'],
  cool: ['偏冷色', '冷一点', 'cooler'],
  night: ['入夜', '夜里的', '夜幕', 'at night', 'nighttime'],
  beach: ['海岸边', '沙滩边', '海边的', 'beaches', 'seaside'],
  city: ['城市风光', '都市风光', '城市风景', '城市街景', 'cities'],
  urban: ['都市感'],
  forest: ['林间', '林地', '树林里', 'forests'],
  flower: ['花草', '花园里的花', '花海', '花丛', 'florals', 'blossoms'],
  vintage: ['复古风', '怀旧风', '复古的', '老照片', 'old fashioned'],
  pastel: ['低饱和度', '低饱和度的', 'muted colors', 'muted colours', 'muted', 'low saturation'],
  saturated: ['高饱和度', '鲜艳', '高彩度', 'vivid', 'high saturation'],
  blue: ['蓝调', '偏蓝', '蓝绿色', '蓝色调', 'blue tones'],
  green: ['偏绿', '绿色调'],
  red: ['红色调'],
  pink: ['粉红', '粉红色'],
  monochrome: ['黑白照片', '黑白色', '黑白的', '黑白片', 'grayscale', 'greyscale'],
}
// Discard only complete conversational scaffolding. Sticky matching avoids
// exponential backtracking on long inputs with overlapping Chinese prefixes.
const filler =
  /[一二三四五六七八九十两\d]+张|一个|几幅|几种|一点儿|一点|点儿|一下|一组|一套|一些|想要|需要|想找|找找|想看|推荐|那种|这个|几张|多张|几幅|稍微|比较|尽量|最好|适合|作为|用作|用于|用来|风格|画面|看起来|色系|色调|类型|图片|图像|素材|作品|参考|灵感|带有|同时|但是|并且|偏向|[在拍请我想找有给帮来再选更做用当的点偏感些调张类图风吗吧呀啊呢和跟与带但要]/uy
const english =
  /^(?:i|like|want|would|looking|need|at|to|as|my|that|please|make|can|you|give|more|a|bit|few|any|with|some|slightly|very|really|get|show|me|find|something|pictures?|images?|inspiration|suitable|shots?)$/
function conversational(word: string) {
  if (english.test(word)) return true
  filler.lastIndex = 0
  while (filler.lastIndex < word.length) if (!filler.exec(word)) return false
  return true
}
// The legacy assistant keeps its vocabulary and ranking. The multimodal
// search supplies additional expressions without mutating the shared parser.
export function buildBriefReader(extra: Record<string, string[]> = {}) {
  const aliases = new Map<string, string>()
  const dictionary = { ...terms }
  for (const [id, names] of [...Object.entries(phrases), ...Object.entries(extra)])
    for (const name of names) {
      const key = 'brief' + aliases.size
      aliases.set(key, id)
      dictionary[key] = name
    }
  const parse = createSearchParser(dictionary)
  return function readBrief(query: string): SearchParts {
    const raw = normalize(query)
    const text = catalogNames.has(raw)
      ? raw
      : raw
          .replace(/(?:没有|无)(?:人物|人群|行人|人影|人像|路人|人(?!工|机))/gu, ' 不要 人物 , ')
          .replace(
            /(?:不要有|不要出现|不带有|没有出现|别有|避开|不要|不含|排除)(?:人物|人群|人像|行人|人影|路人|人(?!工|机))/gu,
            ' 不要 人物 ',
          )
          .replace(/\b(?:people[- ]free|no one)\b/g, ' without people , ')
    const parsed = parse(text)
    const keys = (list: string[]) => [...new Set(list.map((key) => aliases.get(key) ?? key))]
    const minus = keys([...parsed.blocked, ...parsed.exclude])
    const plus = keys([...parsed.required, ...parsed.include]).filter((id) => !minus.includes(id))
    return {
      required: plus.filter((id) => searchFacet(id)),
      blocked: minus.filter((id) => searchFacet(id)),
      include: plus.filter((id) => !searchFacet(id)),
      exclude: minus.filter((id) => !searchFacet(id)),
      unmatched: parsed.unmatched.filter((word) => !conversational(word)),
    }
  }
}
const readBrief = buildBriefReader()
export function briefCandidates(
  parts: SearchParts,
  hidden: string[],
  muted: string[],
  zh: boolean,
  names: Record<string, [string, string]> = {},
) {
  const lang = zh ? 0 : 1
  const { required, blocked, include, exclude, unmatched: unknown } = parts
  const text = (id: string, useQuery = false) => {
    if (names[id]) return names[id][lang]
    if (zh && id === 'beach') return '海边'
    const f = filters[id]
    return f ? ((useQuery && f.query) || f.name)[lang] : searchLabel(id, zh)
  }
  const plus = [...required, ...include],
    minus = [...blocked, ...exclude]
  const chips = [...plus, ...minus].map((id) => ({
    id,
    label: text(id),
    negative: minus.includes(id),
  }))
  const remove = (id: string) => {
    const words = (list: string[]) => list.filter((k) => k !== id).map((k) => text(k, true))
    const deny = words(minus)
    return [
      ...words(plus),
      ...unknown,
      ...(deny.length ? [zh ? '不要' : 'without', ...deny] : []),
    ].join(' ')
  }
  const semantic = (keys: string[]) => keys.filter((key) => !filters[key])
  const want = semantic(include),
    avoid = semantic(exclude)
  const conditions = [...include, ...exclude].filter((id) => filters[id] || subjects[id])
  // 'Photos of unicorns' must not silently become the first 24 stock photos.
  const genericOnly =
    unknown.length > 0 &&
    plus.every((k) =>
      ['photos', 'illustration', 'phone', 'coverLayout', 'posterLayout', 'desktop'].includes(k),
    )
  const visible = chips.length && !genericOnly ? eligible(all, hidden, muted) : []
  const rejected = avoid.filter((id) => colors.has(id))
  const preferred = want.filter((id) => colors.has(id))
  let pool = applyTextFilters(visible, parts).filter((a) => !rejected.some((id) => hasColor(a, id)))
  for (const id of conditions) {
    const negative = minus.includes(id)
    const test = filters[id]?.test ?? ((a: Art) => subjects[id].has(a.id))
    pool = pool.filter((a) => (id !== 'people' || !unclear.has(a.id)) && test(a) !== negative)
  }
  const explain = (a: Art, measured: string[] = []) => {
    const seen = tags(a)
    const specific = plus.filter((id) => subjects[id]?.has(a.id) || seen.includes(id))
    const hard = plus.filter((id) => filters[id] || searchFacet(id))
    const format = searchLabel(a.w / a.h < 0.8 ? 'tall' : a.w / a.h > 1.25 ? 'wide' : 'square', zh)
    const evidence = [
      ...measured,
      ...preferred.filter((id) => hasColor(a, id)),
      ...specific,
      ...hard.filter((k) => k !== 'photos' && k !== 'illustration'),
    ].map((id) => (filters[id]?.query ? format : text(id)))
    if (evidence.length < 2) evidence.push(label(seen[0], zh))
    return [...new Set([...evidence, category(a.cat, zh), format])].slice(0, 3).join(' · ')
  }

  const strict = new Set([...required, ...blocked, ...conditions, ...rejected])
  return { pool, want, avoid, strict, preferred, chips, unknown, explain, remove }
}

export function briefSearch({ query, positive, target, hidden, muted, zh, personal }: BriefInput) {
  const { pool, want, avoid, preferred, chips, unknown, explain, remove } = briefCandidates(
    readBrief(query),
    hidden,
    muted,
    zh,
  )
  const { vector } = interpretSearch(
    [...want, ...(avoid.length ? ['without', ...avoid] : [])].join(' '),
  )
  // Match the prompt first. Taste influences order within the shortlist, never
  // the user's explicit constraints. Avoid-only inputs can also return results.
  const matches = vector ? rankTitleMatches(byVector(pool, vector), want) : pool
  if (preferred.length) {
    const rank = new Map(matches.map((a, i) => [a.id, i]))
    const cost = (a: Art) => rank.get(a.id)! - 8 * preferred.filter((id) => hasColor(a, id)).length
    matches.sort((a, b) => cost(a) - cost(b))
  }
  const liked = personal ? eligible(positive, hidden, muted) : []
  const profile = liked.length > 0 && target.length === 8 && target.every(Number.isFinite)
  const shortlist = matches.slice(0, vector ? 48 : matches.length)
  let works = shortlist
  if (profile) {
    const preference = personalized(shortlist, target, liked, [], 0.18)
    const position = new Map(preference.map((a, i) => [a.id, i]))
    works = vector
      ? shortlist
          .map((a, i) => ({ a, score: i * 0.78 + position.get(a.id)! * 0.22 }))
          .sort((a, b) => a.score - b.score)
          .map((row) => row.a)
      : preference
  }
  return { works: works.slice(0, 24), chips, unknown, explain, remove }
}
