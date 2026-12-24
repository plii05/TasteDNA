import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, categories, path, tags } from '../lib/gallery'
import { edits } from '../lib/edits'
import type { AppState } from '../lib/archive'
import type { Art } from '../lib/engine'
import { selectionReport } from '../lib/tasteReport'
import { points } from '../lib/evidence'
import { lensSources, lensReport, lensPair, tryLensSwap, lensBook } from '../lib/styleLens'
import { bookLimit } from '../lib/book'
require.extensions['.css'] = () => {}
const { default: StyleLens } = require('../app/StyleLens') as typeof import('../app/StyleLens')

const guest: AppState = {
  draft: null,
  done: null,
  hidden: [],
  history: [],
  boards: [{ id: 'main', name: '', ids: [] }],
  zh: true,
  night: false,
}
const noop = () => {}
const prints = edits.find((e) => e.slug === 'noir')!.ids.map((id) => byId[id])
const [first, second, third] = prints
const render = (zh: boolean, positive: Art[] = [], focus: Art[] = [], state = guest) =>
  renderToStaticMarkup(
    createElement(StyleLens, {
      tools: { zh, saved: [], toggle: noop, open: noop },
      state,
      positive,
      target: Array(8).fill(0.5),
      focus,
      pair: noop,
      book: noop,
      find: noop,
      start: noop,
    }),
  )

test('lens sources filter all paths before choosing a demo and never use stale data', () => {
  const { picks, selection, pool, examples } = lensSources(
    [first, first, second],
    [...prints, ...prints],
    [first.id],
    tags(third).slice(0, 1),
  )
  assert.equal(examples.length, 0)
  assert.ok(!pool.includes(first) && !pool.includes(third))
  assert.deepEqual(picks, pool.includes(second) ? [second] : [])
  assert.deepEqual(
    selection,
    prints.filter((a) => pool.includes(a)),
  )
  const demo = lensSources([], [], [first.id], [])
  assert.ok(demo.examples.length)
  assert.ok(demo.examples.every((row) => row.works.length === 6 && !row.works.includes(first)))
  assert.equal(
    lensSources(
      [],
      [],
      all.map((a) => a.id),
      [],
    ).examples.length,
    0,
  )
  assert.equal(lensReport([], pool), null)
})

test('match the established domain-weighted report and recompute its reference for filtered fields', () => {
  for (const entry of edits) {
    const works = entry.ids.map((id) => byId[id])
    const source = lensReport([...works, works[0]], all)!
    const report = selectionReport(works)!
    assert.deepEqual(source.works, works)
    assert.equal(source.lead, report.rows[0].i)
    for (const row of report.rows) {
      assert.equal(source.metrics[row.i].mean, row.selected)
      assert.equal(source.metrics[row.i].baseline, row.reference)
      assert.equal(source.metrics[row.i].delta, row.delta)
    }
  }
  const subset = all.slice(0, 4).concat(all.filter((a) => a.cat === 'space').slice(0, 2))
  const report = lensReport([subset[0], subset[4], subset[5]], subset)!
  for (const { i, mean, baseline, delta } of report.metrics) {
    const weighted =
      (subset.slice(0, 4).reduce((sum, a) => sum + a.v[i], 0) / 4 +
        subset[4].v[i] +
        subset[5].v[i]) /
      3
    assert.equal(baseline, points(weighted))
    assert.equal(delta, mean - baseline)
  }
})

test('all eight axes find same-field counterpoints outside the picks and avoid disallowed options', () => {
  for (const category of categories) {
    const rows = all.filter((a) => a.cat === category).slice(0, 4)
    const report = lensReport(rows, all)!
    for (let axis = 0; axis < 8; axis++) {
      const { reference, options } = lensPair(report, all, axis, '', [])
      assert.ok(rows.includes(reference) && options.length)
      for (const a of options) {
        assert.equal(a.cat, category)
        assert.ok(!rows.includes(a))
        assert.ok(Math.abs(points(a.v[axis]) - points(reference.v[axis])) >= 15)
      }
      const limited = lensPair(report, all, axis, reference.id, [options[0]])
      assert.equal(reference, limited.reference)
      assert.ok(!limited.options.includes(options[0]))
      assert.equal(lensPair(report, rows, axis, '', []).options.length, 0)
    }
  }
})

test('a trial replaces exactly one work, keeps references fixed and leaves source objects unchanged', () => {
  const original = lensReport(prints, all)!
  const { reference, options } = lensPair(original, all, original.lead, second.id, [])
  const replacement = options[0]
  assert.equal(reference, second)
  const before = prints.slice()
  const trial = tryLensSwap(prints, reference, replacement)
  const study = lensReport(trial, all)!
  assert.deepEqual(prints, before)
  assert.deepEqual(trial, [first, replacement, ...prints.slice(2)])
  for (const { i, baseline } of study.metrics) {
    assert.equal(baseline, original.metrics[i].baseline)
    const expected = (replacement.v[i] - second.v[i]) / prints.length
    assert.ok(Math.abs(study.exact[i] - original.exact[i] - expected) < 1e-10)
  }
  assert.equal(tryLensSwap(prints, reference, first), prints)
  assert.equal(
    tryLensSwap(
      prints,
      reference,
      all.find((a) => a.cat !== second.cat),
    ),
    prints,
  )
  assert.deepEqual(
    lensBook(trial, replacement),
    trial.map((a) => a.id),
  )
  for (const current of [all[0], all[58], all[all.length - 1]]) {
    const ids = lensBook(all, current)
    assert.equal(ids.length, bookLimit)
    assert.ok(ids.includes(current.id))
    const start = all.indexOf(byId[ids[0]])
    assert.deepEqual(
      ids,
      all.slice(start, start + bookLimit).map((a) => a.id),
    )
  }
})

test('bilingual examples are marked, trial controls are actionable, sparse cases stay descriptive', () => {
  for (const zh of [true, false]) {
    const demo = render(zh)
    assert.ok(demo.includes(zh ? '示例 · 黑白节拍' : 'Example · In black &amp; white'))
    assert.ok(demo.includes(zh ? '试换这件' : 'Try the swap'))
    const one = render(zh, prints, [first])
    assert.ok(one.includes(zh ? '单件观察' : 'One work in focus'))
    assert.ok(one.includes(zh ? '样本少于三件' : 'Fewer than three works'))
    assert.ok(one.includes(zh ? '我的偏好' : 'My picks'))
    assert.ok(one.includes(zh ? '本次选图' : 'Selection'))
    assert.ok(!one.includes(zh ? '换示例' : 'Another example'))
    const profile = render(zh, prints, [], { ...guest, hidden: [first.id] })
    assert.ok(!profile.includes(path(first)))
    const empty = render(zh, prints, [first], { ...guest, hidden: all.map((a) => a.id) })
    assert.ok(!empty.includes('<img') && !empty.includes('NaN'))
  }
})
