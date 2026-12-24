import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, path, tags } from '../lib/gallery'
import { shows, walls, hang, pin, prints, canRehang, exhibitionDay } from '../lib/shows'
import type { Art } from '../lib/engine'
require.extensions['.css'] = () => {}
const { default: Shows } = require('../app/Shows') as typeof import('../app/Shows')
const now = new Date(2026, 11, 22, 11, 15).getTime()
const { featured, day } = exhibitionDay(now)

test('the local daily feature rotates once per calendar day, including across years', () => {
  const moment = (month: number, date: number, hour: number) =>
    exhibitionDay(new Date(2026, month, date, hour).getTime())
  assert.deepEqual(moment(11, 22, 0), moment(11, 22, 23))
  assert.equal(moment(11, 32, 0).day, moment(11, 31, 23).day + 1)
  const cycle = Array.from({ length: shows.length }, (_, n) => moment(11, 28 + n, 12).featured)
  assert.equal(new Set(cycle).size, shows.length)
  assert.equal(moment(11, 28 + shows.length, 12).featured, cycle[0])
})

test('every room alternates two real media, generates repeatable pairs, and refreshes only from its own walls', () => {
  for (const show of shows) {
    const pool = walls(show, [], [])
    assert.ok(pool.every((side) => side.length >= 6 && side.every((a) => a?.title)))
    assert.ok(pool[0].every((a) => pool[1].every((b) => a.cat !== b.cat)))
    const original = hang(pool, day)
    assert.deepEqual(original, hang(pool, day))
    const used = prints(original)
    assert.equal(new Set(used).size, 6)
    const next = prints(hang(pool, day, original))
    assert.equal(new Set(next).size, 6)
    assert.ok(next.every((a, i) => pool[i % 2].includes(a) && !used.includes(a)))
    assert.notDeepEqual(prints(hang(pool, day + 1)), used)
  }
})

test('holding works across several readings preserves their exact positions and the selected pair', () => {
  const pool = walls(shows[featured], [], [])
  const h = { ...hang(pool, day), focus: 2 }
  const works = prints(h)
  const fixed = pin(pin(h, works[1].id), works[4].id)
  assert.deepEqual(h.pins, [])
  assert.ok(canRehang(pool, fixed))
  const next = hang(pool, day, fixed)
  assert.equal(next.focus, 2)
  assert.deepEqual(next.pins, fixed.pins)
  next.slots.forEach((a, i) => assert.equal(a === works[i], i === 1 || i === 4))
  const locked = works.reduce((s, a) => pin(s, a.id), h)
  assert.ok(!canRehang(pool, locked))
  assert.deepEqual(prints(hang(pool, day, locked)), works)
  assert.equal(pin(locked, works[0].id).pins.length, 5)
  assert.equal(pin(locked, 'broken'), locked)
})

test('personalization responds to actual taste and keeps both the exhibit and the original picks intact', () => {
  const distance = (a: Art, v: number[]) => Math.hypot(...a.v.map((x, i) => x - v[i]))
  let nearer = 0,
    opposite = 0
  for (const show of shows) {
    const pool = walls(show, [], [])
    const first = hang(pool, day)
    for (const art of pool.flat()) {
      const oppositeV = art.v.map((x) => 1 - x)
      const mine = prints(hang(pool, day, first, art.v))
      const other = prints(hang(pool, day, first, oppositeV))
      nearer += mine.reduce((s, a) => s + distance(a, art.v), 0)
      opposite += other.reduce((s, a) => s + distance(a, art.v), 0)
      assert.ok(mine.every((a, i) => pool[i % 2].includes(a)))
    }
    assert.deepEqual(first, hang(pool, day))
  }
  assert.ok(nearer < opposite * 0.92)
})

test('a hidden or muted pin cannot reappear; no unrelated pictures pad depleted walls', () => {
  const show = shows[featured]
  const pool = walls(show, [], [])
  const first = hang(pool, day)
  const [a, b] = prints(first)
  const block = tags(b)[0]
  const filtered = walls(show, [a.id], [block])
  const next = hang(filtered, day, pin(pin(first, a.id), b.id))
  assert.ok(!next.pins.length)
  assert.ok(prints(next).every((c) => c !== a && !tags(c).includes(block)))
  const oneSide = walls(show, [...show.sides[0], ...show.sides[1].slice(2)], [])
  const small = hang(oneSide, day)
  assert.equal(prints(small).length, 2)
  assert.ok(prints(small).every((a) => oneSide[1].includes(a)))
  assert.ok(!canRehang(oneSide, small))
  assert.deepEqual(prints(hang([[], []], day, first)), [])
})

test('bilingual exhibition permits invitations only for complete six-work sets', () => {
  const noop = () => {}
  const keep = byId[shows[featured].sides[0][0]]
  const rest = all.filter((a) => a !== keep).map((a) => a.id)
  for (const zh of [true, false]) {
    const render = (hidden: string[], positive: Art[]) =>
      renderToStaticMarkup(
        createElement(Shows, {
          tools: { zh, saved: [], toggle: noop, open: noop, immerse: noop },
          positive,
          target: keep.v,
          hidden,
          muted: [],
          now,
          invite: noop,
          save: noop,
        }),
      )
    const invite = zh ? '邀好友挑选' : 'Invite a friend'
    const customize = zh ? '按我的偏好选' : 'Use my taste'
    const html = render([], [])
    assert.ok(html.includes(invite) && !html.includes(customize))
    assert.ok(html.includes(zh ? '沉浸看展' : 'Immersive gallery'))
    assert.ok(render([], [keep]).includes(customize))
    const single = render(rest, [keep])
    assert.ok(single.includes(path(keep)) && !single.includes(invite))
    const empty = render([...rest, keep.id], [keep])
    assert.ok(!empty.includes('<img') && !empty.includes(invite))
  }
})
