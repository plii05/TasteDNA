import assert from 'node:assert/strict'
import test from 'node:test'
import { byId } from '../lib/gallery'
import { examplesFor, measurePair, pickPair, samplePair } from '../lib/practicePair'
import { grade } from '../lib/practice'

const ids = Object.keys(byId)
test('each assignment has a distinct study that meets its first goal and respects exclusions', () => {
  const picks = new Set()
  for (let i = 0; i < 7; i++) {
    const example = examplesFor(i, ids)
    const { a, b } = example
    assert.ok(a && b && samplePair(example))
    picks.add(a.id)
    picks.add(b.id)
    assert.equal(grade(measurePair(i, 1, a, b, 1), true).pass, true)
    for (const p of [a, b])
      assert.deepEqual(
        examplesFor(
          i,
          ids.filter((id) => id !== p.id.slice(13)),
        ),
        {},
      )
  }
  assert.equal(picks.size, 14)
})
test('no public photo leaks into personal shots, order is explicit and duplicates are rejected', () => {
  const pair = examplesFor(0, ids)
  const one = { ...pair.a!, id: 'one' }
  const two = { ...pair.b!, id: 'two' }
  const next = pickPair(pair, 'b', [one])
  assert.deepEqual(next, { b: one })
  assert.deepEqual(pickPair(next, 'a', [two]), { a: two, b: one })
  assert.deepEqual(pickPair(pair, 'b', [one, two]), { a: one, b: two })
  assert.throws(() => pickPair(next, 'a', [{ ...one, id: 'different' }]), /same/)
  assert.throws(() => pickPair(next, 'a', [pair.a!]), /invalid/)
  assert.throws(() => pickPair(next, 'b', [two, one, two]), /invalid/)
})
