import stockCaptions from './stockCaptions.json'
import catalog from './catalogDetails.json'
import source from './art.json'
import { createSearchParser } from './search'
import pixel from './features.json'
import semantic from './semantic.json'
import prompts from './prototypes.json'
import type { Art, Cat, Vote } from './engine'
import { recommend } from './engine'
import { nearestClipScores } from './clipScores'

export const categories: Cat[] = [
  'photo',
  'fashion',
  'space',
  'architecture',
  'art',
  'design',
  'nature',
  'life',
]
export const category = (c: Cat, z: boolean) =>
  ({
    photo: ['摄影', 'Photography'],
    fashion: ['穿搭', 'Fashion'],
    space: ['室内', 'Interiors'],
    architecture: ['建筑', 'Architecture'],
    art: ['艺术绘画', 'Fine art'],
    design: ['平面设计', 'Graphic design'],
    nature: ['自然风光', 'Nature'],
    life: ['生活方式', 'Lifestyle'],
  })[c][z ? 0 : 1]
export const axes = (z: boolean) =>
  z
    ? [
        ['柔和', '浓郁'],
        ['冷色', '暖色'],
        ['暗调', '明亮'],
        ['留白', '繁复'],
        ['自由', '对称'],
        ['复古', '现代'],
        ['自然', '工业'],
        ['宁静', '活力'],
      ]
    : [
        ['Muted', 'Saturated'],
        ['Cool', 'Warm'],
        ['Dark', 'Bright'],
        ['Minimal', 'Intricate'],
        ['Freeform', 'Symmetric'],
        ['Retro', 'Modern'],
        ['Organic', 'Industrial'],
        ['Quiet', 'Energetic'],
      ]
export const terms: Record<string, string> = {
  minimal: '极简',
  ornate: '华丽',
  vintage: '复古',
  modern: '现代',
  organic: '自然',
  industrial: '工业',
  serene: '静谧',
  dynamic: '动感',
  cinematic: '电影感',
  monochrome: '单色',
  pastel: '粉彩',
  saturated: '浓郁',
  'natural-light': '自然光',
  neon: '霓虹',
  'high-contrast': '高反差',
  'soft-focus': '柔焦',
  geometric: '几何',
  textured: '肌理',
  coastal: '海岸',
  urban: '都市',
  rural: '田园',
  futuristic: '未来感',
  classical: '古典',
  bohemian: '波西米亚',
  sea: '海洋',
  sunset: '日落',
  forest: '森林',
  flower: '花朵',
  night: '夜景',
  city: '城市',
  sunlight: '阳光',
  mountain: '山脉',
  dress: '裙装',
  wood: '木质',
  chair: '椅子',
  rain: '雨天',
  tokyo: '东京',
  street: '街头',
  film: '胶片',
  bedroom: '卧室',
  autumn: '秋天',
  'minimal-outfit': '极简穿搭',
  beach: '沙滩',
  sky: '天空',
  garden: '花园',
  glass: '玻璃',
  stairs: '楼梯',
  concrete: '混凝土',
  linen: '亚麻',
  red: '红色',
  white: '白色',
  green: '绿色',
  blue: '蓝色',
  yellow: '黄色',
  black: '黑色',
  brown: '棕色',
  pink: '粉色',
}
export const label = (tag: string, z: boolean) =>
  z ? (terms[tag] ?? tag) : tag.replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase())
export const path = (a: Art) =>
  (globalThis as typeof globalThis & { tasteImages?: Record<string, string> }).tasteImages?.[
    a.id
  ] ?? 'art/' + a.id + '.webp'
export const unit = (v: number[]) => {
  const norm = Math.hypot(...v) || 1
  return v.map((x) => x / norm)
}
const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0)
export const blend = (a: number[], b: number[], t: number) =>
  unit(a.map((x, i) => x * (1 - t) + b[i] * t))
const semanticData: Record<
  string,
  { emb: number[]; tags: string[]; modern: number; industrial: number; vivid: number }
> = semantic
const features: Record<string, { w: number; h: number; palette: string[]; pixel: number[] }> = pixel
const protoRaw = Object.values(prompts).map(unit)
const mean = protoRaw[0].map((_, i) => protoRaw.reduce((s, v) => s + v[i], 0) / protoRaw.length)
export const proto: Record<string, number[]> = Object.fromEntries(
  Object.keys(prompts).map((k, j) => [k, unit(protoRaw[j].map((x, i) => x - mean[i]))]),
)
export const all: Art[] = source.map((row) => {
  const p = features[row.id],
    s = semanticData[row.id]
  return {
    ...row,
    cat: row.cat as Cat,
    w: p.w,
    h: p.h,
    palette: p.palette,
    v: [...p.pixel, s.modern, s.industrial, s.vivid],
  }
})
export const byId: Record<string, Art> = Object.fromEntries(all.map((a) => [a.id, a]))
export const tags = (a: Art) => semanticData[a.id].tags
export const vectors: Record<string, number[]> = Object.fromEntries(
  all.map((a) => [a.id, unit(semanticData[a.id].emb)]),
)
export const details: Record<
  string,
  { zh: string; author?: string; medium?: string; year?: string; kind?: string }
