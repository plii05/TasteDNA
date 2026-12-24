import test from 'node:test'
import assert from 'node:assert/strict'
import { byId } from '../lib/gallery'
import { briefSearch } from '../lib/briefSearch'
import { visualIntent } from '../lib/visualIntent'
import report from '../docs/retrieval-extra.json'

test('the separate 12 bilingual title lookup scenarios replay with their original targets', () => {
  assert.equal(report.cases.length, 24)
  assert.equal(new Set(report.cases.map((x) => x.key)).size, 12)
  const totals = { v32: { top5: 0, top24: 0, first: 0 }, v33: { top5: 0, top24: 0, first: 0 } }
  for (const [i, c] of report.cases.entries()) {
    assert.ok(c.targets.every((id) => Object.hasOwn(byId, id)))
    const input = { query: c.query, zh: i % 2 === 0, hidden: [], muted: [] }
    const old = briefSearch({ ...input, positive: [], target: [], personal: false })
    const current = visualIntent(input)
    for (const version of ['v32', 'v33'] as const) {
      const works = version === 'v32' ? old.works : current.items
      const first = works.slice(0, 24).findIndex((a) => c.targets.includes(a.id)) + 1
      const top5 = first > 0 && first <= 5,
        top24 = first > 0
      const unknown = version === 'v32' ? old.unknown : current.unknown
      assert.deepEqual({ first: first || null, top5, top24, unknown }, c[version], c.query)
      totals[version].top5 += Number(top5)
      totals[version].top24 += Number(top24)
      totals[version].first += Number(first === 1)
    }
  }
  assert.deepEqual(totals, report.summary)
})
