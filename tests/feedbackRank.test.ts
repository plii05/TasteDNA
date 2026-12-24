import test from 'node:test'
import assert from 'node:assert/strict'
import type { Art } from '../lib/engine'
import { all, byId } from '../lib/gallery'
import { rankV3 } from '../lib/rankV3'
import { reasons, type FeedbackEntry } from '../lib/feedbackMemory'
import { learnFeed, timeWeight } from '../lib/feedbackRank'

const now = Date.UTC(2026, 11, 23, 5)
const day = 86_400_000
const src = byId.l11986
const mark = (marks: FeedbackEntry['marks'], art = src, at = now): FeedbackEntry => ({
  id: art.id,
  marks,
  at,
})
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-11, a + ' vs ' + b)
const base = rankV3({
  pool: all,
  target: all[0].v,
  positive: [all[0]],
  exclude: [],
  diversity: 0.35,
}).items
const candidates = base.filter((a) => a.id !== src.id)

test('a missing or expired signal restores the exact ranking, including the old source', () => {
  assert.equal(timeWeight(now, now), 1)
  assert.equal(timeWeight(now - 30 * day, now), 0.5)
  assert.equal(timeWeight(now - 180 * day, now), 1 / 64)
  assert.equal(timeWeight(now - 180 * day - 1, now), 0)
  assert.equal(timeWeight(now + 1, now), 0)
  assert.equal(timeWeight(now, NaN), 0)
  assert.equal(timeWeight(NaN, now), 0)
  const ignored = [
    mark({ light: 1 }, src, now - 180 * day - 1),
    mark({ subject: -1 }, src, now + 1),
    { ...mark({ mood: 1 }), id: 'constructor' },
    mark({}),
  ]
  for (const entries of [[], ignored]) {
    const { items, evidence, active } = learnFeed(base, entries, now)
    assert.equal(items, base)
    assert.equal(evidence.size, 0)
    assert.deepEqual(active, [])
  }
  assert.ok(!learnFeed(base, [mark({ light: 1 }, src, now - 180 * day)], now).items.includes(src))
})

test('every reason independently moves real gallery picks, reversing its sign reverses the contribution', () => {
  for (const reason of reasons) {
    const yes = learnFeed(base, [mark({ [reason]: 1 })], now)
    const no = learnFeed(base, [mark({ [reason]: -1 })], now)
    assert.deepEqual(new Set(yes.items), new Set(candidates))
    assert.deepEqual(new Set(no.items), new Set(candidates))
    assert.equal(yes.evidence.size, candidates.length)
    assert.ok(yes.items.slice(0, 10).some((a) => !candidates.slice(0, 10).includes(a)))
    assert.ok(yes.items.some((a) => !yes.evidence.get(a.id)!.driverCount))
    const high = yes.items.slice(0, 10).reduce((s, a) => s + yes.evidence.get(a.id)!.score, 0)
    const low = no.items.slice(0, 10).reduce((s, a) => s + yes.evidence.get(a.id)!.score, 0)
    assert.ok(high > low, reason)
    for (const [i, art] of yes.items.entries()) {
      const e = yes.evidence.get(art.id)!
      assert.equal(e.after, i + 1)
      assert.equal(art, candidates[e.before - 1])
      assert.ok(e.score >= 0 && e.score <= 0.5)
      near(e.score, -no.evidence.get(art.id)!.score)
      if (e.score) assert.deepEqual(e.drivers, [{ id: src.id, reason, value: e.score }])
    }
  }
})

test('learning works with a restricted candidate list and never restores filtered items', () => {
  const pool = candidates.filter((a) => a.cat === 'art').slice(0, 35)
  const signals = [
    mark({ color: 1, light: -1 }),
    mark({ subject: 1 }, pool[1]),
    mark({ overall: -1 }, pool[5]),
  ]
  const input = structuredClone({ pool, signals })
  const first = learnFeed(pool, signals, now)
  assert.deepEqual(new Set(first.items), new Set(pool.filter((_, i) => i !== 1 && i !== 5)))
  assert.deepEqual(first, learnFeed(pool, [...signals].reverse(), now))
  assert.deepEqual({ pool, signals }, input)
  assert.deepEqual(learnFeed([src], signals, now).items, [])
  assert.equal(learnFeed([], signals, now).evidence.size, 0)
})

