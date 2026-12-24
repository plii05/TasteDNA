import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, path } from '../lib/gallery'
import { spaceIndex } from '../lib/space'
import { arrange, startStory } from '../lib/exhibit'
import IdeasNav from '../app/IdeasNav'
require.extensions['.css'] = () => {}
const { default: Calendar } = require('../app/Calendar') as typeof import('../app/Calendar')
const { default: Exhibit } = require('../app/Exhibit') as typeof import('../app/Exhibit')

const noop = () => {}
const now = new Date(2026, 11, 22, 12).getTime()
const selected = '2026-12-22'
const entry = { day: selected, id: all[0].id, note: '潮水 <evening> & 风' }
const input = (zh = true, hidden: string[] = []) => ({
  tools: { zh, saved: [], toggle: noop, open: noop },
  index: spaceIndex({ boards: [], shortlist: [], opened: [], votes: [], hidden, muted: [] }),
  positive: [],
  target: Array(8).fill(0.5),
  hidden,
  muted: [],
  portfolio: noop,
})
function calendar(zh = true, hidden: string[] = [], entries: (typeof entry)[] = [], date = '') {
  return renderToStaticMarkup(
    createElement(Calendar, {
      ...input(zh, hidden),
      now,
      entries,
      save: noop,
      transfer: noop,
      curate: noop,
      select: noop,
      selected: date,
    }),
  )
}
test('bilingual idea navigation has one current page and daily suggestions do not imply a saved visit', () => {
  const html = calendar(false)
  assert.match(html, /Inspiration calendar/)
  assert.match(html, /Save day/)
  assert.doesNotMatch(html, /Edit entry/)
  assert.equal(html.match(/aria-current="date"/g)?.length, 1)
  assert.equal(html.match(/aria-pressed="true"/g)?.length, 1)
  const nav = renderToStaticMarkup(
    createElement(IdeasNav, { zh: true, page: 'translate', visit: noop }),
  )
  assert.equal(nav.match(/aria-current/g)?.length, 1)
  assert.match(nav, /aria-current="page">风格迁移/)
  for (const label of ['灵感日历', '审美变化', '智能策展']) assert.ok(nav.includes(label))
})
test('restored daily notes render only for the selected visible work and remain plain text', () => {
  const html = calendar(true, [], [entry])
  assert.match(html, /编辑记录/)
  assert.match(html, /潮水 &lt;evening&gt; &amp; 风/)
  const dayBefore = calendar(true, [], [entry], '2026-12-21')
  assert.doesNotMatch(dayBefore, /潮水 &lt;evening/)
  const hidden = calendar(true, [entry.id], [entry])
  assert.match(hidden, /这天记录的图片已被隐藏/)
  assert.doesNotMatch(hidden, /evening|编辑记录/)
  assert.ok(!hidden.includes(path(all[0])))
})
test('empty calendar never offers to save a nonexistent work', () => {
  const empty = calendar(
    false,
    all.map((a) => a.id),
  )
  assert.match(empty, /No work available/)
  assert.doesNotMatch(empty, /Save day|Pick a work|<img/)
})
test('returning to curation retains the last arrangement but never reopens a newly hidden work', () => {
  const initial = startStory(input(), [entry.id])
  const next = arrange(input(), { ...initial, arc: 'warmth', length: 18 })
  const render = (hidden: string[]) =>
    renderToStaticMarkup(
      createElement(Exhibit, { ...input(true, hidden), seeds: [], remembered: [initial, next] }),
    )
  const html = render([])
  assert.match(html, /颜色的温度/)
  assert.ok(html.includes(path(all[0])))
  assert.ok(!render([entry.id]).includes(path(all[0])))
})
