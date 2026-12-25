import { textOrder, type Method } from './hybrid'
import type { Art } from './engine'
import { all, proto, vectors, tags, terms } from './gallery'
import { oklab } from './colorMatch'
import visual from './reference-index.json'
import { eligible } from './recipes'
import { titleTerms, type TitleTerms } from './titleIntent'
import { catalogNames, normalize } from './searchCatalog'
import { briefCandidates, buildBriefReader, hasColor } from './briefSearch'

export type VisualQuery = {
  method?: Method
  query: string
  hidden: string[]
  muted: string[]
  zh: boolean
}

// These terms use measured properties rather than fabricated CLIP vectors.
const labels: Record<string, [string, string]> = {
  mutedTone: ['低饱和', 'Low saturation'],
  chilly: ['清冷', 'Chilly'],
  gentleContrast: ['低反差', 'Low contrast'],
  symmetric: ['对称', 'Symmetric'],
  orange: ['橙色', 'Orange'],
  purple: ['紫色', 'Purple'],
  gray: ['灰色', 'Gray'],
}
const expressions = {
  mutedTone: [
    '低饱和',
    '低饱和度',
    '低饱和度的',
    '饱和度低',
    '饱和度低一点',
    '低彩度',
    '褪色感',
    '莫兰迪色',
    '莫兰迪',
    'low saturation',
    'low-saturation',
    'desaturated',
    'muted',
    'muted colors',
    'muted colours',
    'muted palette',
  ],
  chilly: [
    '清冷',
    '清冷感',
    '清冷色调',
    '清冷的色调',
    '冷冽',
    '冷清',
    '冷淡感',
    'chilly',
    'chilly mood',
    'cool atmosphere',
    'cold atmosphere',
    'cool mood',
    'icy tones',
  ],
  orange: ['橙色', '橘色', '橘黄', 'orange'],
  purple: ['紫色', '紫调', '紫罗兰色', 'purple', 'violet'],
  gray: ['灰色', '灰调', '浅灰', '深灰', 'gray', 'grey'],
  symmetric: ['对称', '轴对称', '居中对称', '对称构图', 'symmetrical', 'symmetric', 'symmetry'],
  gentleContrast: ['低对比', '低对比度', '低反差', '弱对比', 'low contrast', 'low-contrast'],
  film: [
    '胶片感',
    '胶片质感',
    '胶片颗粒',
    '颗粒感',
    '胶片风',
    '老胶片',
    '胶卷',
    'film-like',
    'analog film',
    'analogue film',
    'film grain',
    'film look',
    'filmic',
    '35mm film',
  ],
  cinematic: [
    '电影质感',
    '电影氛围',
    '电影画面',
    '电影截图',
    '电影光影',
    '电影般',
    '电影色调',
    '大片感',
    'cinema',
    'cinematic lighting',
    'cinematic mood',
    'like a movie',
    'movie still',
  ],
  minimal: [
    '保留空白',
    '大量留白',
    '大幅留白',
    '留白感',
    '有留白',
    '留白构图',
    '留白多一点',
    '干净清爽',
    '简洁干净',
    '极简风格',
    '简约干净',
    'minimalist composition',
    'lots of negative space',
    'room for text',
    'white space',
  ],
  'natural-light': ['自然采光', '自然光线', '自然光照', '日光感', 'natural lighting', 'daylit'],
  'high-contrast': [
    '强对比',
    '高对比',
    '明暗对比',
    '明暗反差',
    '强烈光影',
    '光影强烈',
    '强烈的光影',
    '光影',
    '光与影',
    'dramatic shadows',
    'light and shadow',
    'strong contrast',
  ],
  'soft-focus': [
    '朦胧',
    '薄雾',
    '雾气',
    '雾蒙蒙',
    '雾感',
    '雾天',
    '柔和的光影',
    '柔和光影',
    '光影柔和',
    'soft shadows',
    'diffused light',
    'gentle light',
    'hazy',
    'misty',
    'foggy',
  ],
  serene: [
    '安宁',
    '静谧感',
    '静静的',
    '沉静',
    '平静的',
    '宁静的',
    '清幽',
    '治愈',
    '松弛感',
    '宁谧',
    'serenity',
    'soothing',
    'restful',
    'calming',
  ],
  saturated: [
    '高饱和',
    '色彩强烈',
    '色彩浓郁',
    '饱和度高',
    '鲜亮',
    '艳丽',
    '高饱和度',
    'high-saturation',
    'punchy colors',
  ],
  vintage: [
    '复古色调',
    '复古气息',
    '怀旧感',
    '年代感',
    '老式',
    '怀旧色调',
    'old-school',
    'vintage look',
  ],
  city: [
    '都市风景',
    '城市风貌',
    '都市街景',
    '城市街道',
    '城市天际线',
    'city skyline',
    'city streets',
    'downtown',
  ],
  rain: [
    '雨中',
    '细雨',
    '雨景',
    '雨水',
    '雨雾',
    '小雨',
    '大雨',
    '落雨',
    '雨后的',
    '雨天的',
    '下着雨',
    '下雨的',
    '淋雨',
    'wet weather',
    'raining',
    'rainstorm',
    'drizzle',
  ],
  night: [
    '夜里',
    '入夜后',
    '夜幕下',
    '夜晚的',
    '夜空',
    '夜间的',
    '夜景照',
    'at nighttime',
    'after dark',
    'by night',
    'night scene',
    'night view',
    'night-time',
  ],
  people: [
    '模特',
    '有人',
    '人像摄影',
    '有人物',
    '有人物的',
    '有人影',
    '人脸',
    '游客',
    'crowd',
    'humans',
    'human',
    'models',
    'model',
    'person in frame',
  ],
  tall: [
    'tall',
    '竖构图',
    '竖向',
    '纵构图',
    '竖着的',
    '竖版构图',
    '竖幅构图',
    'portrait orientation',
    'portrait crop',
  ],
  wide: [
    'wide',
    '横构图',
    '横向构图',
    '横着的',
    '宽幅',
    '横幅构图',
    'landscape orientation',
    'widescreen',
  ],
  photos: ['实拍照片', '真实照片', '摄影照片', 'photographic images'],
}
const read = buildBriefReader(expressions)
const meaningful = (x: string) =>
  !/^(?:mood|feel|feeling|look|looks|scene|vibe|tones?|colou?rs?|on|during|is|that|its|it|have|where|像|也|我|我要|里|中|下|形象|氛围感?|气氛|感觉|氛围的|构图|调子|一点儿|给我来点|更有|点的|中的|里的|有点|有些|一张有|一幅|找一幅|我想看|请给我|一些带|下的|色彩|一些有|带点|想看看)$/u.test(
    x,
  )