> = catalog
// Stock photographs without a published title have short, bilingual
// descriptions. Preserve titles from the source catalogue where present.
const captions: Record<string, string[]> = stockCaptions
export const workTitle = (a: Art, z: boolean) =>
  (z ? details[a.id]?.zh : a.title) || captions[a.id]?.[z ? 0 : 1] || category(a.cat, z)
export const attribution = (a: Art) =>
  Array.from(new Set([a.credit, a.source ?? 'Burst', a.license].filter(Boolean))).join(' · ')
export const desc = (a: Art, z: boolean) =>
  [workTitle(a, z), ...tags(a).map((t) => label(t, z))].join(' · ')
const parseSearch = createSearchParser(terms)
export function searchTokens(q: string) {
  return parseSearch(q).include
}
export function byVector(pool: Art[], query: number[]) {
  const v = unit(query)
  return pool
    .map((a) => ({ a, score: dot(v, vectors[a.id]) }))
    .sort((x, y) => y.score - x.score)
    .map((x) => x.a)
}
export const chosen = (votes: Vote[]) =>
  votes.flatMap((v) =>
    v.choice === 'both' ? [v.a, v.b] : v.choice === 'a' ? [v.a] : v.choice === 'b' ? [v.b] : [],
  )
export function personalized(
  pool: Art[],
  prefs: number[],
  positives: Art[],
  avoid: string[],
  diversity: number,
) {
  const ranked = recommend(pool, prefs, avoid, diversity)
  if (!positives.length) return ranked
  // Nearest exemplars allow multiple interests, without collapsing all subjects to one centroid.
  const scores = nearestClipScores(
    ranked.map((a) => vectors[a.id]),
    positives.map((p) => vectors[p.id]),
  )
  const semanticScores = ranked
    .map((a, i) => ({ a, score: scores[i] }))
    .sort((a, b) => b.score - a.score)
  const places = new Map(semanticScores.map(({ a }, i) => [a.id, i]))
  const mix = 0.23 * (1 - diversity)
  return ranked
    .map((a, i) => ({ a, cost: i * (1 - mix) + mix * places.get(a.id)! }))
    .sort((x, y) => x.cost - y.cost)
    .map((t) => t.a)
}
const types: [string, string, number[]][] = [
  ['Quiet Minimalist', '静谧极简', [2, 5, 7, 1, 6, 6, 4, 2]],
  ['Urban Romantic', '都市浪漫', [6, 7, 2, 7, 4, 5, 8, 8]],
  ['Soft Explorer', '柔光漫游', [4, 7, 7, 4, 3, 4, 2, 3]],
  ['Analog Dreamer', '胶片造梦', [5, 7, 4, 6, 4, 2, 4, 4]],
  ['Modern Classic', '摩登古典', [3, 6, 6, 6, 8, 4, 6, 4]],
  ['Bold Expressionist', '浓彩表达', [9, 6, 6, 7, 4, 6, 4, 9]],
  ['Coastal Nomad', '海岸旅人', [7, 2, 7, 4, 4, 5, 2, 4]],
  ['Organic Modernist', '自然现代', [4, 6, 6, 4, 6, 8, 3, 4]],
  ['Midnight Poet', '午夜诗人', [3, 3, 2, 4, 5, 4, 4, 3]],
  ['Graphic Purist', '几何秩序', [4, 3, 6, 4, 8, 8, 9, 5]],
  ['Electric Drift', '霓虹流动', [8, 2, 4, 7, 5, 8, 8, 9]],
  ['Wild Observer', '旷野观察', [6, 5, 4, 8, 3, 4, 1, 6]],
]
export { types as stylePrototypes }
export function style(v: number[]) {
  const d = (t: (typeof types)[number]) => t[2].reduce((s, x, i) => s + (x / 10 - v[i]) ** 2, 0)
  return [...types].sort((a, b) => d(a) - d(b))[0]
}
export const strongest = (v: number[]) =>
  v.map((n, i) => i).sort((a, b) => Math.abs(v[b] - 0.5) - Math.abs(v[a] - 0.5))

// Use the same threshold on the profile, its PDF cover and the PNG card.
export function profileWords(target: number[], zh: boolean) {
  const labels = axes(zh)
  const words = strongest(target)
    .filter((i) => Math.round(100 * Math.abs(target[i] - 0.5)) >= 5)
    .slice(0, 3)
    .map((i) => labels[i][Number(target[i] > 0.5)])
  return words.length ? words : [zh ? '各项偏好较为均衡' : 'An even mix of traits']
}

/** Deterministic parsing over our bilingual concept vocabulary, never send raw text. */
export function interpretSearch(raw: string) {
  const parts = parseSearch(raw)
  const { include, exclude } = parts
  if (!include.length && !exclude.length) return { ...parts, vector: null }
  const vector = Array<number>(512).fill(0)
  for (const key of include) for (let j = 0; j < vector.length; j++) vector[j] += proto[key][j]
  for (const key of exclude)
    for (let j = 0; j < vector.length; j++) vector[j] -= (include.length ? 0.78 : 1) * proto[key][j]
  return { ...parts, vector: unit(vector) }
}
