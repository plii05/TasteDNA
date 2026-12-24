import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { portrait, type AppState } from '../lib/archive'
import { all, categories, category, path } from '../lib/gallery'
import { chooseDomain, domainProfiles, domainTraits, initialPair } from '../lib/domainTaste'

require.extensions['.css'] = () => {}
const { default: DomainTaste } =
  require('../app/DomainTaste') as typeof import('../app/DomainTaste')

function saved(ids: string[]): AppState {
  return {
    zh: true,
    night: false,
    draft: null,
    done: null,
    history: [],
    hidden: [],
    boards: [{ id: 'main', name: '', ids }],
  }
}

function render(state: AppState) {
  return renderToStaticMarkup(
    createElement(DomainTaste, {
      state,
      explore() {},
      open() {},
      start() {},
    }),
  )
}

const samples = categories.map((cat) => all.filter((a) => a.cat === cat).slice(0, 7))
const [a, b, c] = samples

test('domain evidence matches the portrait, excluding duplicates, drafts, history, hidden and project-only works', () => {
  const state = saved([a[0].id, a[1].id, a[2].id, 'unknown', 'constructor'])
  state.boards.push(
    { id: 'personal', name: 'Another', ids: [a[1].id, b[0].id] },
    { id: 'project', name: 'Studio', ids: [b[0].id, b[1].id], projectOnly: true },
  )
  state.done = {
    seed: 5,
    cats: [],
    votes: [
      { a: a[0].id, b: c[0].id, choice: 'both' },
      { a: a[3].id, b: a[4].id, choice: 'skip' },
      { a: b[2].id, b: b[3].id, choice: 'none' },
      { a: c[1].id, b: c[2].id, choice: 'a' },
      { a: c[3].id, b: c[4].id, choice: 'b' },
    ],
  }
  state.hidden = [a[2].id, c[1].id]
  state.draft = { seed: 8, cats: [], votes: [{ a: a[5].id, b: a[6].id, choice: 'both' }] }
  state.history = [{ ...portrait(state), ids: [b[6].id], kind: 'previous', at: null }]
  const groups = domainProfiles(state)
  const ids = groups.flatMap((group) => group.items.map((art) => art.id)).sort()
  assert.deepEqual(ids, [a[0].id, a[1].id, b[0].id, c[0].id, c[4].id].sort())
  assert.deepEqual(ids, portrait(state).ids.sort())
  assert.deepEqual(
    groups.map((g) => g.cat),
    categories,
  )
})

test('each category uses its own average, actual colors and nearest representative first', () => {
  const groups = domainProfiles(saved(samples.flat().map((art) => art.id)))
  for (const [i, group] of groups.entries()) {
    const works = samples[i]
    assert.equal(group.items.length, works.length)
    assert.ok(group.items.every((art) => art.cat === group.cat))
    const mean = works[0].v.map((_, j) => works.reduce((s, art) => s + art.v[j], 0) / works.length)
    assert.deepEqual(group.mean, mean)
    const distances = group.items.map((art) => art.v.reduce((s, x, j) => s + (x - mean[j]) ** 2, 0))
    assert.deepEqual(
      distances,
      [...distances].sort((x, y) => x - y),
    )
    const colors = new Set(works.flatMap((art) => art.palette))
    assert.ok(group.colors.length && group.colors.every((color) => colors.has(color)))
  }
})

test('default comparison prioritizes populated domains and selecting the opposite side swaps them', () => {
  const groups = domainProfiles(
    saved([a[0].id, ...b.slice(0, 2).map((art) => art.id), ...c.map((art) => art.id)]),
  )
  const pair = initialPair(groups)
  assert.deepEqual(pair, [c[0].cat, b[0].cat])
  assert.deepEqual(chooseDomain(pair, 0, b[0].cat), [b[0].cat, c[0].cat])
  assert.deepEqual(chooseDomain(pair, 1, c[0].cat), [b[0].cat, c[0].cat])
  assert.deepEqual(chooseDomain(pair, 0, a[0].cat), [a[0].cat, b[0].cat])
  assert.deepEqual(chooseDomain(pair, 1, a[0].cat), [c[0].cat, a[0].cat])
  assert.deepEqual(
    groups.map((g) => g.cat),
    categories,
  )
})

test('gaps match the displayed numbers, and absent sides never receive invented scores', () => {
  const [left, right] = domainProfiles(saved([]))
  assert.equal(left.mean, null)
  assert.deepEqual(left.colors, [])
  assert.deepEqual(domainTraits(left, right), [])
  left.mean = [0.505, 0.2, 0.9]
  assert.deepEqual(
    domainTraits(left, right).map((row) => row.i),
    [2, 1, 0],
  )
  assert.ok(domainTraits(right, left).every((row) => row.a === null && row.gap === null))
  right.mean = [0.504, 0.8, 0.48]
  assert.deepEqual(domainTraits(left, right), [
    { i: 1, a: 20, b: 80, gap: 60 },
    { i: 2, a: 90, b: 48, gap: 42 },
    { i: 0, a: 51, b: 50, gap: 1 },
  ])
})

test('empty and single-category states show the actual amount of evidence and actions in both languages', () => {
  const empty = render(saved([]))
  assert.doesNotMatch(empty, /<img|dt-measure|dt-scale/)
  assert.equal(empty.match(/还没有选图/g)?.length, 2)
  const single = render({ ...saved([b[0].id]), zh: false })
  assert.equal(single.match(/<img/g)?.length, 1)
  assert.ok(single.includes(path(b[0])))
  assert.match(single, /Based on 1 work · Small sample/)
  assert.match(single, /Only one collection has picks/)
  assert.ok(single.includes('Explore · ' + category(b[0].cat, false)))
  assert.ok(single.includes('Take test · ' + category(b[0].cat, false)))
  assert.equal(single.match(/<option /g)?.length, categories.length * 2)
})

test('comparison shows three representative works per side and starts with the biggest differences', () => {
  const state = saved([...a, ...c].map((art) => art.id))
  const html = render(state)
  assert.equal(html.match(/<img/g)?.length, 6)
  assert.equal(html.match(/class="dt-measure"/g)?.length, 3)
  assert.match(html, /差异最大的特征/)
  assert.match(html, /展开全部维度/)
  assert.match(html, /整体画像/)
  assert.doesNotMatch(html, /样本较少/)
  assert.ok(html.includes('单项测试 · ' + category(c[0].cat, true)))
})
