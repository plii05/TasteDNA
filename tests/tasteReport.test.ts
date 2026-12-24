import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, path, profileWords, tags } from '../lib/gallery'
import { comparisonPairs, selectionReport, traitCopy, sceneForTrait } from '../lib/tasteReport'
import { scenes } from '../lib/scenes'
import { comparisonPage } from '../lib/profileExport'
import { points } from '../lib/evidence'
import type { Art } from '../lib/engine'

require.extensions['.css'] = () => {}
const { default: TasteReport } =
  require('../app/TasteReport') as typeof import('../app/TasteReport')
const neutral = Array(8).fill(0.5)
const avg = (art: Art[], i: number) => art.reduce((s, a) => s + a.v[i], 0) / art.length
const noop = () => {}
const mixed = [...all.filter((a) => a.cat === 'photo').slice(0, 9), byId.r136510, byId.g9367027]
test('selection report counts each distinct pick once and matches category proportions', () => {
  const report = selectionReport([...mixed, mixed[0], mixed[0]])!
  assert.deepEqual(report.works, mixed)
  assert.equal(report.domains[0].n, 9)
  assert.equal(report.rows.length, 8)
  assert.ok(report.rows.some((row) => row.reference !== points(avg(all, row.i))))
  for (const [j, row] of report.rows.entries()) {
    const { i, selected, reference, delta, side, aligned } = row
    const means = mixed.map((w) =>
      avg(
        all.filter((a) => a.cat === w.cat),
        i,
      ),
    )
    assert.equal(selected, points(avg(mixed, i)))
    assert.equal(reference, points(means.reduce((s, x) => s + x, 0) / mixed.length))
    assert.equal(delta, selected - reference)
    if (j) assert.ok(Math.abs(delta) <= Math.abs(report.rows[j - 1].delta))
    assert.equal(side, Math.abs(delta) < 3 ? null : Number(delta > 0))
    assert.deepEqual(
      aligned,
      mixed.filter(
        (a, k) =>
          side !== null && Math.sign(points(a.v[i]) - points(means[k])) === Math.sign(delta),
      ),
    )
  }
})
test('empty picks give no report, the full catalog has no directional difference', () => {
  assert.equal(selectionReport([]), null)
  const report = selectionReport(all)!
  for (const r of report.rows) {
    assert.equal(r.delta, 0)
    assert.equal(r.side, null)
    assert.equal(r.aligned.length, 0)
    assert.ok(scenes.some((s) => s.slug === sceneForTrait[r.i]))
    for (const zh of [true, false]) {
      const c = traitCopy(r, zh)
      for (const n of c.labels) assert.ok(c.tip.toLowerCase().includes(n.toLowerCase()))
    }
  }
  assert.deepEqual(profileWords(neutral, true), ['各项偏好较为均衡'])
  assert.equal(profileWords([0.68, ...neutral.slice(1)], false).length, 1)
})
test('each exercise compares new distinct works with at least a 30 point gap in one category', () => {
  for (let i = 0; i < 8; i++) {
    const initial = comparisonPairs(i, neutral, [], [])
    assert.ok(initial.length)
    const hidden = initial[0].left.id,
      muted = tags(initial[0].right)[0]
    const pairs = comparisonPairs(i, neutral, [hidden], [muted])
    assert.ok(pairs.length > 0 && pairs.length <= 6)
    assert.deepEqual(pairs, comparisonPairs(i, neutral, [hidden], [muted]))
    const used = new Set()
    for (const { left, right } of pairs) {
      assert.equal(left.cat, right.cat)
      assert.ok(points(right.v[i]) - points(left.v[i]) >= 30)
      for (const art of [left, right]) {
        assert.notEqual(art.id, hidden)
        assert.ok(!tags(art).includes(muted))
        assert.ok(!used.has(art.id))
        used.add(art.id)
      }
    }
    assert.deepEqual(comparisonPairs(i, neutral, [], [], [mixed[0]]), [])
  }
})
test('rendered report includes eight real values, limited evidence and no hidden pairs', () => {
  for (const zh of [true, false]) {
    const art = byId.r136510
    const props = {
      tools: { zh, open: noop, toggle: noop, saved: [] },
      target: art.v,
      votes: [],
      hidden: all.filter((a) => a !== art).map((a) => a.id),
      muted: [],
      history: [],
      back: noop,
      scene: noop,
      share: noop,
      timeline: noop,
    }
    const page = (positive: Art[]) =>
      renderToStaticMarkup(createElement(TasteReport, { ...props, positive }))
    const html = page([art])
    assert.equal(page([]), '')
    assert.ok(html.includes(zh ? '选图不足 5 张' : 'Fewer than five picks'))
    assert.ok(html.includes(path(art)))
    assert.ok(!html.includes('class="tr-pair"'))
    assert.equal((html.match(/aria-pressed="true"/g) || []).length, 1)
    for (const row of selectionReport([art])!.rows)
      assert.ok(
        html.includes(
          (zh ? '，选图 ' : ' · Picks ') +
            row.selected +
            (zh ? '，参照 ' : ' · Reference ') +
            row.reference,
        ),
      )
    const balanced = page(all)
    assert.ok(balanced.includes(zh ? '八项特征接近参照' : 'Near the reference on all eight traits'))
    assert.ok(!balanced.includes(zh ? '差异最大' : 'differs most'))
  }
})
test('the third PDF page uses the displayed rounded values, active exercise and timeline', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'document', original)
    else Reflect.deleteProperty(globalThis, 'document')
  })
  const drawn: { value: string; x: number; y: number }[] = []
  const ctx = {
    fillRect: noop,
    beginPath: noop,
    arc: noop,
    fill: noop,
    measureText: (s: string) => ({ width: s.length * 8 }),
    fillText: (value: string, x: number, y: number) => drawn.push({ value, x, y }),
  }
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({ getContext: () => ctx }) },
  })
  const report = selectionReport(mixed)!
  const focus = report.rows[3]
  for (const zh of [true, false]) {
    drawn.length = 0
    const sheet = comparisonPage({ report, focus: focus.i, recent: 'Testing date summary' }, zh)
    assert.deepEqual([sheet.width, sheet.height], [1440, 1920])
    for (const r of report.rows) {
      const copy = traitCopy(r, zh)
      const y = drawn.find((d) => d.value === copy.metric)!.y
      const values = drawn.filter((d) => d.y === y && d.x > 900).map((d) => d.value)
      assert.deepEqual(values, [
        String(r.selected),
        String(r.reference),
        (r.delta > 0 ? '+' : '') + r.delta,
      ])
    }
    assert.ok(drawn.some((d) => d.value === traitCopy(focus, zh).tip))
    assert.ok(drawn.some((d) => d.value === 'Testing date summary'))
  }
})
