import test from 'node:test'
import assert from 'node:assert/strict'
import { interests } from '../lib/interests'
import { all, byId, tags, terms } from '../lib/gallery'

// Actual catalog works, chosen by their image content rather than map coordinates.
const coast = ['p1029', 'p4309', 'p4287', 'p6061', 'p19970', 'p15484', 'p4310'].map((id) => byId[id])
const geometry = ['a7345', 'a4573', 'a4319', 'a23378', 'a4108', 'a8639'].map((id) => byId[id])
const neon = ['f3992', 'f4419', 'f3999', 'f2161', 'f4080', 'f4401', 'f4383'].map((id) => byId[id])

test('sparse, duplicate, homogeneous and diffuse feedback never force multiple interests', () => {
  assert.deepEqual(interests([]), [])
  const sparse = [...coast.slice(0, 3), ...neon.slice(0, 2)]
  assert.deepEqual(interests([...sparse, ...sparse, { ...geometry[0], id: 'unknown' }]), [])
  for (const picks of [coast, geometry, neon, all]) assert.deepEqual(interests(picks), [])
})

test('two genuine interests are stable after reordering and repeated saves', () => {
  const picks = [...coast, ...geometry]
  const snapshot = structuredClone(picks)
  const result = interests(picks)
  assert.deepEqual(picks, snapshot)
  assert.deepEqual(interests([...picks].reverse().concat(coast)), result)
  assert.deepEqual(
    result.map((r) => r.ids),
    [coast, geometry].map((group) => group.map((p) => p.id).sort()),
  )
  assert.deepEqual(
    result.map((r) => r.keywords),
    [
      ['coastal', 'serene'],
      ['geometric', 'industrial'],
    ],
  )
  assert.equal(interests([...coast.slice(0, 3), ...geometry.slice(0, 3)]).length, 2)
})

test('a third distinct interest requires its own evidence and yields eight actual axis means', () => {
  const picks = [...coast, ...geometry, ...neon]
  const result = interests(picks)
  assert.equal(result.length, 3)
  assert.deepEqual(interests([...picks.slice(5), ...picks.slice(0, 5)]), result)
  assert.deepEqual(result.flatMap((r) => r.ids).sort(), picks.map((p) => p.id).sort())
  const words = result.flatMap((r) => r.keywords)
  assert.equal(new Set(words).size, words.length)
  for (const group of [coast, geometry, neon]) {
    const ids = group.map((p) => p.id).sort()
    const part = result.find((r) => r.ids.includes(ids[0]))!
    assert.deepEqual(part.ids, ids)
    assert.ok(ids.length >= 3 && part.keywords.length > 0 && part.keywords.length <= 2)
    for (const word of part.keywords) {
      assert.ok(terms[word])
      assert.ok(group.filter((p) => tags(p).includes(word)).length >= 2)
    }
    assert.equal(part.target.length, 8)
    part.target.forEach((value, i) => {
      const expected = group.reduce((sum, p) => sum + p.v[i], 0) / group.length
      assert.ok(Math.abs(value - expected) < 1e-12)
    })
  }
})

test('no groups are shown if their eight-axis centers are indistinguishable', () => {
  const picks = [...coast, ...geometry].map((a) => ({ ...a, v: Array(8).fill(0.5) }))
  assert.deepEqual(interests(picks), [])
})
