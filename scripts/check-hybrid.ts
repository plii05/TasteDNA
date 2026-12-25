import { readFileSync } from 'node:fs'
import { examples } from '../lib/retrievalEval'
import { byId } from '../lib/gallery'
import { methods } from '../lib/hybrid'
import { visualIntent } from '../lib/visualIntent'
import { atTen } from '../lib/searchMetrics'

type Label = { query: string; targets: string[]; lang: 'zh' | 'en' }
const file = process.argv[2]
const cases: Label[] = file
  ? JSON.parse(readFileSync(file, 'utf8'))
  : examples.flatMap((e) =>
      (['zh', 'en'] as const).map((lang) => ({ lang, query: e[lang], targets: e.targets })),
    )
if (!Array.isArray(cases) || !cases.length) throw Error('Expected a non-empty JSON array')
const seen = new Set<string>()
for (const c of cases) {
  if (
    !c ||
    !['zh', 'en'].includes(c.lang) ||
    typeof c.query !== 'string' ||
    !c.query.trim() ||
    c.query.length > 180 ||
    !Array.isArray(c.targets) ||
    !c.targets.length ||
    !c.targets.every((id) => typeof id === 'string' && Object.hasOwn(byId, id)) ||
    new Set(c.targets).size !== c.targets.length ||
    seen.has(c.query.trim())
  )
    throw Error('Invalid or repeated query or targets')
  seen.add(c.query.trim())
}
const summary = methods.map((method) => {
  let recall = 0,
    ndcg = 0,
    fallback = 0
  for (const { lang, query, targets } of cases) {
    const { items, breakdown } = visualIntent({
      zh: lang === 'zh',
      query,
      method,
      hidden: [],
      muted: [],
    })
    if (method !== 'original' && (!breakdown || !Object.values(breakdown.weights).some(Boolean)))
      fallback++
    const s = atTen(
      items.map((a) => a.id),
      targets,
    )
    recall += s.recall
    ndcg += s.ndcg
  }
  return {
    method,
    queries: cases.length,
    fallback,
    recallAt10: recall / cases.length,
    ndcgAt10: ndcg / cases.length,
  }
})
console.log(
  JSON.stringify(
    { source: file ? 'external' : 'paired examples, not independent judgments', summary },
    null,
    2,
  ),
)
