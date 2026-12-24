import assert from 'node:assert/strict'
import test from 'node:test'
import type { Art } from '../lib/engine'
import { all } from '../lib/gallery'
import { islandDistance, islandOf } from '../lib/islands'
import { exploreRoute, exploreStats } from '../lib/atlasJourney'

const regions = exploreStats(all, [], []).zones
const ids = (list: Art[]) => list.map((a) => a.id)

test('map counts unique eligible works once, includes likes in visits and preserves favorite ties', () => {
  const [a, b, c] = regions[0].all
  const [d] = regions[1].all
  const [e] = regions[2].all
  const stats = exploreStats(
    [e, b, a, d, b, c, { ...a }],
    [d.id, a.id, a.id, 'blocked'],
    [b.id, b.id, a.id, 'missing'],
  )
  assert.deepEqual(
    stats.zones.map((z) => z.id),
    [0, 1, 2, 3, 4, 5, 6, 7],
  )
  assert.deepEqual(stats.liked, [a, d])
  assert.deepEqual(stats.visited, [b, a, d])
  assert.deepEqual(stats.fresh, [e, c])
  assert.deepEqual(stats.favorites, [0, 1])
  assert.deepEqual(stats.unexplored, [2])
  assert.deepEqual(stats.zones[0], {
    id: 0,
    all: [b, a, c],
    visited: [b, a],
    liked: [a],
    fresh: [c],
  })
  assert.deepEqual(stats.zones[7], { id: 7, all: [], visited: [], liked: [], fresh: [] })
})

test('all eligible works have exactly one home and no empty island becomes a favorite or a destination', () => {
  const stats = exploreStats(all, [], [])
  assert.deepEqual(stats.favorites, [])
  assert.deepEqual(
    stats.unexplored,
    stats.zones.map((z) => z.id),
  )
  assert.deepEqual(ids(stats.zones.flatMap((z) => z.all)).sort(), ids(all).sort())
  assert.equal(stats.fresh.length, all.length)
  assert.equal(stats.visited.length, 0)
  const empty = exploreStats([], ids(all), ids(all))
  assert.equal(empty.zones.length, 8)
  assert.deepEqual(empty.favorites, [])
  assert.deepEqual(empty.unexplored, [])
})

test('cold routes need no personal data and rotate across unvisited regions without mutating the input', () => {
  const items = all.slice()
  const likes: string[] = []
  const seen = ids(regions[0].all)
  const routes = regions.slice(1).map((_, v) => exploreRoute(items, likes, seen, undefined, v))
  assert.equal(new Set(routes.map((r) => islandOf(r[0]))).size, 7)
  for (const route of routes) {
    assert.equal(route.length, 4)
    assert.equal(new Set(ids(route)).size, 4)
    assert.ok(route.every((a) => !seen.includes(a.id)))
    assert.notEqual(islandOf(route[0]), islandOf(route[3]))
  }
  assert.deepEqual(exploreRoute(items, likes, seen, undefined, 0), routes[0])
  assert.deepEqual(exploreRoute(items.slice().reverse(), likes, seen, undefined, 0), routes[0])
  assert.deepEqual(items, all)
  assert.deepEqual(likes, [])
  assert.deepEqual(seen, ids(regions[0].all))
})

test('explicit starts override likes, depart from the nearest unseen work and reach an untouched area', () => {
  for (const zone of regions) {
    const start = zone.all[0]
    const likes = ids(regions[(zone.id + 1) % 8].all.slice(0, 3))
    const seen = [zone.all[1].id]
    const stats = exploreStats(all, likes, seen)
    const route = exploreRoute(all, likes, seen, start, 0)
    const pool = stats.fresh.filter((a) => a.id !== start.id)
    assert.ok(route.every((a) => pool.includes(a)))
    assert.equal(route.length, 4)
    assert.equal(
      islandDistance(start, route[0]),
      Math.min(...pool.map((a) => islandDistance(start, a))),
    )
    assert.ok(stats.unexplored.includes(islandOf(route[3])))
    assert.notEqual(islandOf(route[3]), zone.id)
    assert.notEqual(islandOf(route[3]), islandOf(route[0]))
    assert.notDeepEqual(exploreRoute(all, likes, seen, start, 1), route)
  }
})

test('liked examples guide recommendations, while hidden anchors and likes are ignored entirely', () => {
  const [anchor] = regions[3].all
  const [blocked] = regions[0].all
  const pool = all.filter((a) => a !== blocked)
  const route = exploreRoute(pool, [anchor.id], [], undefined, 0)
  assert.deepEqual(route, exploreRoute(pool, [], [], anchor, 0))
  assert.deepEqual(route, exploreRoute(pool, [anchor.id, blocked.id], [blocked.id], blocked, 0))
  assert.ok(!route.includes(anchor) && !route.includes(blocked))
  const cold = exploreRoute(pool, [], [], undefined, 0)
  assert.deepEqual(cold, exploreRoute(pool, [blocked.id], [], blocked, Number.NaN))
})

test('a partial or exhausted region returns only available stops even with duplicate input and repeated votes', () => {
  const [start, liked, visited, ...rest] = regions[0].all
  for (let n = 0; n <= 6; n++) {
    const fresh = rest.slice(0, n)
    const pool = [start, liked, ...fresh, visited, ...fresh]
    const route = exploreRoute(pool, [liked.id, liked.id], [visited.id, visited.id], start, 19)
    assert.equal(route.length, Math.min(fresh.length, 4))
    assert.equal(new Set(ids(route)).size, route.length)
    assert.ok(route.every((a) => fresh.includes(a)))
  }
  assert.deepEqual(exploreRoute([], [], [], undefined, 0), [])
  assert.deepEqual(exploreRoute(all, [], ids(all), undefined, 0), [])
})

test('a map with visits everywhere still finds a distinct destination and gracefully changes route', () => {
  const seen = regions.map((z) => z.all[0].id)
  const first = exploreRoute(all, [], seen, undefined, 0)
  const second = exploreRoute(all, [], seen, undefined, 1)
  assert.equal(first.length, 4)
  assert.notEqual(islandOf(first[0]), islandOf(first[3]))
  assert.notDeepEqual(first, second)
  assert.ok([...first, ...second].every((a) => !seen.includes(a.id)))
})

test('the intermediate pair softens visual jumps for representative starts across all eight regions', () => {
  const cost = (a: Art, b: Art, c: Art, d: Art) =>
    islandDistance(a, b) ** 2 + islandDistance(b, c) ** 2 + islandDistance(c, d) ** 2
  for (const zone of regions) {
    const [a, b, c, d] = exploreRoute(all, [], [], zone.all[0], 0)
    assert.ok(cost(a, b, c, d) <= cost(a, c, b, d))
  }
})

test('one remaining untouched region takes priority over more familiar destinations', () => {
  for (const destination of regions) {
    const others = regions.filter((z) => z !== destination)
    const anchor = others[0].all[0]
    const seen = others.map((z) => z.all[0].id)
    const route = exploreRoute(all, [anchor.id], seen, undefined, 0)
    assert.ok(route.some((a) => islandOf(a) === destination.id))
    assert.ok(route.every((a) => !seen.includes(a.id)))
  }
})
