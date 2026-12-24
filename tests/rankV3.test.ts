import test from 'node:test'
import assert from 'node:assert/strict'
import type { Entry } from '../lib/archive'
import type { Art } from '../lib/engine'
import { all, tags } from '../lib/gallery'
import { clearSimilarityCache } from '../lib/clipScores'
import { historySignal, rankV3, routes, type RankInput } from '../lib/rankV3'

const DAY = 86400000
// Local noon keeps same-day samples on one calendar date in every test timezone.
const now = new Date(2026, 2, 18, 12).getTime()
const vector = (n: number): number[] => Array(8).fill(n)
const entry = (at: number | null, target = vector(0.5)): Entry => ({
  at,
  target,
  kind: 'test',
  ids: [],
  cats: [],
  effective: 1,
})
const ids = (items: Art[]) => items.map((a) => a.id)
const pool = all.filter((a) => tags(a).length > 0).slice(0, 100)
const request = (patch: Partial<RankInput> = {}): RankInput => ({
  now,
  pool,
  target: pool[0].v,
  positive: [],
  exclude: [],
  diversity: 0.35,
  ...patch,
})
const close = (a: number, b: number) =>
  assert.ok(Math.abs(a - b) < 1e-10, String(a) + ' ≠ ' + String(b))

test('ranking deduplicates candidates and references, removes muted tags, hidden IDs and unknown works before scoring', () => {
  const rejected = pool[0]
  const muted = tags(rejected)[0]
  const [liked, hidden, keep, other] = all.filter((a) => !tags(a).includes(muted))
  const fake = { ...keep, id: 'unknown-art' }
  const result = rankV3(
    request({
      pool: [keep, keep, fake, hidden, rejected, other, liked, hidden],
      muted: [muted],
      positive: [liked, liked, rejected, fake],
      exclude: [hidden.id],
      recentIds: ids([other, liked, hidden, rejected, fake]),
    }),
  )
  assert.deepEqual(result.liked, [liked])
  assert.deepEqual(result.recent, [other])
  assert.deepEqual(new Set(ids(result.items)), new Set([keep.id, other.id]))
  assert.equal(result.items.length, 2)
  assert.equal(result.evidence.size, 2)
  for (const work of [liked, hidden, rejected, fake]) assert.ok(!result.evidence.has(work.id))
})

test('the eight latest eligible distinct views win, with a three-position half-life and no repeated credit for duplicates', () => {
  const recentIds = [...ids(pool.slice(0, 12)), pool[5].id, pool[5].id, 'unknown', pool[12].id]
  const expected = [5, 11, 10, 9, 8, 7, 6, 4].map((i) => pool[i])
  const r = rankV3(request({ recentIds, exclude: [pool[12].id] }))
  assert.deepEqual(ids(r.recent), ids(expected))
  const mass = expected.reduce((s, _, i) => s + 2 ** (-i / 3), 0)
  for (let j = 0; j < 8; j++)
    close(r.trend![j], expected.reduce((s, a, i) => s + a.v[j] * 2 ** (-i / 3), 0) / mass)
  for (const a of r.items) assert.equal(r.evidence.get(a.id)?.repeated, expected.includes(a))
})

test('history uses the latest measurement per local day, a seven-day half-life and an inclusive 30-day boundary', () => {
  const today = entry(now, vector(1))
  const earlier = entry(now - 3600000, vector(0.9))
  const previous = entry(now - 7 * DAY, vector(0))
  const expired = entry(now - 30 * DAY - 1)
  const boundary = entry(now - 30 * DAY)
  const ignored = [
    entry(null),
    entry(NaN),
    entry(now + 1),
    expired,
    entry(now, [1]),
    entry(now, vector(NaN)),
    entry(now, vector(1.1)),
  ]
  assert.equal(historySignal(ignored, now), null)
  const h = historySignal([today, earlier, ...ignored, previous], now)!
  assert.equal(h.days, 2)
  close(h.mass, 1.5)
  h.target.forEach((x) => close(x, 2 / 3))
  assert.deepEqual(h, historySignal([previous, earlier, today], now))
  close(historySignal([boundary], now)!.mass, 2 ** (-30 / 7))
  assert.equal(historySignal([today], NaN), null)
})

test('steady, automatic and recent choices use the same underlying profile, with a safe fallback when all signals expire', () => {
  const context = {
    target: vector(0.2),
    history: [entry(now, vector(0.9))],
    recentIds: ids(pool.slice(0, 3)),
  }
  const steady = rankV3(request({ ...context, focus: 'steady' }))
  const auto = rankV3(request(context))
  const current = rankV3(request({ ...context, focus: 'now' }))
  assert.deepEqual(steady.items, rankV3(request({ target: context.target })).items)
  assert.equal(steady.weights.recent, 0)
  assert.equal(steady.recentShare, 0)
  assert.ok([...steady.evidence.values()].every((e) => !e.repeated))
  assert.ok(auto.recentShare > 0 && current.recentShare > auto.recentShare)
  for (const result of [steady, auto, current]) {
    assert.equal(result.historyDays, 1)
    assert.deepEqual(result.steady, context.target)
    for (let i = 0; i < 8; i++)
      close(
        result.blended[i],
        (1 - result.recentShare) * context.target[i] + result.recentShare * result.trend![i],
      )
  }
  const none = rankV3(request({ focus: 'now', history: [entry(now - 31 * DAY)] }))
  assert.equal(none.trend, null)
  assert.equal(none.recentShare, 0)
  assert.deepEqual(none.blended, none.steady)
  const sparse = rankV3(request({ positive: pool.slice(0, 3) }))
  const established = rankV3(request({ positive: pool.slice(0, 4) }))
  assert.ok(
    sparse.weights.examples > established.weights.examples && established.weights.examples > 0,
  )
})

