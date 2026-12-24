import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, path, tags } from '../lib/gallery'
import {
  curate,
  methods,
  exhibitionPool,
  openingWorks,
  replaceWork,
  moveWork,
  transitionText,
  exhibitionText,
} from '../lib/curator'

require.extensions['.css'] = () => {}
const { default: Curator } = require('../app/Curator') as typeof import('../app/Curator')
const opener = byId.r135310
const other = byId.g9367027
const first = [opener]
const base = curate(all, first, 'color')

test('the opener uses eligible seeds first, then picks, then a public example', () => {
  assert.deepEqual(openingWorks(all, ['bad', opener.id, opener.id, other.id], [all[0]]), [
    opener,
    other,
  ])
  assert.deepEqual(openingWorks(all, [], [all[0], opener], opener.v), first)
  assert.deepEqual(openingWorks(all, [], []), first)
  assert.deepEqual(openingWorks([], ['bad'], first), [])
  const pool = exhibitionPool([opener.id], [tags(other)[0]])
  assert.ok(pool.length)
  assert.ok(pool.every((a) => a.id !== opener.id && !tags(a).includes(tags(other)[0])))
  assert.ok(openingWorks(pool, [opener.id, other.id], [other]).every((a) => pool.includes(a)))
  assert.ok(curate(pool, [opener, other, pool[0]], 'light').every((a) => pool.includes(a)))
})

test('all methods form distinct cross-domain sequences and explain adjacent works with catalog data', () => {
  const titles = new Set<string>()
  for (const method of methods) {
    const works = curate(all, first, method)
    assert.equal(works[0], opener)
    assert.equal(new Set(works).size, 6)
    assert.ok(new Set(works.map((a) => a.cat)).size >= 4)
    for (const zh of [true, false]) {
      const { title, intro } = exhibitionText(works, method, zh)
      assert.ok(title.length <= 64 && intro.length > 0 && intro.length <= 240)
      titles.add(title)
      for (const [i, a] of works.slice(1).entries()) {
        const prev = works[i]
        const c = transitionText(prev, a, method, zh)
        assert.ok(c.explanation.length > 10)
        assert.ok(prev.palette.includes(c.pair.left))
        assert.ok(a.palette.includes(c.pair.right))
        if (method === 'color') assert.ok(c.pair.distance < 45)
        else {
          const axis = method === 'light' ? 2 : 7
          assert.equal(c.left, Math.round(100 * prev.v[axis]))
          assert.equal(c.right, Math.round(100 * a.v[axis]))
          if (method === 'light') assert.ok(c.left < c.right)
          else assert.ok((c.left - 50) * (c.right - 50) < 0)
        }
      }
    }
  }
  assert.equal(titles.size, 6)
})

test('remix, swap and reorder leave the opener and source sequence unchanged', () => {
  const snap = [...base]
  const next = curate(all, first, 'color', undefined, base)
  assert.equal(next[0], opener)
  assert.ok(next.slice(1).every((a) => !base.includes(a)))
  assert.deepEqual(curate(all, first, 'color'), base)
  const swap = replaceWork(all, base, 2, 'color')
  assert.deepEqual(
    swap.filter((_, i) => i !== 2),
    base.filter((_, i) => i !== 2),
  )
  assert.ok(!base.includes(swap[2]))
  assert.notEqual(replaceWork(all, base, 2, 'color', undefined, [swap[2].id])[2], swap[2])
  assert.equal(replaceWork(all, base, 0, 'color'), base)
  assert.equal(moveWork(base, 2, 0), base)
  assert.equal(moveWork(base, 0, 1), base)
  const move = moveWork(base, 1, 2)
  assert.equal(move[1], base[2])
  assert.equal(move[2], base[1])
  assert.deepEqual(base, snap)
})

test('scarce candidate sets use fewer slots and do not repeat or reinsert excluded work', () => {
  assert.deepEqual(curate([], first, 'light'), [])
  assert.deepEqual(curate(first, first, 'motion'), first)
  assert.deepEqual(curate([opener, other], first, 'light', undefined, base), [opener, other])
  assert.equal(replaceWork(base, base, 1, 'motion'), base)
})

test('a fresh visitor can curate in either language and empty catalogs disable saving', () => {
  const noop = () => {}
  for (const zh of [true, false]) {
    const render = (hidden: string[]) =>
      renderToStaticMarkup(
        createElement(Curator, {
          tools: { zh, open: noop, toggle: noop, saved: [] },
          positive: [],
          hidden,
          muted: [],
          seeds: [],
          save: noop,
          cancel: noop,
        }),
      )
    const allVisible = render([])
    assert.ok(allVisible.includes(zh ? '制作画册' : 'Make a book'))
    for (const work of base) assert.ok(allVisible.includes(path(work)))
    const empty = render(all.map((a) => a.id))
    assert.ok(empty.includes(zh ? '暂无可用作品' : 'No works are available'))
    assert.ok(!empty.includes('<img'))
    assert.ok(!empty.includes(zh ? '制作画册' : 'Make a book'))
  }
})
