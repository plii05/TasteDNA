// Keep metadata independent of gallery.ts, which also constructs the parser.
import records from './art.json'
import catalog from './catalogDetails.json'
import type { Art } from './engine'

const detail: Record<string, { zh: string; author?: string; medium?: string; kind?: string }> =
  catalog
export const hasKind = (kind: string) => (art: Art) => detail[art.id]?.kind === kind
export const hasMedium = (medium: RegExp) => (art: Art) => medium.test(detail[art.id]?.medium ?? '')

export const normalize = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[’‘]/g, "'")
    .replace(/[‐‑–—]/g, '-')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

type CatalogFilter = { zh: string; en: string; test: (art: Art) => boolean }
export const catalogFilters = new Map<string, CatalogFilter>()
export const catalogNames = new Map<string, string>()

// Each alias maps to a set, so translated titles can be more specific than a
// shared museum title (e.g. "Design for a Book Cover"). Group by ID set to
// keep the same criterion when switching languages or removing another chip.
function index(field: 'artist' | 'title') {
  type Group = { ids: Set<string>; label: string; zh: string; en: string }
  const groups = new Map<string, Group>()
  for (const row of records) {
    const { id, credit, title, cat } = row
    const meta = detail[id]
    const en = field === 'artist' ? credit : title
    if (!en) continue
    const zh = (field === 'artist' ? meta?.author : meta?.zh) || en
    const names = new Set([en, zh])
    if (field === 'artist' && (cat === 'art' || cat === 'design')) {
      const surname = en.split(' ').at(-1)!
      if (surname.length >= 4) names.add(surname)
      if (en === 'Vincent van Gogh') names.add('van Gogh')
      if (zh === '葛饰北斋') names.add('北斋')
      if (zh === '歌川广重') names.add('广重')
    }
    if (field === 'title') {
      // Allow the title without a parenthetical date, series or subtitle.
      names.add(en.split(/\s+\(|, from /i)[0])
      names.add(zh.split('（')[0])
      if (cat === 'art' && zh.includes('·')) zh.split('·').forEach((s) => names.add(s))
      if (zh.includes('《')) names.add(zh.replace(/[《》]/g, ''))
    }
    for (const label of names) {
      const name = normalize(label)
      if (name.length < 2) continue
      if (!groups.has(name)) groups.set(name, { ids: new Set(), label, zh, en })
      groups.get(name)!.ids.add(id)
    }
  }
  for (const [name, { ids, label, zh, en }] of groups) {
    const key = field + ':' + [...ids].join(',')
    catalogNames.set(name, key)
    if (catalogFilters.has(key)) continue
    const unambiguous = (text: string) => {
      const group = groups.get(normalize(text))
      return group?.ids.size === ids.size && [...ids].every((id) => group.ids.has(id))
    }
    catalogFilters.set(key, {
      zh: unambiguous(zh) ? zh : label,
      en: unambiguous(en) ? en : label,
      test: (art) => ids.has(art.id),
    })
  }
}
index('artist')
index('title')
