import test from 'node:test'
import assert from 'node:assert/strict'
import type { Art, Cat } from '../lib/engine'
import { all, categories } from '../lib/gallery'
import { horizon, type HorizonInput } from '../lib/horizon'
import { rankV3 } from '../lib/rankV3'
import { learnFeed } from '../lib/feedbackRank'

const work = (id: string, cat: Cat, value = 0.5): Art => ({
  id,
  cat,
  v: Array(8).fill(value),
  w: 1,
  h: 1,
  url: '',
  credit: '',
  palette: [],
})
const likes = ['a', 'b', 'c'].map((id) => work(id, 'photo'))
const first = (n: number) =>
  Array.from({ length: 10 }, (_, i) => work(String(i), categories[i % n]))
const candidates = categories.map((cat) => work(cat, cat, 0.58))
const run = (items: Art[], patch: Partial<HorizonInput> = {}) =>
  horizon({ items, positive: likes, viewed: [], ratio: 'auto', suppress: false, ...patch })

test('the auto cap responds to distinct likes and original coverage; manual zero is an exact bypass', () => {
  for (const [n, reason, quota] of [
    [4, 'narrow', 3],
    [5, 'balanced', 2],
    [6, 'balanced', 2],
    [7, 'broad', 1],
  ] as const) {
    const items = first(n).concat(candidates)
    const result = run(items)
    assert.equal(result.reason, reason)
    assert.equal(result.quota, quota)
    assert.equal(result.inserted, quota)
    assert.equal(result.domainsAfter, n + quota)
    assert.deepEqual(result.items.slice(0, 2), items.slice(0, 2))
  }
  const items = first(3).concat(candidates)
  const sparse = run(items, { positive: [likes[0], likes[0], likes[1]] })
  assert.equal(sparse.reason, 'sparse')
  assert.equal(sparse.quota, 2)
  const off = run(items, { ratio: 0, focus: 'life', viewed: ['0', '0', '1'] })
  assert.equal(off.reason, 'manual')
  assert.equal(off.items, items)
  assert.equal(off.baseline, items)
  assert.equal(off.inserted, 0)
  assert.equal(off.repeatsBefore, 2)
  assert.equal(off.repeatsAfter, 2)
  assert.deepEqual(off.evidence.get('0'), { before: 1, after: 1, repeat: true, explore: false })
})

test('a requested domain can add a new work without displacing its original singleton', () => {
  const items = first(2)
  items[9] = work('only-art', 'art')
  const result = run(items.concat(candidates), { ratio: 2, focus: 'art' })
  assert.equal(result.inserted, 2)
  assert.equal(result.domainsAfter, 4)
  assert.equal(result.evidence.get('art')?.explore, true)
  const page = result.items.slice(0, 10)
  assert.equal(page.filter((a) => a.cat === 'art').length, 2)
  assert.ok(page.includes(items[9]))
  assert.ok(page.indexOf(items[9]) - page.findIndex((a) => a.id === 'art') > 1)
  const missing = run(items.concat(candidates), { ratio: 1, focus: 'life' })
  assert.equal(missing.evidence.get('life')?.explore, true)
  assert.equal(missing.domainsAfter, 4)
})

test('rank and affinity matter; an unavailable, unrelated or previously opened focus cannot force a pick', () => {
  const head = first(1)
  const close = work('close', 'nature')
  const fitting = work('fitting', 'life')
  const unrelated = work('unrelated', 'art', 1)
  const viewed = work('viewed', 'architecture')
  const items = [...head, unrelated, viewed, work('weaker', 'nature', 0.76), close, fitting]
  const result = run(items, { ratio: 3, viewed: ['viewed'], focus: 'art' })
  assert.equal(result.inserted, 2)
  assert.ok(result.evidence.get('close')?.explore)
  assert.equal(result.evidence.get('viewed')?.repeat, true)
  assert.equal(result.evidence.get('viewed')?.explore, false)
  assert.equal(result.evidence.get('unrelated')?.explore, false)
  assert.equal(
    run(items, { ratio: 1, focus: 'design', viewed: ['viewed'] }).evidence.get('close')?.explore,
    true,
  )
  assert.equal(
    run(items, {
      ratio: 1,
      focus: 'nature',
      positive: [work('other', 'nature', 0.76)],
    }).evidence.get('weaker')?.explore,
    true,
  )
})