test('editing replaces all previous reasons and repeated feedback on one work has a single vote', () => {
  const prev = mark({ light: -1, subject: 1 }, src, now - 1)
  const next = mark({ layout: 1 })
  const result = learnFeed(candidates, [next], now)
  assert.deepEqual(learnFeed(candidates, [prev, next, next], now), result)
  assert.deepEqual(learnFeed(candidates, [next, prev], now), result)
  assert.equal(learnFeed(candidates, [], now).items, candidates)
  const first = result.items.find((a) => result.evidence.get(a.id)!.score > 0)!
  const fresh = result.evidence.get(first.id)!.score
  const old = learnFeed([first], [next], now + 30 * day).evidence.get(first.id)!.score
  // Undo the neutral prior to check that the underlying evidence lost half its weight.
  near(old / (1 - old), (0.5 * fresh) / (1 - fresh))
})

// Keep a distinct gallery ID while controlling the visible traits independently.
const twin: Art = { ...all[0], palette: src.palette, v: src.v, w: src.w, h: src.h }
function score(a: Art, marks: FeedbackEntry['marks']) {
  return learnFeed([a], [mark(marks)], now).evidence.get(a.id)!
}
test('mixed feedback has one budget and compares only the marked features', () => {
  const like = score(twin, { color: 1, light: 1, layout: 1, mood: 1 })
  near(like.score, 0.5)
  for (const driver of like.drivers) near(driver.value, 0.125)
  const both = score(twin, { color: 1, light: -1 })
  near(both.score, 0)
  assert.equal(both.drivers.length, 2)
  const darker = { ...twin, v: twin.v.map((x, i) => (i === 2 ? (x < 0.5 ? 1 : 0) : x)) }
  near(score(darker, { light: -1 }).score, 0)
  near(score(darker, { color: 1 }).score, 0.5)
  assert.ok(score(darker, { color: 1, light: -1 }).score > 0)
  assert.ok(score({ ...twin, palette: ['#00ff00'] }, { color: 1 }).score < 0.5)
  assert.ok(score({ ...twin, w: 1, h: 500 }, { layout: 1 }).score < 0.5)
})

test('opposing memories offset each other and age at different rates', () => {
  const other = all.find(
    (a) => a !== src && Math.abs(a.v[2] - src.v[2]) < 0.2 && a !== twin && a !== all[0],
  )!
  const mid = { ...twin, v: twin.v.map((x, i) => (i === 2 ? (x + other.v[2]) / 2 : x)) }
  const evidence = (then: number) =>
    learnFeed([mid], [mark({ light: 1 }), mark({ light: -1 }, other, then)], now).evidence.get(
      mid.id,
    )!
  near(evidence(now).score, 0)
  const decayed = evidence(now - 30 * day)
  assert.ok(decayed.score > 0)
  near(decayed.drivers[0].value, -2 * decayed.drivers[1].value)
})

test('high-volume explanations reconcile the four strongest signed effects and residual', () => {
  const active = all
    .slice(0, 160)
    .map((a, i) =>
      mark(
        { color: 1, light: i % 2 === 0 ? 1 : -1, layout: -1, mood: 1, subject: 1, overall: -1 },
        a,
        now - i,
      ),
    )
  const { evidence } = learnFeed(all.slice(160, 190), active, now)
  assert.equal(evidence.size, 30)
  for (const row of evidence.values()) {
    assert.equal(row.drivers.length, 4)
    assert.ok(row.driverCount > 4)
    assert.ok(Math.abs(row.score) < 1)
    assert.ok(row.drivers.every((d, i, dv) => !i || Math.abs(d.value) <= Math.abs(dv[i - 1].value)))
    near(
      row.score,
      row.drivers.reduce((s, d) => s + d.value, row.other),
    )
  }
})

test('a promoted run leaves space for a nearby different category while ties retain original order', () => {
  const alternate = {
    ...all[1],
    cat: 'space' as const,
    v: src.v.map((x, i) => (i === 2 ? (x > 0.5 ? 0 : 1) : x)),
  }
  const same = [all[2], all[3], all[4], all[5]].map((a) => ({
    ...a,
    cat: 'photo' as const,
    v: src.v,
  }))
  const input = [alternate, ...same]
  const learned = learnFeed(input, [mark({ light: 1 })], now)
  assert.deepEqual(learned.items, [same[0], same[1], alternate, same[2], same[3]])
  assert.equal(learned.evidence.get(alternate.id)?.after, 3)
  assert.deepEqual(learnFeed(same, [mark({ light: 1 })], now).items, same)
})
