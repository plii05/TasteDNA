import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, categories, category, tags, path } from '../lib/gallery'
import type { AppState, Entry } from '../lib/archive'
import { growthMap, points, practicePairs, recap, suggestedAxis } from '../lib/growth'

require.extensions['.css'] = () => {}
const { default: Growth } = require('../app/Growth') as typeof import('../app/Growth')
const now = new Date(2026, 11, 22, 12).getTime()
const arts = categories.map((c) => all.find((a) => a.cat === c)!)
const [a, b, c, d, e, f, g, h] = arts
const first: AppState = {
  zh: true,
  night: false,
  draft: null,
  done: null,
  boards: [{ id: 'main', name: '', ids: [] }],
  hidden: [],
  history: [],
}
const session = {
  votes: [
    { a: a.id, b: b.id, choice: 'both' as const },
    { a: c.id, b: d.id, choice: 'skip' as const },
  ],
  seed: 1,
  cats: [],
}
const example: AppState = {
  ...first,
  done: session,
  draft: { ...session, votes: [{ a: g.id, b: h.id, choice: 'a' }] },
  boards: [
    { id: 'main', name: '', ids: [b.id, c.id] },
    { id: 'regular', name: 'Visions', ids: [d.id, a.id] },
    { id: 'project', name: 'Private work', ids: [e.id], projectOnly: true },
  ],
  shortlist: [f.id],
}
test('domain counts use unique, confirmed, visible picks and do not leak projects, shortlists or drafts', () => {
  const map = growthMap(example, now)
  assert.deepEqual(new Set(map.picks), new Set([a, b, c, d]))
  assert.equal(map.covered, 4)
  assert.deepEqual(map.milestones, [true, true, false])
  assert.equal(map.suggested, e.cat)
  assert.deepEqual(
    map.groups.map((g) => g.picks.length),
    [1, 1, 1, 1, 0, 0, 0, 0],
  )
  const hidden = growthMap({ ...example, hidden: [a.id, c.id], muted: [tags(d)[0]] }, now)
  assert.ok(hidden.picks.every((x) => x === b))
  for (const work of hidden.groups.flatMap((x) => x.works)) {
    assert.ok(![a, c].includes(work))
    assert.ok(!tags(work).includes(tags(d)[0]))
  }
  assert.deepEqual(example.boards[0].ids, [b.id, c.id])
})
test('only distinct local dates with valid visible snapshots count toward milestones', () => {
  const older = new Date(2026, 11, 21, 23).getTime()
  const today = new Date(2026, 11, 22, 1).getTime()
  const entry = (at: number | null, ids: string[] = [a.id]): Entry => ({
    at,
    kind: 'test',
    ids,
    cats: [],
    target: a.v,
    effective: 3,
  })
  const history = [
    entry(null),
    entry(now + 1),
    entry(older),
    entry(older - 300, [b.id]),
    entry(older - 3e8, [b.id]),
    entry(older - 4e8, ['unknown']),
    { ...entry(older - 5e8), effective: 0 },
    { ...entry(older - 6e8), kind: 'previous' as const },
  ]
  const x = growthMap({ ...first, hidden: [b.id], history }, now)
  assert.deepEqual(x.days, [older])
  assert.equal(x.milestones[2], false)
  assert.equal(x.picks.length, 0)
  const y = growthMap(
    { ...first, hidden: [b.id], history: [...history, entry(now), entry(today)] },
    now,
  )
  assert.deepEqual(y.days, [older, now])
  assert.equal(y.milestones[2], true)
})
test('the exercise suggests a less varied trait and selects distinct visible contrasts in every domain', () => {
  assert.equal(suggestedAxis([]), 2)
  assert.equal(suggestedAxis(arts.slice(0, 2)), 2)
  assert.equal(
    suggestedAxis(arts.map((a) => ({ ...a, v: a.v.map((v, i) => (i === 5 ? 0.3 : v)) }))),
    5,
  )
  const groups = growthMap(first, now).groups
  for (const { cat, works } of groups)
    for (let axis = 0; axis < 8; axis++) {
      const pairs = practicePairs(works, [], axis, 111)
      assert.equal(pairs.length, 3)
      assert.equal(new Set(pairs.flat()).size, 6)
      assert.ok(
        pairs.every(
          ([a, b]) =>
            a.cat === cat && b.cat === cat && Math.abs(points(a, axis) - points(b, axis)) >= 20,
        ),
      )
      assert.deepEqual(pairs, practicePairs(works, [], axis, 111))
      const next = practicePairs(
        works,
        [],
        axis,
        112,
        pairs.flat().map((x) => x.id),
      )
      assert.equal(new Set([...pairs.flat(), ...next.flat()]).size, 12)
    }
})
test('limited pools never invent a second candidate or present a pair that rounds to a tie', () => {
  const allowed = all.filter((x) => x.cat === h.cat).slice(0, 4)
  const { suggested, groups } = growthMap(
    { ...first, hidden: all.filter((x) => !allowed.includes(x)).map((x) => x.id) },
    now,
  )
  assert.equal(suggested, h.cat)
  const pool = groups.find((x) => x.cat === h.cat)!.works
  assert.deepEqual(pool, allowed)
  assert.ok(practicePairs(pool, [], 1, 42).length <= 2)
  assert.deepEqual(practicePairs([a, a], [], 1, 42), [])
  assert.deepEqual(practicePairs([a, { ...b, v: a.v }], [], 1, 42), [])
  assert.deepEqual(practicePairs([a, b], [], 99, 42), [])
  assert.equal(recap([], [], 2).complete, false)
})
test('exercise recap uses the selected work in each pair, including edits and partial answers', () => {
  const pairs = practicePairs(arts, [], 2, 11)
  const higher = pairs.map(([x, y]) => (x.v[2] > y.v[2] ? x.id : y.id))
  const original = recap(pairs, higher, 2)
  assert.equal(original.high, 3)
  assert.equal(original.complete, true)
  const other = pairs[0].find((x) => x.id !== higher[0])!
  const revised = recap(pairs, [other.id, ...higher.slice(1)], 2)
  assert.equal(revised.high, 2)
  assert.equal(revised.low, 1)
  assert.equal(revised.picks[0], other)
  const invalid = recap(pairs, [higher[1]], 2)
  assert.equal(invalid.complete, false)
  assert.deepEqual(invalid.picks, [])
})
test('a guest can practice without logging any answers in either language', () => {
  const noop = () => {}
  for (const zh of [true, false]) {
    const render = (state: AppState) =>
      renderToStaticMarkup(
        createElement(Growth, {
          now,
          state,
          tools: { zh, saved: [], open: noop, toggle: noop },
          start: noop,
          invite: noop,
          explore: noop,
          visit: noop,
        }),
      )
    const guest = render(first)
    assert.ok(guest.includes(zh ? '审美成长' : 'My progress'))
    assert.ok(guest.includes(zh ? '对照练习' : 'Looking exercise'))
    assert.ok(guest.includes(zh ? '下一组' : 'Next pair'))
    assert.ok(!guest.includes('gr15-gauge'))
    for (const cat of categories) assert.ok(guest.includes(category(cat, zh)))
    const privateWork = render({ ...example, hidden: [a.id] })
    assert.ok(!privateWork.includes(path(a)))
    assert.ok(!privateWork.includes('Private work'))
    const none = render({ ...example, hidden: all.map((x) => x.id) })
    assert.ok(!none.includes('<img'))
    assert.ok(none.includes(zh ? '没有可对照的作品' : 'No contrasting pair'))
  }
})
