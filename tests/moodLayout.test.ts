import test from 'node:test'
import assert from 'node:assert/strict'
import { arrange } from '../lib/moodLayout'
import { size, type Layer, type Rect } from '../lib/moodTypes'

const papers = ['landscape', 'portrait', 'square'] as const
const layouts = ['grid', 'editorial', 'collage'] as const
function fixture(photos = 5, notes = 2, palette = true) {
  const base = { x: 20, y: 30, w: 80, h: 100, locked: false }
  const layers: Layer[] = []
  for (let i = 0; i < photos; i++)
    layers.push({
      ...base,
      kind: 'image',
      key: 'i' + i,
      id: 'photo' + i,
      zoom: 1.4,
      fx: 0.3,
      fy: 0.75,
    })
  if (palette) layers.push({ ...base, key: 'swatch', kind: 'palette' })
  for (let i = 0; i < notes; i++)
    layers.push({
      ...base,
      key: 't' + i,
      kind: 'text',
      locked: i === 0,
      align: 'left',
      text: i ? 'A study of morning light.' : 'Salt & Air',
      color: '#123456',
      font: i ? 22 : 56,
      serif: !i,
      bold: true,
    })
  return layers
}
function overlap(a: Rect, b: Rect) {
  const common = (start: number, end: number, other: number, right: number) =>
    Math.max(0, Math.min(end, right) - Math.max(start, other))
  return common(a.x, a.x + a.w, b.x, b.x + b.w) * common(a.y, a.y + a.h, b.y, b.y + b.h)
}

test('every combination stays on the page, with legible text and palettes separate from photos', () => {
  for (const paper of papers)
    for (const layout of layouts) {
      const { w, h } = size(paper)
      for (let n = 0; n <= 12; n++)
        for (let t = 0; t <= 12; t++)
          for (const palette of [true, false]) {
            const input = fixture(n, t, palette)
            const result = arrange(input, paper, layout)
            assert.equal(result.length, input.length)
            for (const [i, r] of result.entries()) {
              assert.equal(r.key, input[i].key)
              assert.ok([r.x, r.y, r.w, r.h].every(Number.isInteger))
              assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h)
              if (r.kind === 'image') assert.ok(r.w >= 110 && r.h >= 100)
              else if (r.kind === 'palette') assert.ok(r.w >= 300 && r.h >= 36 && r.h * 4 <= r.w)
              else if (r.font === 56) assert.ok(r.w >= 350 && r.h >= 80)
              else assert.ok(r.w >= 240 && r.h >= 54)
              for (let j = 0; j < i; j++) {
                const prev = result[j]
                const area = overlap(r, prev)
                if (layout === 'collage' && r.kind === 'image' && prev.kind === 'image')
                  assert.ok(area <= 0.25 * Math.min(r.w * r.h, prev.w * prev.h))
                else assert.equal(area, 0)
              }
            }
          }
    }
})

test('editorial lead and two-column sheet reserve a separate masthead and palette', () => {
  for (const paper of papers) {
    const [hero, a, b, c, d, swatch, title, copy] = arrange(fixture(), paper, 'editorial')
    assert.ok([a, b, c, d].every((p) => p.w * p.h < (hero.w * hero.h) / 2))
    assert.ok(title.w >= 420 && copy.w >= 420 && copy.h >= 74)
    if (paper === 'portrait') {
      assert.ok(hero.y >= copy.y + copy.h && hero.y >= swatch.y + swatch.h)
      assert.equal(a.x, b.x)
      assert.equal(c.y, d.y)
    } else {
      assert.equal(hero.y + hero.h, d.y + d.h)
      assert.equal(title.x, a.x)
      assert.ok(swatch.y + swatch.h < a.y)
      assert.equal(a.x, c.x)
      assert.equal(a.y, b.y)
      assert.equal(d.x, b.x)
      assert.equal(d.y, c.y)
    }
  }
})

test('reflow is stable across repeated template switches and preserves crop, locks and type styles', () => {
  const source = fixture()
  source.unshift(source.splice(2, 1)[0])
  const initial = structuredClone(source)
  const arranged = layouts.map((layout) => arrange(source, 'landscape', layout))
  assert.deepEqual(source, initial)
  for (const [i, plan] of arranged.entries()) {
    assert.deepEqual(arrange(plan, 'landscape', layouts[i]), plan)
    const roundTrip = arrange(arrange(plan, 'portrait', 'grid'), 'landscape', layouts[i])
    assert.deepEqual(roundTrip, plan)
    for (const [j, { x, y, w, h }] of plan.entries())
      assert.deepEqual(plan[j], { ...source[j], x, y, w, h })
  }
  const [grid, editorial, collage] = arranged
  assert.notDeepEqual(grid, editorial)
  assert.ok(collage.some((a, i) => collage.slice(i + 1).some((b) => overlap(a, b) > 0)))
})
