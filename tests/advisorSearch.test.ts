import test from 'node:test'
import assert from 'node:assert/strict'
import {
  advise,
  searchFrame,
  startFrame,
  startTrail,
  jump,
  appendTurn,
  galleryReference,
  type Frame,
} from '../lib/advisorSearch'
import { byId, tags } from '../lib/gallery'
import replay from '../docs/advisor-replay.json'
import { advisorReplay } from '../scripts/evaluate-advisor'
const ctx = { zh: true, hidden: [] as string[], muted: [] as string[], positive: [], target: [] }
const rain = '低饱和、清冷、有电影感的城市雨夜'
const run = (f: Frame) => searchFrame(f, ctx)
const apply = (f: Frame, m: string) => advise(f, m, run(f), true)

test('the public conversation report is built from the same 24 requests and scores as the offline replay', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(advisorReplay())), replay)
})
test('consecutive cool turns cap at three, changing direction replaces the old request, and exclusions survive', () => {
  const first = startFrame(rain + '，不要人物')
  const pool = run(first)
  let active = first
  for (let i = 1; i <= 3; i++) {
    active = apply(active, '再冷一点').frame
    assert.equal(active.axes[1], -i)
    const result = run(active)
    assert.deepEqual(new Set(result.evidence.keys()), new Set(pool.evidence.keys()))
    assert.ok(Math.abs(result.weights.adjustment! - (0.52 + (i - 1) * 0.15)) < 1e-9)
  }
  assert.equal(apply(active, '再冷一点').issue, 'limit')
  const warmer = apply(active, '保留构图，换成暖色').frame
  assert.equal(warmer.axes[1], 1)
  assert.equal(warmer.source?.example?.id, run(active).works[0].id)
  assert.equal(warmer.mode, 'layout')
  assert.ok(run(warmer).chips.some((c) => c.id === 'people' && c.negative))
  assert.equal(apply(warmer, '不要暖色').frame.axes[1], 0)
  assert.deepEqual(first.axes, Array(8).fill(0))
})
test('the suggested follow-up resolves the current second result, and all four signals reconcile to the visible order', () => {
  const start = startFrame(rain)
  const second = run(start).works[1]
  for (const m of ['保留第 2 张的构图，再亮一点', 'Keep the layout of #2, but brighter']) {
    const r = apply(start, m)
    assert.equal(r.frame.source?.example?.id, second.id)
    assert.equal(r.frame.mode, 'layout')
    assert.equal(r.frame.axes[2], 1)
    const after = searchFrame(r.frame, { ...ctx, positive: [byId.a14802], target: byId.a14802.v })
    const w = after.weights
    assert.ok(!after.evidence.has(second.id))
    assert.equal(w.taste, 0.18)
    assert.ok(Math.abs(Object.values(w).reduce((s, n) => s + n, 0) - 1) < 1e-10)
    const k = Math.min(16, Math.max(4, after.candidates / 4))
    const scores = after.works.map((a) => {
      const e = after.evidence.get(a.id)!
      return (
        w.text / (k + e.text!) +
        w.adjustment! / (k + e.adjustment!) +
        w.taste / (k + e.taste!) +
        w.image / (k + e.image!)
      )
    })
    for (let i = 1; i < scores.length; i++) assert.ok(scores[i - 1] >= scores[i] - 1e-12)
    for (const rule of [{ hidden: [second.id] }, { muted: tags(second) }]) {
      const filtered = searchFrame(r.frame, { ...ctx, ...rule })
      assert.equal(filtered.source, undefined)
      assert.ok(!filtered.evidence.has(second.id))
    }
  }
})
test('device images and text-free adjustments work locally and do not leak into rank evidence', () => {
  const { data } = galleryReference(byId.a14802)
  const first = { ...startFrame(''), source: { preview: 'device-preview', data } }
  const turn = apply(first, '保留配色，亮一点')
  assert.equal(turn.issue, undefined)
  assert.equal(turn.frame.source, first.source)
  const after = run(turn.frame)
  assert.equal(after.candidates, 608)
  assert.ok(!JSON.stringify([...after.evidence]).includes('device-preview'))
  assert.equal(after.weights.image, 0.48)
  assert.equal(after.weights.text, 0)
  assert.equal(after.weights.adjustment, 0.52)
  const softOnly = apply(startFrame('冷色'), '更暖一点').frame
  assert.ok(!softOnly.query.trim())
  assert.equal(run(softOnly).weights.adjustment, 1)
  assert.equal(run(softOnly).works.length, 24)
})
test('undo, redo, branch, and rolling history preserve the original and never mutate old steps', () => {
  const first = startFrame(rain)
  const a = startTrail(first)
  const add = (from: typeof a, message: string) =>
    appendTurn(from, { message, ...apply(from.turns[from.cursor].frame, message) })
  const b = add(a, '再冷一点')
  const c = add(b, '保留构图，换成暖色')
  const d = jump(c, 1)
  assert.deepEqual(run(d.turns[d.cursor].frame).works, run(b.turns[1].frame).works)
  assert.equal(jump(d, 2).turns[2], c.turns[2])
  const branch = add(d, '亮一点')
  assert.equal(branch.turns[2].frame.source, undefined)
  assert.ok(c.turns[2].frame.source)
  assert.equal(jump(branch, -1), branch)
  let many = branch
  for (let n = 0; n < 14; n++) many = add(many, n % 2 ? '更暖一点' : '更冷一点')
  assert.equal(many.cursor, 12)
  assert.equal(many.turns.length, 13)
  assert.equal(many.turns[0].frame, first)
  assert.equal(a.turns.length, 1)
})
