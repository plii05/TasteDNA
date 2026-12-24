import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { normalizeHex } from '../lib/colorMatch'
import { composeJourney, harmony, journeys, neutral, schemes } from '../lib/colorJourney'
import { all, byId, path, tags } from '../lib/gallery'
import { eligible } from '../lib/recipes'

test('eight curated palettes use 40 distinct real photos with measured colors in slot order', () => {
  assert.equal(journeys.length, 8)
  assert.equal(new Set(journeys.flatMap((j) => j.ids)).size, 40)
  for (const { ids, colors } of journeys) {
    const shot = composeJourney(all, undefined, { kind: 'palette', base: colors[0].toUpperCase() })
    assert.equal(shot.scheme, 'curated')
    assert.deepEqual(shot.ids, ids)
    assert.deepEqual(shot.colors, colors)
    assert.notEqual(shot.colors, colors)
    ids.forEach((id, i) => assert.ok(byId[id].palette.includes(colors[i])))
  }
  assert.deepEqual(composeJourney(all).ids, journeys[0].ids)
  assert.deepEqual(harmony('invalid'), harmony(journeys[0].colors[0]))
})
test('every harmony keeps the exact seed and five distinct RGB colors, including near grayscale and extremes', () => {
  for (const color of [
    '#000',
    '#fff',
    '#777',
    '#7a7a7b',
    '#b2b2b3',
    '424243',
    '#00f',
    '#f00',
    '#f0f',
    '#0fc',
    '#fdfdfc',
    '#81003a',
  ]) {
    for (const scheme of schemes) {
      const result = harmony(color, scheme)
      assert.equal(result.colors[0], normalizeHex(color))
      assert.equal(new Set(result.colors).size, 5, color + scheme)
      for (const c of result.colors) assert.equal(normalizeHex(c), c)
      if (neutral(color)) {
        assert.equal(result.scheme, 'mono')
        assert.ok(result.colors.every(neutral))
      }
    }
  }
})
test('the opposing hues of red approach cyan and the split triad uses green and blue', () => {
  const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
  const against = harmony('f00', 'opposite').colors
  for (const c of against.slice(3)) {
    const [r, g, b] = rgb(c)
    assert.ok(r < g && g === b)
  }
  const triad = harmony('#f00', 'triad').colors
  const [, first, second, third, fourth] = triad.map(rgb)
  for (const [r, g, b] of [first, second]) assert.ok(g > r && r === b)
  for (const [r, g, b] of [third, fourth]) assert.ok(b > r && r === g)
  const neighbors = harmony('#f00').colors.map(rgb)
  assert.equal(harmony('#f00').scheme, 'near')
  assert.ok(neighbors[1][2] > neighbors[1][1] && neighbors[4][1] > neighbors[4][2])
})
test('real image matching honors the color target, locks and targeted replacements without mutating snapshots', () => {
  const source = composeJourney(all, undefined, {
    kind: 'palette',
    base: byId.f4419.palette[0],
    scheme: 'opposite',
  })
  assert.equal(source.ids[0], 'f4419')
  source.pinned = [source.ids[0], source.ids[3]]
  const start = structuredClone(source)
  const updated = composeJourney(all, source, { kind: 'swap', id: source.ids[1] })
  assert.equal(updated.ids.length, 5)
  assert.equal(updated.ids.filter((id, i) => id !== source.ids[i]).length, 1)
  assert.notEqual(updated.ids[1], source.ids[1])
  assert.deepEqual(composeJourney(all, source, { kind: 'swap', id: source.ids[0] }).ids, source.ids)
  for (const next of [
    composeJourney(all, source, { kind: 'palette', base: '#12a', scheme: 'triad' }),
    composeJourney(all, source, { kind: 'palette', base: journeys[2].colors[0] }),
    composeJourney(all, source, { kind: 'swap' }),
  ]) {
    assert.equal(new Set(next.ids).size, 5)
    assert.equal(next.ids[0], source.ids[0])
    assert.equal(next.ids[3], source.ids[3])
  }
  assert.deepEqual(source, start)
})
test('hidden and muted items cannot reappear when restoring earlier choices or reapplying curated looks', () => {
  const first = composeJourney(all)
  const hidden = [first.ids[0]],
    muted = [tags(byId[first.ids[1]])[0]]
  const pool = eligible(all, hidden, muted)
  first.pinned = [...first.ids]
  for (const state of [
    composeJourney(pool, first),
    composeJourney(pool, first, { kind: 'palette', base: first.colors[0] }),
  ]) {
    assert.equal(new Set(state.ids).size, 5)
    assert.ok(state.ids.every((id) => pool.includes(byId[id])))
    assert.ok(state.pinned.every((id) => state.ids.includes(id)))
    assert.ok(!state.ids.includes(first.ids[0]) && !state.ids.includes(first.ids[1]))
  }
  const one = composeJourney([byId[first.ids[4]], byId[first.ids[4]]], first)
  assert.deepEqual(one.ids, [first.ids[4]])
  assert.deepEqual(one.pinned, one.ids)
  const none = composeJourney([], first)
  assert.deepEqual(none.ids, [])
  assert.deepEqual(none.pinned, [])
})
test('shuffling uses fresh picks first and can continue when a small gallery is exhausted', () => {
  const pool = all.slice(0, 15)
  const first = composeJourney(pool)
  const second = composeJourney(pool, first, { kind: 'swap' })
  const third = composeJourney(pool, second, { kind: 'swap' })
  assert.equal(new Set([...first.ids, ...second.ids, ...third.ids]).size, 15)
  const fourth = composeJourney(pool, third, { kind: 'swap' })
  assert.equal(new Set(fourth.ids).size, 5)
  assert.ok(fourth.ids.every((id) => !third.ids.includes(id)))
})
test('the color journey renders bilingual exploration and transfer controls with no hidden media', () => {
  require.extensions['.css'] = () => {}
  const Page = (require('../app/ColorJourney') as typeof import('../app/ColorJourney')).default
  const render = (zh: boolean, hidden: string[] = [], initial = '') =>
    renderToStaticMarkup(
      createElement(Page, {
        zh,
        hidden,
        initial,
        muted: [],
        save() {},
        explore() {},
        analyze() {},
        tools: { zh, saved: [], open() {}, toggle() {} },
      }),
    )
  const cn = render(true)
  assert.match(cn, /橙光海岸/)
  assert.match(cn, /存为灵感板/)
  assert.match(cn, /调色与导出/)
  assert.equal(cn.match(/<img /g)?.length, 5)
  const en = render(false, [journeys[0].ids[0]])
  assert.ok(!en.includes(path(byId[journeys[0].ids[0]])))
  assert.match(en, /Save as board/)
  assert.match(en, /Analyze set/)
  const mono = render(false, [], '#fff')
  assert.match(mono, /neutral base/)
  assert.doesNotMatch(mono, /Opposite/)
  const empty = render(
    true,
    all.map((a) => a.id),
  )
  assert.match(empty, /没有可用的作品/)
  assert.doesNotMatch(empty, /<img /)
  assert.equal(empty.match(/disabled=""/g)?.length, 2)
})