test('suppression works with zero exploration and preserves the unseen/seen boundary in short pools', () => {
  const a = work('a', 'art')
  const copy = work('copy', 'art', 0.501)
  const b = work('b', 'design')
  const c = work('c', 'nature')
  const opened = work('last', 'life')
  const older = work('older', 'photo')
  const result = run([opened, a, copy, b, c, older], {
    ratio: 0,
    suppress: true,
    viewed: ['last', 'older', 'last'],
  })
  assert.deepEqual(result.items, [a, b, c, copy, older, opened])
  assert.equal(result.repeatsAfter, 2)
  assert.equal(result.inserted, 0)
  assert.deepEqual(run([b, c, a, copy], { ratio: 0, suppress: true }).items, [b, copy, c, a])
  const enough = run([a, copy, opened, ...candidates, older, b], {
    ratio: 0,
    suppress: true,
    viewed: ['last', 'older'],
  })
  assert.equal(enough.repeatsBefore, 1)
  assert.equal(enough.repeatsAfter, 0)
  assert.equal(enough.inserted, 0)
  assert.ok(enough.evidence.get('copy')!.after > 10)
  assert.equal(enough.evidence.get('life')?.explore, false)
})

test('empty, tiny, single-domain and exhausted pools never invent exploration', () => {
  for (const items of [[], first(1).slice(0, 1), first(2), [...first(1), work('extra', 'photo')]]) {
    for (const suppress of [false, true]) {
      const result = run(items, { suppress })
      assert.equal(result.inserted, 0)
      assert.deepEqual(new Set(result.items), new Set(items))
    }
  }
  const items = first(2).concat(candidates)
  const viewed = items.map((a) => a.id).reverse()
  const exhausted = run(items, { suppress: true, viewed })
  assert.equal(exhausted.inserted, 0)
  assert.equal(exhausted.repeatsAfter, 10)
  assert.deepEqual(exhausted.items, items.slice().reverse())
})

test('real filtered v3.1 feeds stay immutable, deterministic permutations with auditable first-page changes', () => {
  const now = Date.UTC(2026, 11, 23)
  const positive = all.slice(8, 13)
  const original = rankV3({
    pool: all.slice(0, 150),
    positive,
    target: positive[0].v,
    exclude: [all[0].id],
    diversity: 0.35,
  })
  const items = learnFeed(
    original.items,
    [{ id: all[1].id, marks: { mood: 1 }, at: now }],
    now,
  ).items
  const viewed = [items[0].id, items[3].id, items[6].id, items[3].id]
  const input: HorizonInput = { items, positive, viewed, suppress: true, ratio: 'auto' }
  const before = structuredClone(input)
  const out = horizon(input)
  assert.deepEqual(input, before)
  assert.deepEqual(out, horizon(input))
  assert.equal(out.baseline, items)
  assert.equal(out.items.length, items.length)
  assert.deepEqual(new Set(out.items), new Set(items))
  assert.equal(out.evidence.size, items.length)
  assert.equal(out.repeatsBefore, 3)
  assert.equal(out.repeatsAfter, 0)
  assert.equal(out.domainsAfter, new Set(out.items.slice(0, 10).map((a) => a.cat)).size)
  let count = 0
  for (const [i, a] of out.items.entries()) {
    const e = out.evidence.get(a.id)!
    assert.equal(e.after, i + 1)
    assert.equal(items[e.before - 1], a)
    assert.equal(e.repeat, viewed.includes(a.id))
    if (e.explore) {
      count++
      assert.ok(e.before > 10 && e.after <= 10 && !e.repeat)
    }
  }
  assert.equal(count, out.inserted)
  assert.ok(count <= out.quota)
})

test('no focus or manual cap can take away an existing domain or either protected rank', () => {
  for (let n = 1; n <= categories.length; n++) {
    const originals = first(n)
    const items = originals.concat(candidates)
    for (const focus of categories) {
      const result = run(items, { ratio: 3, focus })
      const page = result.items.slice(0, 10)
      assert.deepEqual(page.slice(0, 2), originals.slice(0, 2))
      for (const a of originals) assert.ok(page.some((b) => a.cat === b.cat))
      assert.ok(result.inserted <= 3)
      const added = page.filter((a) => result.evidence.get(a.id)?.explore)
      assert.equal(new Set(added.map((a) => a.cat)).size, result.inserted)
      assert.ok(added.some((a) => a.cat === focus))
    }
  }
})
