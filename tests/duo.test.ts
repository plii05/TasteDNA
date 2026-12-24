import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, path, tags, categories, axes } from '../lib/gallery'
import { jointSelection, compareTastes, tasteCode } from '../lib/friends'
import { match } from '../lib/engine'
import { duoPicks, type DuoQuery } from '../lib/duo'
require.extensions['.css'] = () => {}
const { default: Friends } = require('../app/Friends') as typeof import('../app/Friends')
const { default: DuoExhibit } = require('../app/DuoExhibit') as typeof import('../app/DuoExhibit')
const { left, right } = compareTastes(
  [0.25, 0.2, 0.3, 0.3, 0.7, 0.5, 0.4, 0.6],
  [0.8, 0.2, 0.5, 0.4, 0.4, 0.9, 0.6, 0.4],
)
const core: DuoQuery = { left, right, focus: null, balance: 'both', domain: '' }
const noop = () => {}
const tools = { zh: true, saved: [], open: noop, toggle: noop }
const props = {
  tools,
  left,
  right,
  demo: true,
  hidden: [],
  muted: [],
  focus: null,
  clearFocus: noop,
  onCreate: noop,
  onExhibit: noop,
}
test('balanced view preserves original joint picks and swapping codes swaps the meaning of each mode', () => {
  assert.deepEqual(duoPicks(all, core, [], [], []).works, jointSelection(all, left, right, []))
  for (const focus of [null, 0, 1, 2, 3, 4, 5, 6, 7]) {
    for (const balance of ['both', 'you', 'peer'] as const) {
      const q = { ...core, focus, balance }
      const a = duoPicks(all, q, [], [], [])
      const b = duoPicks(
        all,
        {
          ...q,
          left: right,
          right: left,
          balance: balance === 'you' ? 'peer' : balance === 'peer' ? 'you' : 'both',
        },
        [],
        [],
        [],
      )
      assert.deepEqual(a, b)
      assert.equal(new Set(a.works.map((x) => x.id)).size, 6)
    }
  }
})
test('bias and selecting an axis affect ranking without changing the displayed eight-trait similarity', () => {
  const high = Array(8).fill(1),
    low = Array(8).fill(0)
  const items = [high, low, Array(8).fill(0.5)].map((v, i) => ({ ...all[i], v }))
  const q = { ...core, left: high, right: low }
  for (const [balance, i] of [
    ['you', 0],
    ['peer', 1],
    ['both', 2],
  ] as const)
    assert.equal(duoPicks(items, { ...q, balance }, [], [], []).works[0], items[i])
  const close = [
    { ...all[0], v: [0.5, 0, ...low.slice(2)] },
    { ...all[1], v: [0, 0.6, ...low.slice(2)] },
  ]
  const same = { ...core, left: low, right: low }
  assert.equal(duoPicks(close, same, [], [], []).works[0], close[0])
  assert.equal(duoPicks(close, { ...same, focus: 0 }, [], [], []).works[0], close[1])
  assert.ok(match(close[0], low) > match(close[1], low))
})
test('paging exhausts every visible work once while respecting domains, hidden works and muted tags', () => {
  for (const [i, domain] of categories.entries()) {
    const sample = all.filter((a) => a.cat === domain)
    const hidden = [sample[0].id]
    const muted = [tags(sample[1])[0]]
    const expected = sample.filter((a) => !hidden.includes(a.id) && !tags(a).includes(muted[0]))
    const seen: string[] = []
    const q = { ...core, domain, focus: i, balance: i % 2 ? ('peer' as const) : ('both' as const) }
    while (seen.length < expected.length) {
      const { works, remaining } = duoPicks(all, q, hidden, muted, seen)
      assert.equal(remaining, expected.length - seen.length)
      assert.equal(works.length, Math.min(6, remaining))
      seen.push(...works.map((a) => a.id))
    }
    assert.deepEqual(new Set(seen), new Set(expected.map((a) => a.id)))
    assert.deepEqual(duoPicks(all, q, hidden, muted, seen), { works: [], remaining: 0 })
  }
})
test('invite and example are distinct and the gallery never embeds a guest code in export titles or markup', () => {
  const invite = tasteCode(right)
  const hidden = [jointSelection(all, left, right, [])[0].id]
  for (const zh of [true, false]) {
    const html = renderToStaticMarkup(
      createElement(Friends, {
        ...props,
        tools: { ...tools, zh },
        invite,
        hidden,
        target: left,
        onBack: noop,
      }),
    )
    assert.ok(!html.includes(invite))
    assert.ok(!html.includes(zh ? '示例档案' : 'Example profile'))
    assert.equal((html.match(/class="fr-row"/g) || []).length, 8)
    assert.equal((html.match(/class="duo-art"/g) || []).length, 6)
    for (const text of zh
      ? ['偏向好友', '制作双人画册', '存板时计入我的偏好']
      : ['Friend first', 'Make a book', 'Include this board in my taste'])
      assert.ok(html.includes(text))
    assert.ok(!html.includes('checked=""'))
    assert.ok(!html.includes(path(all.find((a) => a.id === hidden[0])!)))
    const demo = renderToStaticMarkup(
      createElement(DuoExhibit, { ...props, tools: { ...tools, zh }, focus: 3 }),
    )
    assert.ok(demo.includes(zh ? '偏向示例' : 'Example first'))
    assert.ok(demo.includes(axes(zh)[3].join(' / ')))
    assert.equal((demo.match(/class="duo-detail"/g) || []).length, 6)
  }
})
test('no visible work gives an actionable message and removes both save actions', () => {
  const html = renderToStaticMarkup(
    createElement(DuoExhibit, { ...props, hidden: all.map((x) => x.id) }),
  )
  assert.ok(html.includes('调整隐藏设置'))
  assert.ok(!html.includes('制作双人画册'))
  assert.ok(!html.includes('创建双人灵感板'))
})
