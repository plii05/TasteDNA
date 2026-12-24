import assert from 'node:assert/strict'
import test from 'node:test'
import { byId } from '../lib/gallery'
import { advisorReplay } from '../scripts/evaluate-advisor'

const { cases, summary, design } = advisorReplay()
test('all ten fixed dialogue replays apply refinements or safely reject bad requests', () => {
  assert.equal(new Set(cases.map((c) => c.id)).size, 10)
  for (const lang of ['zh', 'en']) {
    const rows = cases.filter((c) => c.language === lang)
    assert.equal(rows.length, 5)
    assert.equal(rows.flatMap((c) => c.turns).length, 12)
  }
  const failures = cases.flatMap((c) =>
    c.turns.filter((t) => !t.passed).map((t) => [c.id, t.message, t.errors, t.query]),
  )
  assert.deepEqual(failures, [])
  assert.deepEqual(summary.turns, { total: 24, passed: 24, rate: 1 })
  assert.deepEqual(summary.refinements, { total: 22, passed: 22, rate: 1 })
  assert.deepEqual(summary.rejections, { total: 2, passed: 2, rate: 1 })
  for (const c of cases) {
    assert.ok(c.initial.candidates > 0)
    assert.ok(!c.turns.at(-1)?.expectedRejection)
    for (const turn of c.turns) {
      assert.equal(!!turn.issue, turn.expectedRejection)
      assert.equal(turn.top.length, Math.min(turn.candidates, design.depth))
      assert.equal(new Set(turn.top).size, turn.top.length)
    }
  }
})

test('direction counts and changes in the first five are reproducible from the actual works', () => {
  const mean = (ids: string[], axis: number) =>
    Number((ids.reduce((total, id) => total + byId[id].v[axis], 0) / ids.length).toFixed(6))
  const counts = { total: 0, requested: 0, unchanged: 0, opposite: 0, unavailable: 0 }
  for (const c of cases) {
    let prior = c.initial.top
    for (const turn of c.turns) {
      const next = turn.top
      assert.deepEqual(
        turn.entered,
        next.filter((k) => !prior.includes(k)),
      )
      assert.deepEqual(
        turn.left,
        prior.filter((k) => !next.includes(k)),
      )
      if (turn.expectedRejection) assert.deepEqual(next, prior)
      if (turn.movement) {
        const { axis, sign, from, to, direction } = turn.movement
        assert.equal(from, mean(prior, axis))
        assert.equal(to, mean(next, axis))
        assert.ok(from !== null && to !== null)
        const change = Math.sign(to - from)
        const measured = change === 0 ? 'unchanged' : change === sign ? 'requested' : 'opposite'
        assert.equal(direction, measured)
        counts.total++
        counts[measured]++
      }
      prior = next
    }
  }
  assert.equal(counts.total, 12)
  assert.deepEqual(summary.direction, counts)
})