function parse(query: string): { parts: ReturnType<typeof read>; titles: TitleTerms } {
  const raw = normalize(query)
  // Preserve complete catalogue titles including punctuation and words like "without".
  if (catalogNames.has(raw)) return { parts: read(raw), titles: new Map() }
  const text = raw
    .replace(/人物照片/gu, '人物 照片')
    .replace(
      /(?:不要出现|不要有|不想有|别有|不希望有|不要|别出现|不想看到|不想看见|不需要)\s*人(?!工|机|物|群|像|影|脸)/gu,
      '不要人物',
    )
    .replace(
      /(?:不想看见|不想看到|不希望出现|不出现|别出现|避开|不带有|没有|去除|别有|不想有|不想要|不需要|不要有|不要出现|不要)(人物|人像|行人|人群|路人|人影|模特|游客|人(?!工|机))(?:的|在内)/gu,
      ' 不要 人物 , ',
    )
    .replace(
      /(?:不想看见|不想看到|不希望出现|不出现|别出现|去除|不想有|不需要|别用|别放|禁止|无须|不包括|不包含|不要有|不要出现|不是|不像)/gu,
      ' 不要 ',
    )
    .replace(/(?:没有|无)(模特|游客|人脸)/gu, ' 不要 人物 , ')
    .replace(
      /(不要|不含|避开|去掉|排除)\s*(红色|绿色|蓝色|粉色|黄色|紫色|棕色|橙色|灰色|白色|黑色|黑白)的/gu,
      ' 不要 $2 , ',
    )
    .replace(
      /\b(?:excluding|exclude any|do not include|don't include|free of|nothing with)\b/g,
      ' without ',
    )
    .replace(
      /\b(?:no|without) (?:any )?(?:people|figures|persons|humans|crowds|pedestrians|models|human figures) (?:in|on|at)\b/g,
      ' without people , ',
    )
    .replace(/下雨的夜晚|雨中的夜晚|下着雨的夜晚|下雨的晚上|夜雨/gu, ' 雨夜 ')
    .replace(/都市夜景|都市夜色|都市之夜/gu, ' 城市 夜景 ')
  let parts = read(text)
  const titles = titleTerms(parts.unmatched.filter(meaningful))
  if (titles.size) {
    // Feed only literal hits back through the parser to preserve the original
    // positive and negative clauses, including mixed-language descriptions.
    const extra = Object.fromEntries([...titles].map(([id, hit]) => [id, [hit.word]]))
    parts = buildBriefReader({ ...expressions, ...extra })(text)
  }
  parts.unmatched = parts.unmatched.filter(meaningful)
  return { parts, titles }
}
type Traits = { color: number; contrast: number; hues: Set<string> }
function traits(a: Art): Traits {
  const ref = visual[a.id as keyof typeof visual]
  let chroma = 0
  const hues = new Set<string>()
  for (const { hex, weight } of ref.palette) {
    const [l, x, y] = oklab(hex)
    const c = Math.hypot(x, y)
    chroma += weight * c
    const h = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
    if (c < 0.027 && l >= 0.32 && l <= 0.84) hues.add('gray')
    if (c >= 0.042 && h >= 278 && h < 320) hues.add('purple')
    if (c >= 0.05 && h >= 34 && h < 75 && l > 0.55) hues.add('orange')
  }
  // HSV saturation overstates color in near-black pixels. Blend its gallery
  // percentile with area-weighted OKLab chroma and use the 4×4 lightness spread.
  const color = 0.46 * a.v[0] + 0.54 * Math.min(chroma / 0.08, 1)
  const contrast = Math.min(1, (Math.max(...ref.layout) - Math.min(...ref.layout)) / 0.58)
  return { color, contrast, hues }
}
const properties = new Map<string, Traits>()
function measured(a: Art) {
  let p = properties.get(a.id)
  if (!p) {
    p = traits(a)
    properties.set(a.id, p)
  }
  return p
}

// Match literal words in the source title. In particular, "rainforest" and
// "train" are not evidence of rain. Weather stays a likeness cue, never a gate.
const titled: Record<string, RegExp> = {
  rain: /\b(?:rain|rainy|rainstorm|shower|rainfall|raining)\b/,
  film: /\bfilm\b/,
  street: /\bstreets?\b/,
  neon: /\bneon\b/,
  sunset: /\b(?:sunset|dusk)\b/,
  mountain: /\bmountains?\b/,
  sunlight: /\b(?:sunlight|sunshine|sunlit)\b/,
  bedroom: /\bbedroom\b/,
  tokyo: /\btokyo\b/,
  dress: /\b(?:dress|sundress)\b/,
}
const literal = (a: Art, id: string) =>
  titled[id]?.test(normalize(a.title || a.url.split('/').at(-1) || '')) ?? false
const axes: Record<string, (a: Art) => number> = {
  mutedTone: (a) => 1 - measured(a).color,
  saturated: (a) => measured(a).color,
  chilly: (a) => 0.76 * (1 - a.v[1]) + 0.24 * (1 - a.v[7]),
  symmetric: (a) => a.v[4],
  gentleContrast: (a) => 1 - measured(a).contrast,
  'high-contrast': (a) => measured(a).contrast,
  minimal: (a) => 1 - a.v[3],
  ornate: (a) => a.v[3],
  vintage: (a) => 1 - a.v[5],
  modern: (a) => a.v[5],
  industrial: (a) => a.v[6],
  organic: (a) => 1 - a.v[6],
  serene: (a) => 1 - a.v[7],
  dynamic: (a) => a.v[7],
}
const extraHue = new Set(['gray', 'orange', 'purple'])
// Calculate only requested concepts and reuse these gallery-only scores across
// searches. Their scale is a ranking heuristic, not a probability of a match.
const columns = new Map<string, Map<string, number>>()
function semantic(id: string, a: Art) {
  if (!Object.hasOwn(terms, id)) return 0
  let col = columns.get(id)
  if (!col) {
    const v = proto[id]
    const scores = all.map((item) => {
      const row = vectors[item.id]
      let score = 0
      for (let i = 0; i < v.length; i++) score += v[i] * row[i]
      return score
    })
    const avg = scores.reduce((s, x) => s + x, 0) / scores.length
    const sd = Math.sqrt(scores.reduce((s, x) => s + (x - avg) ** 2, 0) / scores.length) || 1
    col = new Map(
      all.map((x, i) => [x.id, Math.min(1, Math.max(0, 0.5 + (scores[i] - avg) / (5 * sd)))]),
    )
    columns.set(id, col)
  }
  return col.get(a.id) ?? 0
}
function relevance(a: Art, id: string) {
  if (extraHue.has(id)) return measured(a).hues.has(id) ? 1 : 0
  let score = semantic(id, a)
  if (axes[id]) {
    const weight = labels[id] ? 1 : id === 'saturated' ? 0.8 : 0.47
    score = weight * axes[id](a) + (1 - weight) * score
  }
  if (tags(a).includes(id)) score += 0.09
  if (hasColor(a, id)) score += 0.5
  if (literal(a, id)) score += 0.58
  return score
}
function explicit(a: Art, id: string) {
  return (
    literal(a, id) ||
    (extraHue.has(id) && measured(a).hues.has(id)) ||
    (!!axes[id] && axes[id](a) >= 0.66)
  )
}
// A format, color temperature or intended use cannot answer a subject query.
// If a real subject is already required, supplementary title details rank its
// matches. Otherwise the title keywords themselves are required. An excluded
// title keyword is always a strict exclusion.
const nonTopics = new Set([
  'photos',
  'illustration',
  'tall',
  'wide',
  'square',
  'phone',
  'desktop',
  'posterLayout',
  'coverLayout',
  'dark',
  'light',
  'warm',
  'cool',
])
export function visualIntent({ query, hidden, muted, zh, method }: VisualQuery) {
  const { parts, titles } = parse(query)
  const names = { ...labels }
  for (const [id, { word }] of titles) names[id] = [word, word]
  const { pool, want, avoid, chips, strict, unknown, remove, explain } = briefCandidates(
    parts,
    hidden,
    muted,
    zh,
    names,
  )
  const onlyGeneric = unknown.length > 0 && chips.every((c) => c.negative || nonTopics.has(c.id))
  const candidates = !query.trim() ? eligible(all, hidden, muted) : onlyGeneric ? [] : pool
  const needTitle = !chips.some((c) => !c.negative && strict.has(c.id) && !nonTopics.has(c.id))
  const titleIds = want.filter((id) => titles.has(id))
  const acceptable = candidates.filter(
    (a) =>
      !avoid.some((id) => titles.get(id)?.ids.has(a.id) || explicit(a, id)) &&
      (!needTitle || titleIds.every((id) => titles.get(id)!.ids.has(a.id))),
  )
  const score = (a: Art) =>
    want.reduce(
      (s, id) => s + (titles.has(id) ? Number(titles.get(id)!.ids.has(a.id)) : relevance(a, id)),
      0,
    ) - avoid.reduce((s, id) => s + 0.78 * relevance(a, id), 0)
  const items =
    want.length || avoid.length
      ? acceptable
          .map((a) => ({ a, score: score(a) }))
          .sort((a, b) => b.score - a.score)
          .map((x) => x.a)
      : acceptable
  const order =
    method && method !== 'original' && chips.length
      ? textOrder(
          items,
          method,
          want,
          avoid,
          (id, a) => !!titles.get(id)?.ids.has(a.id),
          semantic,
          (id, a) =>
            axes[id]?.(a) ?? Number(extraHue.has(id) ? measured(a).hues.has(id) : hasColor(a, id)),
        )
      : undefined
  return {
    items: order?.items ?? items,
    breakdown: order?.breakdown,
    chips: chips.map((c) => ({
      ...c,
      soft: titles.has(c.id)
        ? !needTitle && !c.negative
        : !strict.has(c.id) && !(c.negative && extraHue.has(c.id)),
    })),
    unknown,
    remove,
    explain: (a: Art) => {
      const evidence = explain(
        a,
        want.filter((id) => explicit(a, id)),
      )
      const words = want
        .filter((id) => titles.get(id)?.ids.has(a.id))
        .map((id) => titles.get(id)!.word)
      if (!words.length) return evidence
      return [
        zh ? '标题含「' + words.join('、') + '」' : 'Title includes “' + words.join(', ') + '”',
        ...evidence.split(' · ').slice(0, 2),
      ].join(' · ')
    },
  }
}
