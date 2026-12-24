import assert from 'node:assert/strict'
import test from 'node:test'
import { atlasPoint, atlasStats, groupName, place, bridge, BRIDGE, region } from '../lib/atlas'
import { all, terms, tags } from '../lib/gallery'
import layout from '../lib/atlas-data.json'

test('all bundled CLIP embeddings have finite map coordinates and every group is labelled from the gallery', () => {
  assert.deepEqual(Object.keys(layout.images).sort(), all.map((a) => a.id).sort())
  for (const art of all) {
    const { group, x, y } = atlasPoint(art)
    assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1)
    assert.ok(group === -1 || Object.hasOwn(layout.groups, group))
  }
  for (const [key, words] of Object.entries(layout.groups)) {
    const group = Number(key)
    const members = all.filter((a) => atlasPoint(a).group === group)
    assert.ok(members.length >= 8)
    const counts = new Map<string, number>()
    for (const member of members)
      for (const tag of tags(member)) counts.set(tag, (counts.get(tag) ?? 0) + 1)
    assert.deepEqual(
      words,
      Array.from(counts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([word]) => word),
    )
    assert.equal(groupName(group, true), words.map((k) => terms[k]).join(' · '))
    assert.notEqual(groupName(group, false), groupName(group, true))
  }
})

test('map counts only visible works, deduplicates votes and excludes unassigned images from top groups', () => {
  const first = atlasStats(all, [], [])
  assert.equal(first.unexplored.length, Object.keys(layout.groups).length)
  assert.equal(first.pools.fresh.length, all.length)
  assert.equal(first.favorites.length, 0)
  const a = first.groups[0].all[0],
    b = first.groups[1].all[0],
    c = first.groups[2].all[0]
  const loose = first.groups.find((g) => g.id === -1)!.all[0]
  const { favorites, unexplored, pools } = atlasStats(
    [a, b, c, loose],
    [a.id, a.id, loose.id, 'missing'],
    [b.id, b.id],
  )
  assert.deepEqual(
    favorites.map((g) => g.id),
    [atlasPoint(a).group],
  )
  assert.deepEqual(
    unexplored.map((g) => g.id),
    [atlasPoint(c).group],
  )
  assert.deepEqual(pools.liked, [a, loose])
  assert.deepEqual(pools.fresh, [c])
  assert.equal(atlasStats([a, b], [a.id, b.id], []).favorites.length, 2)
  assert.deepEqual(atlasStats([], [], []).groups, [])
})

test('both heat and style maps avoid collisions and off-canvas images across device sizes', () => {
  for (const [width, height] of [
    [254, 420],
    [390, 480],
    [820, 620],
    [1500, 760],
  ]) {
    for (const works of [all, all.filter((a) => a.cat === 'photo'), all.slice(0, 1), []]) {
      for (const spatial of [false, true]) {
        const dots = place(works, width, height, spatial)
        assert.equal(dots.length, works.length)
        dots.forEach((p, i) => {
          assert.ok(p.x >= p.width / 2 && p.x <= width - p.width / 2)
          assert.ok(p.y >= p.height / 2 && p.y <= height - p.height / 2)
          for (const q of dots.slice(i + 1)) {
            assert.ok(
              Math.abs(p.x - q.x) >= (p.width + q.width) / 2 ||
                Math.abs(p.y - q.y) >= (p.height + q.height) / 2,
            )
          }
        })
      }
    }
  }
})

test('style bridges are unassigned photos shown once, not a ninth preference group', () => {
  const between = all.filter((a) => region(a) === BRIDGE)
  assert.ok(between.length > 0)
  between.forEach((art) => {
    assert.equal(atlasPoint(art).group, -1)
    const pair = bridge(art)
    assert.equal(new Set(pair).size, 2)
    assert.ok(pair.every((id) => Object.hasOwn(layout.groups, id)))
  })
  const regionStats = atlasStats(
    all,
    between.map((a) => a.id),
    [],
  )
  assert.deepEqual(regionStats.favorites, [])
  assert.equal(regionStats.unexplored.length, Object.keys(layout.groups).length)
  assert.equal(regionStats.groups.flatMap((g) => g.all).length, all.length)
  assert.deepEqual(regionStats.groups.find((g) => g.id === BRIDGE)?.liked, between)
})
