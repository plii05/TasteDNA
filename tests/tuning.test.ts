import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, path, personalized, tags, vectors } from '../lib/gallery'
import { discover, modes } from '../lib/discovery'
import { readTune, rerank, setAxis, tuneDifference, tunePresets, tuned } from '../lib/tuning'
import type { Art } from '../lib/engine'

require.extensions['.css'] = () => {}
const { default: Tuning } = require('../app/Tuning') as typeof import('../app/Tuning')

const target = Array<number>(8).fill(0.5)
const base = personalized(all, target, [], [], 0.35)
const original = readTune(null)

test('tuning input validates IDs and eight axes and discards blocked reference images', () => {
  assert.deepEqual(original, { axes: Array(8).fill(null), anchor: '' })
  assert.deepEqual(readTune({ anchor: 'constructor', axes: [0, 1] }), original)
  assert.deepEqual(readTune({ anchor: '__proto__', axes: [1, 2, 3, 4, 5, 6, 7, 8, 9] }), original)
  const art = base[0]
  const raw = { axes: [0, -1, NaN, false, 22, '84', 99.5, 100], anchor: art.id }
  const input = readTune(raw)
  assert.deepEqual(input, { axes: [0, null, null, null, 22, null, null, 100], anchor: art.id })
  assert.equal(readTune(raw, [art.id], []).anchor, '')
  assert.equal(readTune(raw, [], [tags(art)[0]]).anchor, '')
  assert.deepEqual(readTune(JSON.parse(JSON.stringify(input))), input)
  assert.deepEqual(readTune({ ...raw, axes: new Array(8) }).axes, original.axes)
})

test('each axis moves the top ten toward its own endpoint without editing the profile or baseline', () => {
  const initial = base.slice()
  for (let i = 0; i < 8; i++) {
    const low = setAxis(original, target, i, 0)
    const high = setAxis(original, target, i, 100)
    const mean = (rows: Art[]) => rows.slice(0, 10).reduce((s, a) => s + a.v[i], 0) / 10
    assert.ok(mean(rerank(base, target, high)) - mean(rerank(base, target, low)) > 0.45)
    const reset = setAxis(high, target, i, 50)
    assert.equal(tuned(reset), false)
    assert.strictEqual(rerank(base, target, reset), base)
  }
  assert.deepEqual(original, readTune(null))
  assert.deepEqual(target, Array(8).fill(0.5))
  assert.deepEqual(initial, base)
})

test('every discovery mode retains its own exclusion rules, categories, and unique candidates', () => {
  const pick = byId.r136510
  const blocked = tags(pick)[0]
  const excluded = base.slice(0, 10)
  const category = base.filter((a) => a.cat === 'art' && !excluded.includes(a) && a !== pick)
  const setting = readTune({ axes: tunePresets[0].axes, anchor: base[3].id })
  const starts = new Set<string>()
  for (const mode of modes) {
    const source = discover(category, target, [pick], mode, [blocked], 132)
    const result = rerank(source, target, setting)
    assert.equal(result.length, source.length)
    assert.deepEqual(new Set(result), new Set(source))
    assert.ok(
      result.every((a) => a.cat === 'art' && !tags(a).includes(blocked) && !excluded.includes(a)),
    )
    assert.deepEqual(result, rerank(source, target, setting))
    starts.add(
      result
        .slice(0, 10)
        .map((a) => a.id)
        .join(),
    )
  }
  assert.equal(starts.size, modes.length)
  assert.deepEqual(rerank([], target, setting), [])
  assert.deepEqual(rerank([pick], target, setting), [pick])
})

test('a visual reference prioritizes similar subjects but never duplicates itself', () => {
  const pick = base[0]
  const setting = { ...original, anchor: pick.id }
  const result = rerank(base, target, setting)
  const closeness = (rows: Art[]) =>
    rows
      .slice(0, 6)
      .reduce(
        (s, a) => s + vectors[a.id].reduce((sum, x, i) => sum + x * vectors[pick.id][i], 0),
        0,
      ) / 6
  assert.ok(closeness(result) > closeness(base.slice(1)) + 0.07)
  assert.equal(result.at(-1), pick)
  assert.equal(result.filter((a) => a === pick).length, 1)
  assert.ok(!rerank(base.slice(1), target, setting).includes(pick))
})

test('tuning preview counts replaced images separately from moved positions and handles ties', () => {
  const [a, b, c] = base
  assert.deepEqual(tuneDifference([a, b], [b, a]), { n: 2, fresh: 0, moved: 2 })
  assert.deepEqual(tuneDifference([a, b], [a, c]), { n: 2, fresh: 1, moved: 1 })
  assert.deepEqual(tuneDifference([], []), { n: 0, fresh: 0, moved: 0 })
  const equal = base.map((art) => ({ ...art, v: target }))
  assert.deepEqual(rerank(equal, target, setAxis(original, target, 1, 0)), equal)
  const days = rerank(base, target, readTune(tunePresets[0]))
  const nights = rerank(base, target, readTune(tunePresets[2]))
  assert.equal(tuneDifference(days, nights).fresh, 6)
  assert.ok(days.slice(0, 6).every((a) => a.v[2] > 0.5))
  assert.ok(nights.slice(0, 6).every((a) => a.v[2] < 0.5))
})

test('the bilingual panel stays compact at rest, exposes all axes and reflects reranked thumbnails', () => {
  for (const zh of [true, false]) {
    const props = {
      zh,
      target,
      base,
      picks: [base[3]],
      items: base,
      value: original,
      onChange: () => {},
    }
    const html = renderToStaticMarkup(createElement(Tuning, props))
    assert.ok(html.includes('aria-expanded="false"') && !html.includes('<img'))
    const value = readTune(tunePresets[2])
    const items = rerank(base, target, value)
    const shown = renderToStaticMarkup(createElement(Tuning, { ...props, items, value }))
    assert.ok(shown.includes(zh ? '恢复原排序' : 'Reset order'))
    assert.ok(shown.includes(zh ? '原排序' : 'Before'))
    assert.equal(shown.match(/type="range"/g)?.length, 8)
    for (const art of items.slice(0, 6)) assert.ok(shown.includes(path(art)))
    const empty = renderToStaticMarkup(
      createElement(Tuning, { ...props, items: [], value, picks: [], base: [] }),
    )
    assert.ok(
      !empty.includes('<img') &&
        empty.includes(zh ? '当前没有候选作品' : 'No works in this selection'),
    )
  }
})
