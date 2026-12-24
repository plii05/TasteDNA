import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, categories, path, tags } from '../lib/gallery'
import { spaceIndex } from '../lib/space'
import {
  colorPair,
  distances,
  matchExamples,
  matchSource,
  mediums,
  nearestColor,
  priorities,
  rankMatches,
  targetMedium,
  transferNotes,
  transferSelection,
} from '../lib/translate'
require.extensions['.css'] = () => {}
const { default: Translate } = require('../app/Translate') as typeof import('../app/Translate')
const source = byId.n61021
const target = byId.r134072

test('each of the eight domains transfers into every other domain with no hidden work or repeated results', () => {
  const data = mediums(['r111654', 'f4316'], ['ornate'])
  assert.equal(data.genres.length, 8)
  const order = data.visible.map((a) => a.id)
  for (const c of categories) {
    const a = data.visible.find((a) => a.cat === c)!
    for (const dest of categories) {
      const list = rankMatches(a, data.visible, dest, 'balance')
      assert.equal(list.length, dest === c ? 0 : data.visible.filter((b) => b.cat === dest).length)
      assert.equal(list.length, new Set(list.map((b) => b.id)).size)
      assert.ok(
        list.every(
          (b) =>
            b.cat === dest && b.id !== a.id && data.ids.has(b.id) && !tags(b).includes('ornate'),
        ),
      )
    }
  }
  assert.deepEqual(
    data.visible.map((a) => a.id),
    order,
  )
})
test('stored source is a stronger hint than likes, with safe fallbacks for exclusions and exhausted galleries', () => {
  const full = mediums([], [])
  assert.equal(matchSource(full, source.id, [target.id]), source)
  assert.equal(matchSource(full, '__proto__', [target.id]), target)
  assert.equal(matchSource(full, '', [])?.id, matchExamples[0])
  const hidden = mediums([source.id], [])
  assert.equal(matchSource(hidden, source.id, [target.id]), target)
  assert.deepEqual(rankMatches(source, hidden.visible, 'art', 'shape'), [])
  assert.equal(targetMedium(['life'], 'life'), undefined)
  assert.equal(targetMedium(['design', 'life'], 'life', 'life'), 'design')
  assert.equal(
    matchSource(
      mediums(
        all.map((a) => a.id),
        [],
      ),
      '',
      [],
    ),
    undefined,
  )
})
test('priority and weight actually change matching. At full emphasis only the selected signal matters', () => {
  const picks = new Set()
  for (const key of priorities) {
    const list = rankMatches(source, all, 'art', key, '', 100)
    picks.add(list[0].id)
    if (key === 'balance') continue
    const d = list.map((b) => distances(source, b)[key])
    assert.ok(d.every((x, i) => i === 0 || d[i - 1] <= x))
    assert.notDeepEqual(
      list.map((a) => a.id),
      rankMatches(source, all, 'art', key, '', 35).map((a) => a.id),
    )
  }
  assert.ok(picks.size >= 3)
  assert.deepEqual(distances(source, target), distances(target, source))
  for (const value of Object.values(distances(source, source))) assert.ok(value === 0)
})
test('locked swatches retrieve actual nearest colors in OKLab, while other modes ignore a stale lock', () => {
  const different = new Set()
  for (const hex of source.palette) {
    const sorted = rankMatches(source, all, 'art', 'palette', hex, 100)
    const pair = colorPair(source, sorted[0], hex)
    different.add(sorted[0].id)
    assert.equal(pair.from, hex)
    assert.ok(sorted[0].palette.includes(pair.to))
    assert.ok(sorted.every((a) => nearestColor(hex, a).gap >= pair.gap))
  }
  assert.ok(different.size > 1)
  assert.deepEqual(
    rankMatches(source, all, 'art', 'shape', source.palette[2]),
    rankMatches(source, all, 'art', 'shape'),
  )
  const pair = colorPair(source, target)
  assert.ok(source.palette.every((hex) => nearestColor(hex, target).gap >= pair.gap))
})
test('the comparison explains the same eight actual dimensions, including ties, for both languages', () => {
  for (const z of [true, false]) {
    const { dimensions, summary } = transferNotes(source, target, z)
    assert.equal(dimensions.length, 8)
    assert.ok(summary.includes('17'))
    for (const { i, from, to, gap } of dimensions) {
      assert.equal(from, Math.round(source.v[i] * 100))
      assert.equal(to, Math.round(target.v[i] * 100))
      assert.equal(gap, Math.abs(from - to))
    }
    assert.match(transferNotes(source, source, z).summary, z ? /相同/ : /equal/)
  }
})
test('handoff preserves reference, current match and pins while respecting filters and total cap', () => {
  const ids = mediums([matchExamples[2]], []).ids
  const result = transferSelection(source.id, target.id, [target.id, ...matchExamples], ids)
  assert.deepEqual(result, [
    source.id,
    target.id,
    ...matchExamples
      .slice(1)
      .filter((id) => ids.has(id))
      .slice(0, 4),
  ])
})
test('bilingual source, alternatives, filters and empty states render offline', () => {
  const noop = () => {}
  function render(zh: boolean, hidden: string[], muted: string[] = []) {
    const index = spaceIndex({ boards: [], shortlist: [], opened: [], votes: [], hidden, muted })
    return renderToStaticMarkup(
      createElement(Translate, {
        tools: { zh, saved: [], open: noop, toggle: noop },
        index,
        anchor: source.id,
        positive: [source],
        hidden,
        muted,
        curate: noop,
        portfolio: noop,
      }),
    )
  }
  for (const z of [true, false]) {
    const page = render(z, [])
    assert.ok(page.includes(z ? '风格迁移' : 'Style transfer'))
    assert.ok(page.includes(path(source)))
    assert.ok(page.includes(path(target)))
    assert.ok(page.includes(z ? '智能策展' : 'Smart curation'))
    assert.ok(page.includes(z ? '制作作品集' : 'Portfolio'))
    assert.ok(!render(z, [source.id]).includes(path(source)))
    assert.ok(!render(z, [], [tags(source)[0]]).includes(path(source)))
    const one = render(
      z,
      all.filter((a) => a.cat !== source.cat).map((a) => a.id),
    )
    assert.ok(one.includes(z ? '至少需要两个领域' : 'At least two categories'))
    assert.doesNotMatch(
      render(
        z,
        all.map((a) => a.id),
      ),
      /<img/,
    )
  }
})
