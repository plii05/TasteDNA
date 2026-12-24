import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import {
  all,
  byId,
  path,
  proto,
  searchTokens,
  tags,
  vectors,
  byVector,
  blend,
  personalized,
  chosen,
  categories,
  style,
  terms,
} from '../lib/gallery'
import { nextPair, profile, type Vote } from '../lib/engine'
import { boardColors } from '../lib/poster'
test('gallery integrity, credits, feature ranges and embedding space', () => {
  assert.equal(all.length, 608)
  assert.equal(Object.keys(byId).length, all.length)
  assert.equal(new Set(all.map((a) => a.url)).size, all.length)
  assert.equal(categories.length, 8)
  for (const c of categories)
    assert.equal(
      all.filter((a) => a.cat === c).length,
      ['art', 'design', 'nature', 'life'].includes(c) ? 88 : 64,
      c,
    )
  for (const x of all) {
    assert.ok(existsSync('public/' + path(x)))
    assert.ok(x.credit && x.url.startsWith('https://'))
    assert.ok(x.v.length === 8 && x.v.every((n) => Number.isFinite(n) && n >= 0 && n <= 1))
    assert.equal(vectors[x.id].length, 512)
    assert.ok(Math.abs(Math.hypot(...vectors[x.id]) - 1) < 1e-5)
    assert.ok(tags(x).every((k) => terms[k]))
    assert.equal(new Set(boardColors([x])).size, 5)
  }
})
test('bilingual retrieval, unknown terms and mixture endpoints', () => {
  assert.deepEqual(searchTokens('海边 日落'), searchTokens('beach sunset'))
  assert.deepEqual(searchTokens('无此标签'), [])
  assert.equal(Object.keys(proto).length, 57)
  const pick = (v: number[]) => byVector(all, v)[0]
  assert.equal(pick(proto.neon), pick(blend(proto.vintage, proto.neon, 1)))
  assert.equal(pick(proto.vintage), pick(blend(proto.vintage, proto.neon, 0)))
  assert.notEqual(pick(proto.neon), pick(proto.vintage))
  for (const a of all) assert.equal(pick(vectors[a.id]), a)
})
test('complete session, no duplicate images across all categories, positive & dismissal handling', () => {
  const votes: Vote[] = []
  for (let i = 0; i < 20; i++) {
    const [a, b] = nextPair(all, votes, [], 72)
    votes.push({ a: a.id, b: b.id, choice: i === 0 ? 'skip' : i === 1 ? 'both' : 'a' })
  }
  const ids = votes.flatMap(({ a, b }) => [a, b])
  assert.equal(new Set(ids).size, 40)
  assert.equal(chosen(votes).length, 20)
  const unseen = all.filter((a) => !ids.includes(a.id))
  const target = profile(all, votes, [], [unseen[0].id])
  assert.ok(style(target)[0])
  const output = personalized(
    all,
    target,
    chosen(votes).map((id) => byId[id]),
    [...ids, unseen[0].id],
    0.35,
  )
  assert.equal(output.length, all.length - 41)
  assert.ok(output.every((a) => !ids.includes(a.id) && a !== unseen[0]))
})
