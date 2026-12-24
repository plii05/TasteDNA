import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { bridgeBatches, bridgeCoverage } from '../lib/bridges'
import { all, axes, byId, categories, label, path, tags, workTitle } from '../lib/gallery'
import type { Art } from '../lib/engine'

require.extensions['.css'] = () => {}
const { default: Bridges } = require('../app/Bridges') as typeof import('../app/Bridges')
const blank = { positive: [], items: [], viewed: [], seen: [] }
const examples = categories.map((cat) => all.find((x) => x.cat === cat)!)
const source = byId.f3992
const noop = () => {}
const events = { open: noop, rate: noop, choose: noop }

test('footprints count each visible work once across all three types of evidence', () => {
  const empty = bridgeCoverage(blank)
  assert.deepEqual(
    Array.from(empty.counts),
    categories.map((cat) => [cat, 0]),
  )
  assert.equal(empty.touched, 0)
  assert.equal(empty.total, 0)
  assert.equal(empty.low, undefined)
  const partial = bridgeCoverage({
    positive: [source, source],
    viewed: [source.id, 'p7523', 'unknown', 'constructor'],
    seen: ['p7523', 'p11869', 'r136510'],
  })
  assert.equal(partial.touched, 3)
  assert.equal(partial.total, 4)
  assert.equal(partial.counts.get('fashion'), 1)
  assert.equal(partial.counts.get('photo'), 2)
  assert.equal(partial.counts.get('art'), 1)
  assert.equal(partial.low, 0)
  const seen = examples.map((x) => x.id)
  assert.equal(bridgeCoverage({ ...blank, seen }).low, undefined)
  const complete = bridgeCoverage({ ...blank, seen, viewed: ['p11869'] })
  assert.equal(complete.touched, 8)
  assert.equal(complete.low, 1)
})

function possibleReasons(source: Art, target: Art, zh: boolean) {
  const shared = tags(source)
    .filter((key) => tags(target).includes(key))
    .map((key) => label(key, zh))
  for (const [i, pair] of axes(zh).entries()) {
    const a = source.v[i]
    const b = target.v[i]
    if (Math.abs(a - b) <= 0.18 && ((a >= 0.6 && b >= 0.6) || (a <= 0.4 && b <= 0.4)))
      shared.push(pair[Number(a > 0.5)])
  }
  return shared
}

test('every pair explains a real cross-category match using an eligible target exactly once', () => {
  const positive = [source, byId.r136510, byId.s50003]
  const seen = ['p11869', 'n61001']
  const items = all.filter((x) => x.cat !== 'nature')
  const records = { positive, items: items.concat(items.slice(0, 5)), viewed: [], seen }
  const { paired, batches } = bridgeBatches(records, true)
  assert.ok(paired && batches.length > 1)
  assert.equal(batches[0].length, 2)
  assert.notEqual(batches[0][0].target.cat, batches[0][1].target.cat)
  const result = batches.flat()
  const ids = result.map((x) => x.target.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const { target, link } of result) {
    assert.ok(link && positive.includes(link.source))
    assert.notEqual(link.source.cat, target.cat)
    assert.ok(items.includes(target) && !positive.includes(target) && !seen.includes(target.id))
    assert.ok(link.shared.length > 0 && link.shared.length <= 2)
    const allowed = possibleReasons(link.source, target, true)
    assert.ok(link.shared.every((s) => allowed.includes(s)))
  }
  const en = bridgeBatches(records, false)
  assert.deepEqual(
    en.batches.flat().map((x) => x.target.id),
    ids,
  )
  assert.deepEqual(bridgeBatches(records, true).batches, batches)
})

test('category selection, empty pools and missing matches never invent an anchor', () => {
  const selected = bridgeBatches(
    { ...blank, positive: [source], items: all, focus: 'space' },
    false,
  )
  assert.ok(selected.paired && selected.batches.length)
  assert.ok(selected.batches.flat().every((x) => x.target.cat === 'space'))
  for (const positive of [[], [source]]) {
    const result = bridgeBatches(
      { ...blank, positive, items: [byId.f4419], focus: 'fashion' },
      true,
    )
    assert.equal(result.paired, false)
    assert.equal(result.batches[0][0].link, undefined)
    assert.equal(result.batches[0][0].target, byId.f4419)
  }
  assert.deepEqual(bridgeBatches({ ...blank, items: [source], focus: 'space' }, true).batches, [])
  assert.deepEqual(
    bridgeBatches({ ...blank, items: [source], positive: [source] }, true).batches,
    [],
  )
  assert.deepEqual(
    bridgeBatches({ ...blank, items: [source], seen: [source.id] }, true).batches,
    [],
  )
})

test('bilingual UI distinguishes a cold start from real matches and exposes the rate action', () => {
  const empty = renderToStaticMarkup(
    createElement(Bridges, { ...blank, ...events, zh: true, items: examples }),
  )
  assert.equal((empty.match(/aria-pressed="false"/g) ?? []).length, 8)
  assert.match(empty, /还没有足迹/)
  assert.match(empty, /先收藏/)
  assert.doesNotMatch(empty, /共同点/)
  const items = all.filter((x) => x.cat === 'space')
  const en = renderToStaticMarkup(
    createElement(Bridges, {
      ...blank,
      ...events,
      zh: false,
      items,
      positive: [source],
      focus: 'space',
    }),
  )
  assert.equal((en.match(/aria-pressed="true"/g) ?? []).length, 1)
  assert.ok(en.includes(path(source)) && en.includes(workTitle(source, false)))
  assert.ok(!en.includes(path(byId.a11893)))
  assert.match(en, /Clear selection/)
  assert.match(en, /In common/)
  assert.match(en, /Show more/)
  assert.equal((en.match(/aria-label="Rate · /g) ?? []).length, 2)
  const exhausted = renderToStaticMarkup(
    createElement(Bridges, { ...blank, ...events, zh: false, focus: 'space' }),
  )
  assert.match(exhausted, /No suggestions here/)
  assert.match(exhausted, /Clear selection/)
  assert.doesNotMatch(exhausted, /Show more|<img /)
})
