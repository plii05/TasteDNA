// Fixed before running either retriever. Chosen from catalogue titles and credits.
// The targets are examples of the subject, not an exhaustive relevance labelling.
// This file is used by the offline benchmark, never by either ranking function.
import { all, byId, workTitle } from './gallery'
import { briefSearch } from './briefSearch'
import { visualIntent } from './visualIntent'

type Case = { key: string; zh: string; en: string; targets: string[] }
export const examples: Case[] = [
  {
    key: 'rain',
    zh: '低饱和、清冷、有电影感的城市雨夜',
    en: 'A muted, cool, cinematic rainy night in the city',
    targets: ['a14802'],
  },
  {
    key: 'bridge',
    zh: '想找夜色中的现代桥梁，不要人物',
    en: 'A modern bridge at night without people',
    targets: ['a2575'],
  },
  {
    key: 'blackwhite',
    zh: '黑白时装人像，简洁一点',
    en: 'Simple black and white fashion portraits',
    targets: ['f4316', 'f24750'],
  },
  {
    key: 'suit',
    zh: '红色西装穿搭，想要醒目一点',
    en: 'A striking red suit for a fashion shoot',
    targets: ['f4419'],
  },
  {
    key: 'sunset',
    zh: '橙红色的海边日落，不要人物',
    en: 'An orange sunset over the sea without people',
    targets: ['p19970', 'p6676'],
  },
  {
    key: 'road',
    zh: '穿过森林的公路，不要城市',
    en: 'A road through the forest, no city',
    targets: ['p21220', 'n61078', 'n61086'],
  },
  {
    key: 'living',
    zh: '温馨的客厅，窗边有自然光',
    en: 'A cozy living room with natural window light',
    targets: ['s50014', 's50032', 's24624', 's50062'],
  },
  {
    key: 'kitchen',
    zh: '我想找简洁的白色厨房照片',
    en: 'I want photos of a simple white kitchen',
    targets: ['s50053', 's12566'],
  },
  {
    key: 'monet',
    zh: '莫奈画的睡莲，适合做封面',
    en: 'Water lilies by Monet for a book cover',
    targets: ['r136510'],
  },
  {
    key: 'woodblock',
    zh: '歌川广重的雨景版画',
    en: 'Rainy scenes in Hiroshige woodblock prints',
    targets: ['r103244', 'r126086', 'r152490'],
  },
  {
    key: 'butterflies',
    zh: '复古花卉和蝴蝶的壁纸图案',
    en: 'Vintage wallpaper patterns with flowers and butterflies',
    targets: ['g141146', 'g141147'],
  },
  {
    key: 'railway',
    zh: '复古铁路旅行海报，不要照片',
    en: 'Vintage railway travel posters, no photos',
    targets: ['g9171310', 'g91123237', 'g91016184'],
  },
  {
    key: 'mist',
    zh: '雾气弥漫的森林风景，不要人',
    en: 'Misty forest landscapes without people',
    targets: ['n61035', 'n61042', 'n61086'],
  },
  {
    key: 'waterfall',
    zh: '山林里的瀑布和溪流',
    en: 'Waterfalls and streams in the woods',
    targets: ['n61036', 'n61039'],
  },
  {
    key: 'coffee',
    zh: '早餐静物，咖啡和可颂',
    en: 'A breakfast still life with coffee and a croissant',
    targets: ['p3676', 'l12202'],
  },
  {
    key: 'berries',
    zh: '红草莓的特写，不要人物',
    en: 'Close-up of red strawberries without people',
    targets: ['l23029', 'l22998'],
  },
]

type Chip = { id: string; label: string; negative: boolean; soft?: boolean }
type SearchResult = { order: string[]; first: number | null; chips: Chip[]; unknown: string[] }
// Both versions are evaluated at identical depth (the legacy UI returns at most 24).
const depth = 24
function record(
  items: { id: string }[],
  chips: Chip[],
  unknown: string[],
  targets: string[],
): SearchResult {
  const order = items.slice(0, depth).map((w) => w.id)
  if (new Set(order).size !== order.length || order.some((id) => !Object.hasOwn(byId, id)))
    throw Error('Invalid retrieval list')
  const first = order.findIndex((id) => targets.includes(id))
  return {
    order,
    first: first < 0 ? null : first + 1,
    chips: chips.map(({ id, label, negative, soft }) => ({
      id,
      label,
      negative,
      ...(soft === undefined ? {} : { soft }),
    })),
    unknown,
  }
}

function replay({ zh, en, targets }: Case, language: 'zh' | 'en') {
  const query = language === 'zh' ? zh : en
  const input = { query, zh: language === 'zh', hidden: [], muted: [] }
  const old = briefSearch({ ...input, positive: [], target: [], personal: false })
  const current = visualIntent(input)
  return {
    query,
    baseline: record(old.works, old.chips, old.unknown, targets),
    current: record(current.items, current.chips, current.unknown, targets),
  }
}

function summarize(rows: ReturnType<typeof replay>[]) {
  function score(label: 'baseline' | 'current') {
    const runs = rows.map((r) => r[label])
    const hits = (k: number) => runs.filter((r) => r.first !== null && r.first <= k).length
    return {
      hit5: hits(5),
      hit1: hits(1),
      hit24: hits(depth),
      complete: runs.filter((r) => r.chips.length > 0 && !r.unknown.length).length,
    }
  }
  return { queries: rows.length, baseline: score('baseline'), current: score('current') }
}
export function retrievalBenchmark() {
  const cases = examples.map((sample) => {
    if (!sample.targets.length || sample.targets.some((id) => !Object.hasOwn(byId, id)))
      throw Error('Unknown reference for ' + sample.key)
    return {
      key: sample.key,
      targets: sample.targets.map((id) => ({
        id,
        zh: workTitle(byId[id], true),
        en: workTitle(byId[id], false),
      })),
      zh: replay(sample, 'zh'),
      en: replay(sample, 'en'),
    }
  })
  return {
    format: 'TasteDNA/retrieval-evaluation',
    version: '3.3.0',
    design: {
      gallery: all.length,
      pairs: cases.length,
      depth,
      fixture:
        'Handwritten Chinese and English descriptions paired with a fixed subset of existing catalogue examples picked by titles and credits. Both languages use the same target IDs.',
      protocol:
        'Text-only retrieval over the same gallery. No active profile, exclusions from user preferences, image input or user feedback. v3.2 briefSearch vs v3.3 visualIntent.',
      scores:
        'Counts of queries with any listed target in the first 1, 5 or 24 results. One-based first rank is null if missing in the first 24. Complete means at least one parsed condition and no unrecognized terms.',
      conflict:
        'The monet pair intentionally remains in the denominator. Its original horizontal target conflicts with the vertical cover filter and its absence counts as a miss.',
      limitations:
        'Titles used to select the samples are also available to the search algorithms. Selected examples are not exhaustive relevance labels. A hit indicates a listed subject, not a guarantee of every adjective or constraint. The paired translations are related. This check does not evaluate visual reference fusion, personalization or user satisfaction.',
    },
    summary: {
      all: summarize(cases.flatMap((row) => [row.zh, row.en])),
      zh: summarize(cases.map((row) => row.zh)),
      en: summarize(cases.map((row) => row.en)),
    },
    cases,
  }
}
