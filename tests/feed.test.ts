import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { byId } from '../lib/gallery'
import type { Entry } from '../lib/archive'

// This test runs in an isolated Node process. Ignore styles imported by the page components.
require.extensions['.css'] = () => {}
const { Feed } = require('../app/Browse') as typeof import('../app/Browse')

const picks = ['p1029', 'p4309', 'p4287', 'a7345', 'a4573', 'a4319'].map((id) => byId[id])
function render(n: number, history: Entry[], zh = true) {
  const positive = picks.slice(0, n)
  return renderToStaticMarkup(
    createElement(Feed, {
      tools: { zh, saved: [], toggle() {}, open() {} },
      history,
      positive,
      target: positive[0].v,
      hidden: [],
      muted: [],
      seen: [],
      manage() {},
      apply() {},
    }),
  )
}
test('recommendation controls only offer choices supported by the gallery and dated snapshots', () => {
  const entry: Entry = {
    at: Date.UTC(2024, 0, 1),
    kind: 'test',
    target: picks[0].v,
    ids: [picks[0].id],
    cats: ['photo'],
    effective: 15,
  }
  const records = [entry, { ...entry, at: Date.UTC(2024, 1, 1), target: picks[3].v }]
  assert.doesNotMatch(render(3, [entry]), /推荐依据/)
  const cn = render(6, records)
  assert.match(cn, /推荐依据/)
  assert.match(cn, /快速挑选/)
  assert.match(cn, /完整画像/)
  assert.match(cn, /近期偏好/)
  assert.match(cn, /海岸/)
  assert.match(cn, /几何/)
  assert.doesNotMatch(render(6, []), /近期偏好/)
  const en = render(3, records, false)
  assert.match(en, /Recent taste/)
  assert.match(en, /Full profile/)
})

test('full-profile feed follows the fusion ranking, keeps view controls and exposes only eligible reasons', () => {
  const { rankV3 } = require('../lib/rankV3') as typeof import('../lib/rankV3')
  const { all, workTitle } = require('../lib/gallery') as typeof import('../lib/gallery')
  const positive = picks.slice(0, 3),
    target = positive[0].v
  const recentIds = [picks[3].id],
    hidden = [picks[4].id],
    seen = [picks[5].id]
  const result = rankV3({
    pool: all,
    positive,
    target,
    recentIds,
    exclude: [...hidden, ...seen],
    diversity: 0.35,
  })
  for (const zh of [true, false]) {
    const html = renderToStaticMarkup(
      createElement(Feed, {
        tools: { zh, saved: [], toggle() {}, open() {} },
        positive,
        target,
        history: [],
        recentIds,
        muted: [],
        hidden,
        seen,
        manage() {},
        apply() {},
      }),
    )
    const names = [...html.matchAll(/aria-label="(?:为什么推荐|Why this pick) · ([^"]+)"/g)]
    assert.equal(names.length, result.items.length)
    assert.equal(
      names[0][1],
      workTitle(result.items[0], zh).replaceAll('&', '&amp;').replaceAll("'", '&#x27;'),
    )
    assert.ok(html.includes(zh ? '偏重近期' : 'Recent first'))
    assert.ok(html.includes(zh ? '仅长期' : 'Long term'))
    assert.ok(html.includes((100 * result.weights.recent).toFixed(1) + '%'))
    assert.doesNotMatch(html, /data-pulse-id|纳入新浏览|Apply new views/)
  }
})
