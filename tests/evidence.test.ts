import assert from 'node:assert/strict'
import test from 'node:test'
import { auditSession, axisEvidence, points } from '../lib/evidence'
import { type Art, type Vote, profile, nextPair } from '../lib/engine'
import { all } from '../lib/gallery'

function art(id: string, x: number): Art {
  return {
    id,
    cat: 'photo',
    credit: '',
    url: '',
    w: 1,
    h: 1,
    palette: [],
    v: [x, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
  }
}
const images = Array.from({ length: 11 }, (_, i) => art(String(i), i / 10))
const sample: Vote[] = Array.from({ length: 8 }, (_, i) => ({
  a: String(i),
  b: '10',
  choice: i % 2 ? 'b' : 'a',
}))

test('leave-pair-out ranges reproduce exact test-only refits and omit uninformative axes', () => {
  const audit = auditSession(sample, images)
  assert.deepEqual(audit.test, profile(images, sample, [], []))
  const values = sample.map((_, i) =>
    profile(
      images,
      sample.filter((_, j) => j !== i),
      [],
      [],
    ),
  )
  assert.deepEqual(audit.estimates, values)
  const scores = values.map((v) => points(v[0]))
  const x = axisEvidence(audit, 0)
  assert.deepEqual(x.range, { min: Math.min(...scores), max: Math.max(...scores) })
  assert.deepEqual(x.counts, [4, 4])
  assert.deepEqual(
    x.examples.map((r) => r?.round),
    [1, 2],
  )
  assert.equal(axisEvidence(audit, 1).range, null)
  assert.deepEqual(axisEvidence(audit, 1).examples, [null, null])
})

test('repeated comparisons cannot inflate distinct evidence and reversed pairs are held out together', () => {
  const repeated: Vote = { a: '10', b: '0', choice: 'b' }
  const short = auditSession([...sample.slice(0, 7), repeated], images)
  assert.equal(short.pairs, 7)
  assert.equal(axisEvidence(short, 0).range, null)
  const enough = auditSession([...sample, repeated], images)
  assert.equal(enough.estimates.length, 8)
  assert.deepEqual(enough.estimates[0], profile(images, sample.slice(1), [], []))
  const result = axisEvidence(enough, 0)
  assert.equal(result.contrasts, 8)
  assert.deepEqual(result.counts, [5, 4])
})

test('neither and both affect the test, but neither supplies a direction. Skips stay visible only', () => {
  const mixed: Vote[] = sample.map((v, i) => ({ ...v, choice: i % 2 ? 'none' : 'both' }))
  mixed.push({ a: '8', b: '0', choice: 'skip' })
  const audit = auditSession(mixed, images)
  assert.deepEqual(audit.test, profile(images, mixed.slice(0, -1), [], []))
  assert.notEqual(audit.test?.[0], 0.5)
  assert.equal(audit.rows.length, 9)
  assert.equal(audit.pairs, 8)
  assert.deepEqual(axisEvidence(audit, 0).counts, [0, 0])
  assert.equal(axisEvidence(audit, 0).range, null)
  const blank = auditSession(mixed.slice(-1), images)
  assert.equal(blank.test, null)
  assert.deepEqual(blank.estimates, [])
  assert.equal(auditSession([], images).test, null)
})

test('contrast threshold uses the displayed scale, and A/B swaps do not change counts', () => {
  const pool = [art('x', 0.2), art('y', 0.3), art('z', 0.29)]
  const choices: Vote[] = [
    { a: 'x', b: 'y', choice: 'b' },
    { a: 'z', b: 'x', choice: 'b' },
  ]
  const swapped: Vote[] = choices.map(({ a, b }) => ({ a: b, b: a, choice: 'a' }))
  for (const votes of [choices, swapped]) {
    const evidence = axisEvidence(auditSession(votes, pool), 0)
    assert.deepEqual(evidence.counts, [0, 1])
    assert.equal(evidence.examples[1]?.round, 1)
    assert.equal(evidence.examples[0], null)
  }
})

test('at least four contrasting single picks are required, regardless of repeat count', () => {
  const few: Vote[] = sample.map((v, i) => (i < 3 ? v : { ...v, choice: 'both' }))
  const audit = auditSession([...few, ...few], images)
  assert.equal(audit.pairs, 8)
  assert.equal(axisEvidence(audit, 0).range, null)
  few[3] = sample[3]
  assert.ok(axisEvidence(auditSession(few, images), 0).range)
})

test('full adaptive archive preserves order, original vote labels and every image across 20 rounds', () => {
  const votes: Vote[] = []
  const choices: Vote['choice'][] = ['a', 'b', 'both', 'none', 'skip']
  for (let i = 0; i < 20; i++) {
    const [a, b] = nextPair(all, votes, [], 4466)
    votes.push({ a: a.id, b: b.id, choice: choices[i % choices.length] })
  }
  const copy = structuredClone(votes)
  const audit = auditSession(votes)
  assert.deepEqual(
    audit.rows.map(({ a, b, choice }) => ({ a: a.id, b: b.id, choice })),
    copy,
  )
  assert.deepEqual(
    audit.rows.map((r) => r.round),
    Array.from({ length: 20 }, (_, i) => i + 1),
  )
  assert.equal(audit.estimates.length, 16)
  assert.deepEqual(audit.test, profile(all, votes, [], []))
  for (let i = 0; i < 8; i++) {
    const { range, counts } = axisEvidence(audit, i)
    assert.ok(counts[0] + counts[1] <= 8)
    if (range) assert.ok(0 <= range.min && range.min <= range.max && range.max <= 100)
  }
  assert.deepEqual(votes, copy)
})
