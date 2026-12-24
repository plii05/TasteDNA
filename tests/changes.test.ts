import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { differences, type Entry } from '../lib/archive'
import {
  compareShifts,
  shiftRecords,
  shiftBounds,
  shiftPair,
  workScore,
  type ShiftRecord,
} from '../lib/changes'
import { all, byId, path, tags } from '../lib/gallery'
import type { Art, Cat } from '../lib/engine'
require.extensions['.css'] = () => {}
const { default: Changes } = require('../app/Changes') as typeof import('../app/Changes')
const dark = 'r141639',
  lily = 'r136510',
  sun = 'n61021',
  sand = 'n61018'
function row(ids: string[], target = 0.5, cats: Cat[] = ['art', 'nature']): Entry {
  return {
    at: 1600000000000,
    kind: 'test',
    target: [target, 0.4, 0.3, 0.6, 0.41, 0.55, 0.6, 0.4],
    effective: 10,
    cats,
    ids,
  }
}
const start = row([lily, dark, sand], 0.241)
const end = row([dark, sun], 0.685, ['art'])

test('same day saves are selectable, live snapshot coalesces only with equivalent latest state', () => {
  const history = [{ ...start, at: null, kind: 'previous' as const }, start, end]
  const copy = JSON.stringify(history)
  const { visible } = shiftRecords(history, { ...end, ids: [sun, dark] }, [], [])
  assert.equal(visible.length, 3)
  assert.equal(visible[2].live, true)
  assert.equal(shiftBounds(visible)!.a.entry, start)
  assert.equal(shiftBounds(visible, visible[0].id, visible[2].id)!.a.entry?.at, null)
  const extra = shiftRecords(history, { ...end, target: start.target }, [], []).visible
  assert.equal(extra.length, 4)
  assert.equal(shiftBounds(extra)!.b.id, 'live')
  assert.equal(shiftBounds(extra, 'stale', 'gone')!.start, 2)
  assert.equal(shiftBounds([extra[0]]), null)
  assert.equal(shiftRecords(history, { ...end, cats: ['photo'] }, [], []).visible.length, 4)
  assert.equal(JSON.stringify(history), copy)
})

test('profile endpoints reproduce archive deltas exactly, while gallery groups describe membership only', () => {
  const {
    visible: [a, b],
  } = shiftRecords([start], end, [], [])
  const result = compareShifts(a, b, 'profile')!
  assert.equal(result.scopeChanged, true)
  assert.equal(result.largest.axis, 0)
  for (const item of differences(start, end))
    assert.deepEqual(result.rows[item.index], {
      axis: item.index,
      from: item.start,
      to: item.end,
      delta: item.delta,
    })
  assert.equal(result.smallest.delta, 0)
  assert.deepEqual(
    result.added.map((x) => x.id),
    [sun],
  )
  assert.deepEqual(
    result.retained.map((x) => x.id),
    [dark],
  )
  assert.deepEqual(
    result.prior.map((x) => x.id),
    [lily, sand],
  )
  const [oldest, newest] = shiftPair(result, result.largest)
  assert.equal(oldest.id, lily)
  assert.equal(newest.id, sun)
  assert.equal(shiftPair(result, result.largest, 1)[0].id, sand)
  assert.equal(shiftPair(result, result.largest, 2)[0], oldest)
  assert.equal(workScore(oldest, 0), Math.round(byId[lily].v[0] * 100))
})

