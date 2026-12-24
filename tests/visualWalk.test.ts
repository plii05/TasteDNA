import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, path, tags } from '../lib/gallery'
import {
  endpoints,
  visualPath,
  walkCaption,
  walkCopy,
  walkCue,
  walkPool,
  walkSearch,
} from '../lib/visualWalk'
import type { Art } from '../lib/engine'
require.extensions['.css'] = () => {}
const { default: VisualWalk } = require('../app/VisualWalk') as typeof import('../app/VisualWalk')
const codes = (a: Art[]) => a.map((x) => x.id)
const ids = codes(all)
const noop = () => {}
const modes = ['palette', 'subject'] as const

test('explicit starts and ends take priority over optional likes and defaults, after exclusions', () => {
  const pool = walkPool([all[1].id], [])
  assert.deepEqual(
    endpoints(pool, [all[0].id, all[0].id, all[1].id, 'not-in-catalog'], all.slice(1)),
    [all[0], all[2]],
  )
  assert.deepEqual(endpoints(pool, [], [all[5], all[0]]), [all[5], all[0]])
  assert.deepEqual(endpoints([], [], all), [])
  assert.deepEqual(endpoints([all[4]], [], all), [all[4]])
})
test('reversing either walk keeps the same distinct works in reverse order', () => {
  const [a, b] = endpoints(all, [], [])
  const color = visualPath(all, a, b, 'palette')
  assert.notDeepEqual(color, visualPath(all, a, b, 'subject'))
  for (const mode of modes)
    for (const [start, end] of [
      [a, b],
      [all[40], all[520]],
      [all[27], all[28]],
    ]) {
      const route = visualPath(all, start, end, mode)
      assert.equal(route.length, 6)
      assert.equal(new Set(codes(route)).size, 6)
      assert.equal(route[0], start)
      assert.equal(route.at(-1), end)
      assert.deepEqual(visualPath([...all, start, end], end, start, mode), [...route].reverse())
      assert.deepEqual(visualPath(all, start, end, mode), route)
    }
  assert.deepEqual(codes(all), ids)
})
test('small pools include each work exactly once and cannot reintroduce excluded endpoints', () => {
  for (const mode of modes) {
    for (let n = 2; n < 7; n++) {
      const pool = all.slice(0, n)
      assert.deepEqual(new Set(visualPath(pool, pool[0], pool[n - 1], mode)), new Set(pool))
      assert.deepEqual(visualPath(pool, pool[0], pool[0], mode), [])
      assert.deepEqual(visualPath(pool, pool[0], all[n], mode), [])
    }
    const [a, b] = endpoints(all, [], [])
    const initial = visualPath(all, a, b, mode)
    const hide = [a.id, initial[2].id],
      mute = [tags(initial[1])[0]]
    const pool = walkPool(hide, mute)
    const [x, y] = endpoints(pool, [a.id, b.id], initial)
    const route = visualPath(pool, x, y, mode)
    assert.equal(route.length, 6)
    for (const work of route) {
      assert.ok(!hide.includes(work.id))
      assert.ok(!tags(work).includes(mute[0]))
    }
  }
})
test('picker searches localized work details and walk captions are derived from real steps', () => {
  assert.ok(walkSearch(all, '圣维克多').includes(byId.r135185))
  assert.ok(walkSearch(all, 'Sainte-victoire Cézanne').includes(byId.r135185))
  assert.deepEqual(walkSearch(all, '//unknown string xyz'), [])
  for (const zh of [true, false])
    for (const mode of modes) {
      const [a, b] = endpoints(all, [], [])
      const route = visualPath(all, a, b, mode)
      const { title, intro } = walkCopy(route, mode, zh)
      assert.ok(title.length > 0 && title.length <= 54)
      assert.ok(intro.length > 0 && intro.length <= 240 && intro.includes(walkCaption(a, zh)))
      for (const [i, work] of route.entries()) {
        const cue = walkCue(route[i - 1], work, mode, zh)
        assert.ok(cue && !/NaN|undefined/.test(cue))
      }
    }
})
test('visitor walk renders in either language with six steps, two endpoints and a safe empty state', () => {
  for (const zh of [true, false]) {
    const props = {
      tools: { zh, open: noop, saved: [], toggle: noop },
      positive: [],
      hidden: [],
      muted: [],
      seeds: [],
      cancel: noop,
      save: noop,
    }
    const html = renderToStaticMarkup(createElement(VisualWalk, props))
    assert.ok(html.includes(zh ? '灵感漫游' : 'Visual walk'))
    assert.ok(html.includes(zh ? '更换起点' : 'Change start'))
    assert.ok(html.includes(zh ? '制作画册' : 'Make a book'))
    assert.ok(html.includes(path(byId.r135185)) && html.includes(path(byId.n61021)))
    assert.ok(html.includes('1 / 6'))
    const empty = renderToStaticMarkup(
      createElement(VisualWalk, { ...props, hidden: ids.slice(1) }),
    )
    assert.ok(empty.includes(zh ? '需要两张不同的作品' : 'At least two different works'))
    assert.ok(!empty.includes('<img'))
  }
})
