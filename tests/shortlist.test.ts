import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { match } from '../lib/engine'
import { all, path, tags } from '../lib/gallery'
import { referenceLimit } from '../lib/visualSet'
import {
  normalizeShortlist,
  toggleShortlist,
  shortlistLimit,
  moveShortlist,
  shortlistPair,
  chooseShortlistSide,
  shortlistMatch,
  compareShortlist,
} from '../lib/shortlist'

require.extensions['.css'] = () => {}
const { default: Shortlist, ShortlistPanel } =
  require('../app/Shortlist') as typeof import('../app/Shortlist')

const ids = Object.freeze(all.slice(0, 6).map((a) => a.id))
const [a, b, c, d, e, f] = ids
const noop = () => {}
const props = {
  zh: true,
  ids: [...ids],
  change: noop,
  studio: noop,
  more: noop,
  analyze: noop,
  save: noop,
  close: noop,
}
test('shortlist is ordered, unique and constrained to the same gallery and limit as photo analysis', () => {
  assert.equal(shortlistLimit, 6)
  assert.equal(shortlistLimit, referenceLimit)
  assert.deepEqual(
    normalizeShortlist([
      'bad',
      '__proto__',
      'constructor',
      'toString',
      b,
      b,
      a,
      c,
      d,
      e,
      f,
      all[7].id,
    ]),
    [b, a, c, d, e, f],
  )
  assert.deepEqual(toggleShortlist(ids, all[7].id), ids)
  assert.deepEqual(toggleShortlist(ids, 'constructor'), ids)
  assert.deepEqual(toggleShortlist(ids, c), [a, b, d, e, f])
  assert.deepEqual(toggleShortlist(toggleShortlist(ids, c), c), [a, b, d, e, f, c])
  assert.deepEqual(toggleShortlist([], a), [a])
  assert.deepEqual(toggleShortlist([a], a), [])
})
test('reordering is immutable and shifts the intervening photos in either direction', () => {
  assert.deepEqual(moveShortlist(ids, 4, 1), [a, e, b, c, d, f])
  assert.deepEqual(moveShortlist(ids, 0, 5), [b, c, d, e, f, a])
  for (const n of [0, -1, 0.5, 6, NaN, Infinity]) {
    assert.deepEqual(moveShortlist(ids, 0, n), ids)
    assert.deepEqual(moveShortlist(ids, n, 0), ids)
  }
})
test('comparisons survive reordering, swap sides without duplicates, and repair removed selections', () => {
  assert.deepEqual(shortlistPair([], ids), [])
  assert.deepEqual(shortlistPair([a], ids), [a])
  assert.deepEqual(shortlistPair(ids), [a, b])
  assert.deepEqual(shortlistPair(moveShortlist(ids, 0, 3), [a, b]), [a, b])
  assert.deepEqual(shortlistPair([a, c, d], [b, a]), [c, a])
  assert.deepEqual(shortlistPair([a, c, d], [d, b]), [d, a])
  assert.deepEqual(shortlistPair(ids, [b, b]), [b, a])
  assert.deepEqual(chooseShortlistSide(ids, [a, b], 0, b), [b, a])
  assert.deepEqual(chooseShortlistSide(ids, [a, b], 1, f), [a, f])
  assert.deepEqual(chooseShortlistSide(ids, [e, c], 0, 'bad'), [e, c])
  for (const left of ids)
    for (const right of ids)
      if (left !== right) {
        const first = chooseShortlistSide(ids, [], 0, left)
        assert.deepEqual(chooseShortlistSide(ids, first, 1, right), [left, right])
      }
})
test('comparison plots the same eight scores, tag overlap and profile fit as the source images', () => {
  for (let j = 0; j < all.length; j += 2) {
    const left = all[j],
      right = all[j + 1]
    const { traits, shared } = compareShortlist(left, right)
    assert.deepEqual(
      shared,
      tags(left).filter((k) => tags(right).includes(k)),
    )
    assert.equal(new Set(traits.map((r) => r.i)).size, 8)
    traits.forEach((r, k) => {
      assert.equal(r.left, Math.round(left.v[r.i] * 100))
      assert.equal(r.right, Math.round(right.v[r.i] * 100))
      assert.equal(r.gap, Math.abs(r.left - r.right))
      if (k) assert.ok(r.gap <= traits[k - 1].gap)
    })
    assert.equal(shortlistMatch(left, right.v), match(left, right.v))
  }
  for (const v of [undefined, [0], new Array(8), Array(8).fill(NaN), Array(8).fill(-0.1)])
    assert.equal(shortlistMatch(all[0], v), null)
})
test('the dock disappears when empty and previews just the canonical selection', () => {
  const render = (p: typeof props) => renderToStaticMarkup(createElement(Shortlist, p))
  assert.equal(render({ ...props, ids: [] }), '')
  const html = render({ ...props, ids: ['invalid', ...ids, a] })
  assert.match(html, /打开灵感夹 · 6 \/ 6/)
  assert.equal(html.match(/<img /g)?.length, 6)
  assert.match(render({ ...props, zh: false }), /Open shortlist/)
})
test('the panel renders one or two previews, a comparable pair and all reorder controls in both languages', () => {
  const panel = (input: string[], zh = true, target?: number[]) =>
    renderToStaticMarkup(createElement(ShortlistPanel, { ...props, ids: input, zh, target }))
  assert.match(panel([]), /已清空/)
  const single = panel([a])
  assert.match(single, /再选一张/)
  assert.doesNotMatch(single, /左图 A|主要差异|DNA 匹配/)
  assert.equal(single.match(/aria-label="复制色值/g)?.length, 5)
  const full = panel([...ids], true, all[0].v)
  for (const text of [
    '存为灵感板',
    '去实验室',
    '整组分析',
    '左图 A',
    '右图 B',
    '主要差异',
    '全部 8 项',
    'DNA 匹配',
  ])
    assert.ok(full.includes(text))
  assert.equal(full.match(/class="sl-line"/g)?.length, 3)
  assert.equal(full.match(/aria-label="复制色值/g)?.length, 10)
  assert.equal(full.match(/title="移除作品/g)?.length, 6)
  assert.equal(full.match(/<option /g)?.length, 12)
  for (const photo of all.slice(0, 6)) assert.ok(full.includes('src="' + path(photo) + '"'))
  const en = panel([...ids], false)
  assert.match(en, /Left photo A/)
  assert.match(en, /Save as board/)
  assert.doesNotMatch(en, /DNA fit/)
})

test('a full shelf explains the limit and keeps removing a selection available', () => {
  const { ShelfButton } = require('../app/ui') as typeof import('../app/ui')
  function button(index: number, zh: boolean) {
    return renderToStaticMarkup(
      createElement(ShelfButton, { art: all[index], ids: [...ids], pick: noop, zh }),
    )
  }
  assert.match(button(6, true), /灵感夹已满/)
  assert.match(button(6, true), / disabled/)
  assert.match(button(6, false), /Shortlist full/)
  assert.doesNotMatch(button(0, true), / disabled/)
  assert.match(button(0, false), /Remove from shortlist/)
})