test('matched comparisons remove category mix effects and exclude one-sided categories', () => {
  const point = (id: string, cat: Cat, score: number): Art => ({
    ...all[0],
    id,
    cat,
    v: Array(8).fill(score),
  })
  const rec = (works: Art[]): ShiftRecord => ({ id: 'sample', entry: null, live: false, works })
  const a = rec([point('a', 'art', 1), point('b', 'art', 1), point('c', 'life', 0)])
  const b = rec([
    point('d', 'art', 1),
    point('e', 'life', 0),
    point('f', 'life', 0),
    point('g', 'nature', 0.1),
  ])
  assert.equal(compareShifts(a, b, 'picks')!.largest.delta, -39)
  const matched = compareShifts(a, b, 'matched')!
  assert.deepEqual(matched.shared, ['art', 'life'])
  assert.equal(matched.before.length, 3)
  assert.equal(matched.after.length, 3)
  assert.ok(matched.rows.every((r) => r.from === 50 && r.to === 50 && r.delta === 0))
  const one = compareShifts(a, b, 'life')!
  assert.equal(one.before.length, 1)
  assert.equal(one.after.length, 2)
  assert.equal(one.largest.from, 0)
  assert.equal(compareShifts(a, b, 'nature')!.mode, 'picks')
  assert.equal(compareShifts(a, b, 'profile')!.mode, 'picks')
  assert.equal(compareShifts(a, rec([b.works[3]]), 'matched')!.mode, 'picks')
  assert.equal(compareShifts(a, rec([]), 'picks'), null)
})

test('blocked and muted images never leak through examples or comparison evidence', () => {
  const {
    visible: [a, b],
    omitted,
    samples,
  } = shiftRecords([start, end, row([sun])], null, [sun], [])
  assert.equal(omitted, 1)
  assert.ok(
    samples.every((group) => group.entry === null && group.works.every((w) => w.id !== sun)),
  )
  const matched = compareShifts(a, b, 'matched')!
  assert.deepEqual(matched.shared, ['art'])
  assert.equal(matched.filtered, true)
  assert.equal(matched.added.length, 0)
  assert.equal(shiftPair(matched, matched.largest)[1].id, dark)
  const mute = tags(byId[lily])[0]
  const filtered = shiftRecords([start, end], null, [], [mute])
  for (const r of [...filtered.visible, ...filtered.samples]) {
    assert.ok(!r.works.some((w) => tags(w).includes(mute)))
  }
  assert.deepEqual(
    shiftRecords(
      [start],
      end,
      all.map((a) => a.id),
      [],
    ),
    { visible: [], samples: [], omitted: 2 },
  )
})

for (const zh of [true, false]) {
  const noop = () => {}
  const props = {
    tools: { zh, saved: [], toggle: noop, open: noop },
    history: [] as Entry[],
    current: null,
    hidden: [],
    muted: [],
    canSave: false,
    save: noop,
    start: noop,
    translate: noop,
    curate: noop,
  }
  test(
    'example, archive comparison and empty state render honestly · ' + (zh ? 'zh' : 'en'),
    () => {
      const guest = renderToStaticMarkup(createElement(Changes, props))
      assert.ok(guest.includes(zh ? '示例对比' : 'Example comparison'))
      assert.ok(guest.includes(zh ? '共同领域等权' : 'Shared categories, balanced'))
      assert.ok(guest.includes(zh ? '风格迁移' : 'Style transfer'))
      assert.ok(!guest.includes('value="profile"'))
      const personal = renderToStaticMarkup(
        createElement(Changes, {
          ...props,
          history: [start],
          current: end,
          canSave: true,
          hidden: [sand],
        }),
      )
      assert.ok(!personal.includes(zh ? '示例对比' : 'Example comparison'))
      assert.ok(personal.includes(zh ? '测试领域有变化' : 'Test categories differ'))
      assert.ok(personal.includes(zh ? '保存当前偏好' : 'Save current profile'))
      assert.ok(personal.includes(zh ? '画像分数' : 'Profile scores'))
      assert.ok(!personal.includes(path(byId[sand])))
      const empty = renderToStaticMarkup(
        createElement(Changes, { ...props, hidden: all.map((a) => a.id) }),
      )
      assert.ok(empty.includes(zh ? '没有两组' : 'fewer than two'))
      assert.doesNotMatch(empty, /<img/)
    },
  )
}
