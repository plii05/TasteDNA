import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, categories, path, tags, workTitle } from '../lib/gallery'
import { retrievalBenchmark } from '../lib/retrievalEval'
import { visualIntent } from '../lib/visualIntent'
import { fuseVisual } from '../lib/visualFusion'
import report from '../docs/retrieval-eval.json'
require.extensions['.css'] = () => {}
const { default: RetrievalBenchmark } =
  require('../app/RetrievalBenchmark') as typeof import('../app/RetrievalBenchmark')

test('text-only check reproduces both versions, both translations and the preselected gallery targets', () => {
  const result = retrievalBenchmark()
  assert.deepEqual(result, report)
  assert.equal(result.design.gallery, all.length)
  assert.equal(result.design.pairs, 16)
  assert.equal(new Set(result.cases.map((r) => r.key)).size, result.design.pairs)
  assert.equal(
    new Set(result.cases.flatMap((r) => [r.zh.query, r.en.query])).size,
    result.design.pairs * 2,
  )
  assert.deepEqual(
    new Set(result.cases.flatMap((r) => r.targets.map((w) => byId[w.id].cat))),
    new Set(categories),
  )
  for (const row of result.cases) {
    for (const goal of row.targets) {
      assert.equal(goal.zh, workTitle(byId[goal.id], true))
      assert.equal(goal.en, workTitle(byId[goal.id], false))
    }
  }
})
test('first hit is one-based, counted at most once per query and null for misses at the common depth', () => {
  for (const language of ['zh', 'en', 'all'] as const) {
    const summary = report.summary[language]
    for (const mode of ['baseline', 'current'] as const) {
      const counts = { hit1: 0, hit5: 0, hit24: 0, complete: 0 }
      let n = 0
      for (const row of report.cases)
        for (const lang of ['zh', 'en'] as const) {
          if (language !== 'all' && lang !== language) continue
          n++
          const { first, order, unknown, chips } = row[lang][mode]
          assert.ok(order.length <= 24)
          assert.equal(order.length, new Set(order).size)
          const hits = order
            .map((id, i) => (row.targets.some((a) => a.id === id) ? i + 1 : 0))
            .filter(Boolean)
          assert.equal(first, hits[0] ?? null)
          if (hits.includes(1)) counts.hit1++
          if (hits.some((rank) => rank <= 5)) counts.hit5++
          if (hits.length) counts.hit24++
          if (!unknown.length && chips.length) counts.complete++
        }
      assert.equal(summary.queries, n)
      assert.deepEqual(summary[mode], counts)
    }
  }
})
test('bilingual inspection displays both rankings but masks local exclusions without altering the sample', () => {
  const first = report.cases[0]
  const target = byId[first.targets[0].id]
  for (const zh of [true, false]) {
    const props = { zh, download: () => {}, visit: () => {} }
    const render = (hidden: string[] = [], muted: string[] = []) =>
      renderToStaticMarkup(createElement(RetrievalBenchmark, { ...props, hidden, muted }))
    const html = render()
    assert.ok(html.includes(first[zh ? 'zh' : 'en'].query))
    assert.ok(html.includes(zh ? '用这句话找图' : 'Try this query'))
    assert.ok(html.includes(zh ? '仅文字检索' : 'text only'))
    const trial = first[zh ? 'zh' : 'en']
    assert.equal(
      (html.match(/loading="lazy"/g) || []).length,
      first.targets.length +
        Math.min(5, trial.current.order.length) +
        Math.min(5, trial.baseline.order.length),
    )
    assert.ok(html.includes(path(target)))
    for (const masked of [render([target.id]), render([], tags(target))]) {
      assert.ok(!masked.includes(path(target)))
      assert.ok(masked.includes(zh ? '本机已隐藏' : 'Hidden here'))
      assert.ok(
        masked.includes(report.summary.all.current.hit5 + ' / ' + report.summary.all.queries),
      )
    }
  }
})

test('a query replay without personalization or image input reproduces the published ranking in either interface language', () => {
  for (const sample of report.cases)
    for (const query of [sample.en, sample.zh]) {
      const input = { query: query.query, zh: query === sample.en, hidden: [], muted: [] }
      const intent = visualIntent(input)
      const results = fuseVisual({
        intent,
        mode: 'balanced',
        mix: 50,
        positive: [],
        target: [],
        hidden: [],
        muted: [],
        personal: false,
      })
      assert.deepEqual(
        results.works.map((a) => a.id),
        query.current.order,
      )
    }
  const cover = report.cases.find((c) => c.key === 'monet')!
  const target = byId[cover.targets[0].id]
  assert.ok(target.w > target.h)
  assert.ok(cover.zh.current.chips.some((c) => c.id === 'coverLayout' && !c.soft))
  assert.equal(cover.zh.current.first, null)
})
