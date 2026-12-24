import type { Art, Cat } from './engine'
import { all, byId, categories, tags } from './gallery'
import catalog from './catalogDetails.json'
import { referenceLimit } from './visualSet'

export type Collection = 'all' | 'new' | 'saved'
export const newImages = new Set(Object.keys(catalog))
export const newCategories = new Set(all.filter((a) => newImages.has(a.id)).map((a) => a.cat))

// Mix categories and releases without randomizing the grid between selections.
const ordered = (() => {
  const queues = categories.map((cat) => {
    const rows = all.filter((a) => a.cat === cat)
    const recent = rows.filter((a) => newImages.has(a.id))
    const previous = rows.filter((a) => !newImages.has(a.id))
    return rows.flatMap((_, i) => [recent[i], previous[i]].filter(Boolean))
  })
  return Array.from({ length: Math.max(...queues.map((s) => s.length)) }, (_, i) =>
    queues.map((q) => q[i]).filter(Boolean),
  ).flat()
})()

export function sampleList(
  scope: Collection,
  cat: Cat | '',
  tag: string,
  saved: string[],
  used: string[],
) {
  const omit = new Set(used)
  const source =
    scope === 'saved'
      ? Array.from(new Set(saved))
          .filter((id) => Object.hasOwn(byId, id))
          .map((id) => byId[id])
      : ordered
  return source.filter(
    (a) =>
      !omit.has(a.id) &&
      (scope !== 'new' || newImages.has(a.id)) &&
      (!cat || a.cat === cat) &&
      (!tag || tags(a).includes(tag)),
  )
}

export function toggleSample(current: Art[], next: Art, taken: number) {
  if (current.some((a) => a.id === next.id)) return current.filter((a) => a.id !== next.id)
  return current.length + taken >= referenceLimit ? current : [...current, next]
}

// Each series is curated by hand, so the same four works stay together across devices.
export const series = [
  { zh: '版画里的山海', en: 'Sea & summit', ids: ['r111654', 'n61017', 'r103244', 'n61032'] },
  { zh: '纸上的蓝', en: 'Blue in print', ids: ['g224572', 'g9219473', 'g141146', 'g9367027'] },
  { zh: '厨房静物', en: 'Kitchen still life', ids: ['l24854', 'l24406', 'l13023', 'l23029'] },
  { zh: '一池春色', en: 'A spring pond', ids: ['r136510', 'n61023', 'r143237', 'l13217'] },
  { zh: '海盐与晴空', en: 'Sea salt & sky', ids: ['p870', 'a24622', 'p1065', 'f22312'] },
  { zh: '一抹红', en: 'A touch of red', ids: ['f4419', 's20161', 'p9231', 'f13887'] },
  { zh: '林间漫步', en: 'Through the trees', ids: ['p1973', 'f24743', 'a10254', 'p1570'] },
  { zh: '蓝调入夜', en: 'The blue hour', ids: ['p4572', 'a4072', 'p20712', 'a14802'] },
  { zh: '奶油晨光', en: 'Soft mornings', ids: ['s25055', 'p3676', 's13760', 'p1749'] },
  { zh: '黑白线条', en: 'In monochrome', ids: ['a10461', 'f24750', 's5762', 'a7345'] },
  { zh: '柠檬汽水', en: 'Lemon soda', ids: ['p25024', 'f23676', 'a24919', 'p18648'] },
  { zh: '花影与粉彩', en: 'Petals & pastels', ids: ['a11965', 'p9843', 'f22008', 's16332'] },
  { zh: '旧城散步', en: 'Old town walk', ids: ['a18729', 'p20508', 'a11453', 's24047'] },
  { zh: '雾与远山', en: 'Hills in mist', ids: ['p9408', 'a12507', 'p3438', 'p11861'] },
  { zh: '黄昏灯火', en: 'Afterglow', ids: ['a12342', 's16062', 'p3406', 's50105'] },
  { zh: '玻璃与光', en: 'Glass & light', ids: ['a15248', 's22558', 'a18274', 'a4573'] },
]