test('replay is independent of candidate order and semantic cache state, without mutating request data', () => {
  const input = request({
    positive: pool.slice(0, 4),
    recentIds: ids(pool.slice(6, 16)),
    history: [entry(now - DAY)],
  })
  const copy = structuredClone(input)
  clearSimilarityCache()
  const cold = rankV3(input)
  assert.deepEqual(rankV3(input), cold)
  assert.deepEqual(rankV3({ ...input, pool: [...pool].reverse() }), cold)
  assert.deepEqual(input, copy)
})

test('the first 60 placements apply diversity costs, ties share ranks and zero variety preserves fused order', () => {
  // Tie all visual features to isolate the category and redundancy adjustments.
  const tied = [...pool]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((a, i): Art => ({
      ...a,
      cat: i < 65 ? 'photo' : 'nature',
      v: vector(0.5),
    }))
  const fixed = rankV3(request({ pool: tied, diversity: 0 }))
  const varied = rankV3(request({ pool: tied, diversity: 1 }))
  assert.deepEqual(fixed.items, tied)
  assert.deepEqual(
    fixed.items.slice(0, 2).map((a) => a.cat),
    ['photo', 'photo'],
  )
  assert.deepEqual(
    varied.items.slice(0, 2).map((a) => a.cat),
    ['photo', 'nature'],
  )
  assert.equal(fixed.weights.discovery, 0)
  assert.ok(varied.weights.discovery > 0)
  assert.equal(varied.items.length, tied.length)
  assert.ok([...fixed.evidence.values()].every((e) => e.before === e.place && e.penalty === 0))
  for (const e of varied.evidence.values()) {
    assert.equal(e.ranks.taste, (tied.length + 1) / 2)
    assert.equal(e.penalty > 0, e.place > 1 && e.place <= 60)
  }
  assert.deepEqual(rankV3(request({ pool: tied, diversity: 5 })), varied)
  assert.deepEqual(rankV3(request({ pool: tied, diversity: -1 })), fixed)
})

test('all four route contributions reproduce the fused order and expose final position and repeat and similarity costs separately', () => {
  const r = rankV3(
    request({
      positive: pool.slice(0, 4),
      recentIds: ids(pool.slice(12, 18)),
      history: [entry(now - DAY)],
    }),
  )
  close(
    routes.reduce((s, k) => s + r.weights[k], 0),
    1,
  )
  const n = r.items.length
  const fused = r.items
    .map((a, i) => {
      const e = r.evidence.get(a.id)!
      assert.equal(e.place, i + 1)
      assert.ok(e.novelty >= 0 && e.novelty <= 1 && e.penalty >= 0)
      assert.ok(e.contributions[e.source] > 0)
      for (const k of routes) {
        assert.ok(r.weights[k] > 0 && e.ranks[k] >= 1 && e.ranks[k] <= n)
        const q = (e.ranks[k] - 1) / (n - 1)
        close(e.contributions[k], r.weights[k] * (0.65 * (1 - q) + 0.35 / (1 + 9 * q)))
      }
      return {
        id: a.id,
        before: e.before,
        score: routes.reduce((sum, k) => sum + e.contributions[k], 0) - (e.repeated ? 0.34 : 0),
      }
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  assert.deepEqual(
    fused.map((x) => x.before),
    Array.from({ length: n }, (_, i) => i + 1),
  )
})

test('empty, fully blocked and singleton pools stay finite, and an invalid target falls back to examples or a neutral profile', () => {
  const empty = rankV3(request({ pool: [], target: [], diversity: NaN }))
  assert.deepEqual(empty.items, [])
  assert.equal(empty.evidence.size, 0)
  assert.deepEqual(empty.steady, vector(0.5))
  assert.equal(empty.weights.taste, 1)
  const blocked = rankV3(
    request({
      pool: pool.slice(0, 3),
      positive: [pool[0]],
      exclude: ids(pool.slice(1, 3)),
      target: vector(NaN),
    }),
  )
  assert.deepEqual(blocked.items, [])
  assert.deepEqual(blocked.steady, pool[0].v)
  const single = rankV3(request({ pool: [pool[0]] }))
  const e = single.evidence.get(pool[0].id)!
  assert.equal(e.place, 1)
  assert.equal(e.before, 1)
  for (const k of routes) {
    assert.equal(e.ranks[k], 1)
    close(e.contributions[k], single.weights[k])
  }
})
