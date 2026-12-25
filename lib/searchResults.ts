import type { Art } from './engine'
import { refine } from './edits'
import { label, tags } from './gallery'
import { searchFacet, type SearchParts } from './search'
import { normalize } from './searchCatalog'

// The index has 57 concepts but only 24 are assigned as visible style tags.
// Photo titles provide additional, literal evidence for subjects and colors.
const titleWords: Record<string, string[]> = {
  sea: ['ocean', 'waves', 'beach', 'shoreline'],
  coastal: ['ocean', 'waves', 'beach', 'shoreline', 'sea'],
  street: ['streets', 'streetcar'],
  sunset: ['dusk'],
  wood: ['wooden'],
  mountain: ['mountains'],
  chair: ['chairs'],
  dress: ['sundress'],
  sky: ['skies'],
  flower: ['flowers', 'sunflower', 'rose', 'marigolds', 'orchids'],
  monochrome: ['monochromatic'],
}
export function inTitle(art: Art, key: string) {
  const words = art.title
    ? normalize(art.title).replace(/[^a-z0-9]+/g, '-')
    : art.url.slice(art.url.lastIndexOf('/') + 1)
  const title = '-' + words + '-'
  const contains = (word: string) => title.includes('-' + word + '-')
  return (
    contains(key) ||
    titleWords[key]?.some(contains) ||
    (key === 'monochrome' && contains('black-and-white'))
  )
}

// Keep the semantic shortlist. Promote corroborated hits by up to one row per
// concept, without making a source title a prerequisite for visual similarity.
export function rankTitleMatches(items: Art[], concepts: string[]) {
  return items
    .map((art, i) => ({ art, rank: i - 4 * concepts.filter((key) => inTitle(art, key)).length }))
    .sort((a, b) => a.rank - b.rank)
    .map((row) => row.art)
}

/** Apply literal filters before ranking or truncation. Use the gallery's exact
 * format and tone thresholds, including for negative constraints. */
export function applyTextFilters(pool: Art[], { required, blocked, exclude }: SearchParts) {
  let results = exclude.length
    ? pool.filter((a) => !exclude.some((key) => tags(a).includes(key) || inTitle(a, key)))
    : pool
  for (const key of [...required, ...blocked]) {
    const test = searchFacet(key)?.test
    if (!test) continue
    const matches =
      typeof test === 'function' ? results.filter(test) : refine(results, test, [], [])
    if (blocked.includes(key)) {
      const removed = new Set(matches)
      results = results.filter((a) => !removed.has(a))
    } else results = matches
  }
  return results
}

export function searchLabel(key: string, zh: boolean) {
  const facet = searchFacet(key)
  return facet ? (zh ? facet.zh : facet.en) : label(key, zh)
}

/** Serialize remaining chips in the current language. Keep unsupported terms
 * visible, and separate the exclusion clause unambiguously from positives. */
export function withoutTerm(parts: SearchParts, remove: string, zh: boolean) {
  const keep = (keys: string[]) => keys.filter((k) => k !== remove).map((k) => searchLabel(k, zh))
  const include = keep([...parts.required, ...parts.include])
  const exclude = keep([...parts.blocked, ...parts.exclude])
  return [
    ...include,
    ...parts.unmatched,
    ...(exclude.length ? [zh ? '不要' : 'without', ...exclude] : []),
  ].join(' ')
}
