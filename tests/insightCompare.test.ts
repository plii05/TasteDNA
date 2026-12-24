import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, path, tags } from '../lib/gallery'
import type { Visual } from '../lib/reference'
import reference from '../lib/reference-index.json'
import { spaceIndex } from '../lib/space'
import { visualAxes } from '../lib/insightSignals'
import { axisEvidence, comparison, type CompareSource } from '../lib/insightCompare'

require.extensions['.css'] = () => {}
const { default: InsightCompare } =
  require('../app/InsightCompare') as typeof import('../app/InsightCompare')

const [a, b, c, d, e, f, g, h] = all.map((x) => x.id)
const refs: Record<string, Visual> = reference
const neutral = [50, 50, 50, 50, 50]
const empty = { boards: [], shortlist: [], opened: [], votes: [], hidden: [], muted: [] }
const index = spaceIndex({
  ...empty,
  hidden: [h],
  votes: [
    { a, b, choice: 'a' },
    { a: b, b: c, choice: 'b' },
    { a: c, b: d, choice: 'both' },
    { a: e, b: f, choice: 'skip' },
    { a: f, b: g, choice: 'none' },
    { a: h, b: a, choice: 'a' },
  ],
  boards: [
    { id: 'main', name: 'test save', ids: [g, a, h, a] },
    { id: 'other', name: 'private', ids: [d, b, e] },
  ],
})

test('the shared comparison scale counts unique visible positive votes and separate saves', () => {
  assert.deepEqual(index.groups.selected, [a, c, d])
  assert.deepEqual(index.groups.saved, [g, a])
  const chosen = comparison(neutral, index.groups.selected)
  assert.equal(chosen.count, 3)
  assert.deepEqual(chosen.axes, visualAxes([refs[a], refs[c], refs[d]]))
  assert.deepEqual(
    comparison(neutral, [a, d, c, a, h + 'missing', 'constructor', '__proto__', 'local-secret']),
    chosen,
  )
  assert.deepEqual(comparison(neutral, index.groups.saved).axes, visualAxes([refs[g], refs[a]]))
  assert.deepEqual(
    comparison(
      neutral,
      all.map((x) => x.id),
    ).axes,
    neutral,
  )
  const muted = spaceIndex({ ...empty, votes: [{ a, b, choice: 'a' }], muted: [tags(byId[a])[0]] })
  assert.deepEqual(muted.groups.selected, [])
})

test('closest and widest differences compare the rounded values and ties use first axis', () => {
  const ids = all.map((x) => x.id)
  assert.deepEqual(comparison([29, 51, 45, 72, 73], ids), {
    closest: 1,
    gap: 4,
    axes: neutral,
    count: all.length,
  })
  assert.deepEqual(comparison(neutral, ids), {
    closest: 0,
    gap: 0,
    axes: neutral,
    count: all.length,
  })
  assert.deepEqual(comparison(neutral, []), { closest: -1, gap: -1, axes: [], count: 0 })
  for (const input of [[], [0, 50, 100], [0, 0, 0, 0, NaN], [-1, 0, 20, 10, 0]]) {
    const result = comparison(input, [a])
    assert.equal(result.gap, -1)
    assert.equal(result.closest, -1)
  }
})

test('evidence shows the actual low, lower median and high image of each source', () => {
  const ids = [a, b, c, d, e, f]
  for (let i = 0; i < 5; i++) {
    const values = ids.map((id) => visualAxes([refs[id]])[i]).sort((x, y) => x - y)
    const works = axisEvidence([...ids, 'private', a], i)
    assert.deepEqual(
      works.map((row) => row.value),
      [values[0], values[2], values[5]],
    )
    assert.equal(new Set(works.map((row) => row.id)).size, 3)
    assert.deepEqual(axisEvidence(ids.slice().reverse(), i), works)
    assert.equal(axisEvidence([a, a, 'constructor'], i).length, 1)
  }
  for (const invalid of [-1, 0.5, 5, Infinity]) assert.deepEqual(axisEvidence(ids, invalid), [])
  assert.deepEqual(axisEvidence([], 0), [])
})

function panel(source: CompareSource, zh: boolean, guest = false, noData = false) {
  return renderToStaticMarkup(
    createElement(InsightCompare, {
      index: noData ? spaceIndex(empty) : index,
      source,
      zh,
      guest,
      axes: neutral,
      count: 12,
      test: () => {},
      selectSource: () => {},
    }),
  )
}

test('comparison evidence, labels and caveat refer only to the chosen group', () => {
  const html = panel('selected', true)
  assert.ok(html.includes('照片与测试选择') && html.includes('不足 5 张'))
  assert.equal(html.match(/<img /g)?.length, 3)
  for (const id of [a, c, d]) assert.ok(html.includes(path(byId[id])))
  for (const id of [b, e, f, g, h]) assert.ok(!html.includes(path(byId[id])))
  assert.ok(!html.includes('private') && !html.includes('test save'))
  assert.match(html, /都喜欢/)
  const en = panel('saved', false)
  assert.equal(en.match(/<img /g)?.length, 2)
  assert.ok(en.includes('Photos and saved works'))
  assert.ok(en.includes('fewer than five images'))
  assert.ok(!en.includes(path(byId[h])))
})

test('guest comparisons identify the example basis and empty test picks offer the real test', () => {
  const guest = panel('catalog', true, true, true)
  assert.match(guest, /样片与可见馆藏/)
  assert.match(guest, /切换到测试或收藏/)
  assert.match(guest, /取整后相同/)
  assert.ok(!guest.includes('不足 5 张'))
  const en = panel('selected', false, false, true)
  assert.match(en, /Take the taste test/)
  assert.doesNotMatch(en, /<img |NaN|Infinity/)
  const saves = panel('saved', true, false, true)
  assert.ok(saves.includes('还没有可见的收藏作品'))
  assert.doesNotMatch(saves, /<img |去做审美测试/)
})
