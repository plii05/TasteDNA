import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { all, byId, categories, tags } from '../lib/gallery'
import { nextPair, type Vote, type Cat } from '../lib/engine'
import { sampleList, newImages, series, toggleSample } from '../lib/samples'
import index from '../lib/reference-index.json'
import { rankReferences } from '../lib/visualSet'

test('all gallery images are selectable, have unique sources and include 88 works in each new category', () => {
  const pool = sampleList('all', '', '', [], [])
  assert.equal(pool.length, all.length)
  assert.deepEqual(new Set(pool), new Set(all))
  assert.equal(newImages.size, 352)
  const hashes = all.map((a) =>
    createHash('sha256')
      .update(readFileSync('public/art/' + a.id + '.webp'))
      .digest('hex'),
  )
  assert.equal(new Set(hashes).size, all.length)
  for (const cat of categories) {
    const section = sampleList('new', cat, '', [], [])
    assert.equal(section.length, ['art', 'design', 'nature', 'life'].includes(cat) ? 88 : 0)
    assert.ok(section.every((a) => a.cat === cat && newImages.has(a.id)))
  }
  const [x, y] = pool
  assert.deepEqual(sampleList('saved', '', '', [y.id, x.id, 'bogus', y.id], [x.id]), [y])
  const tag = tags(y)[0]
  assert.deepEqual(
    sampleList('all', y.cat, tag, [], [y.id]),
    pool.filter((a) => a !== y && a.cat === y.cat && tags(a).includes(tag)),
  )
})
test('a sample selection spans filters, respects existing uploads and can be undone at the limit', () => {
  const selected = all.slice(0, 4)
  assert.equal(toggleSample(selected, all[5], 2), selected)
  const dropped = toggleSample(selected, selected[1], 2)
  const fresh = toggleSample(dropped, all.at(-1)!, 2)
  assert.deepEqual(fresh, [all[0], all[2], all[3], all.at(-1)])
  assert.equal(selected.length, 4)
})
test('sixteen distinct four-photo sets use real indexed works and never suggest their own sources', () => {
  const photos = index as Record<string, (typeof index)[keyof typeof index]>
  assert.equal(series.length, 16)
  assert.equal(new Set(series.flatMap((s) => s.ids)).size, 64)
  for (const { ids, zh, en } of series) {
    assert.ok(zh && en && ids.length === 4 && ids.every((id) => byId[id] && photos[id]))
    const ranked = rankReferences(
      ids.map((id) => photos[id]),
      photos,
      'balanced',
      ids,
    )
    assert.equal(ranked.length, all.length - 4)
    assert.ok(ids.every((id) => !ranked.includes(id)))
  }
})
function session(cats: Cat[], previous: Vote[] = []) {
  const votes: Vote[] = []
  while (votes.length < 20) {
    const [a, b] = nextPair(all, votes, cats, 245, previous)
    votes.push({ a: a.id, b: b.id, choice: votes.length % 2 ? 'a' : 'b' })
  }
  return votes
}
test('a retake cycles unseen photos first and avoids same-test repeats, even in one category', () => {
  const ids = (votes: Vote[]) => votes.flatMap((v) => [v.a, v.b])
  for (const cat of [[], ...categories.map((c) => [c])]) {
    const first = session(cat)
    const second = session(cat, first)
    assert.equal(new Set(ids(first)).size, 40)
    assert.equal(new Set(ids(second)).size, 40)
    const sequence = [...ids(first), ...ids(second)]
    const count = cat.length ? Math.min(80, all.filter((a) => a.cat === cat[0]).length) : 80
    assert.equal(new Set(sequence.slice(0, count)).size, count)
    assert.deepEqual(
      nextPair(all, second.slice(0, 12), cat, 245, first).map((a) => a.id),
      ids(second.slice(12, 13)),
    )
  }
})
