import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { blankAtlas, markVisit, readAtlas, resumeRoute } from '../lib/atlasMemory'
import { all, category, workTitle } from '../lib/gallery'
import { exploreRoute } from '../lib/atlasJourney'
import { islandOf, islandTitle } from '../lib/islands'
import captions from '../lib/stockCaptions.json'
require.extensions['.css'] = () => {}
const Atlas = (require('../app/Atlas') as typeof import('../app/Atlas')).default
const noop = () => {}
const render = (zh: boolean, items = all, memory = blankAtlas(), likes: string[] = []) =>
  renderToStaticMarkup(
    createElement(Atlas, {
      items,
      likes,
      seen: [],
      tools: { zh, open: noop, toggle: noop, saved: [] },
      memory,
      local: true,
      update: noop,
      browse: noop,
      classic: noop,
      save: noop,
    }),
  )
test('Every work in both languages has a caption beyond its category, preserving public credits', () => {
  assert.equal(Object.keys(captions).length, 256)
  for (const art of all) {
    for (const zh of [false, true]) {
      assert.notEqual(workTitle(art, zh), category(art.cat, zh), art.id)
      assert.ok(workTitle(art, zh).trim())
    }
  }
})
test('Atlas history rejects non-catalogue keys, malformed snapshots and oversized routes', () => {
  for (const raw of ['null', 'not-json', '[', ' '.repeat(65001), null])
    assert.deepEqual(readAtlas(raw), blankAtlas())
  const a = all[0].id
  const m = readAtlas(
    JSON.stringify({
      seed: '__proto__',
      visits: [a, null, 42, a, 'file://a', 'private', 'constructor'],
      route: all.slice(0, 5).map((x) => x.id),
      variant: -2,
    }),
  )
  assert.deepEqual(m.visits, [a])
  assert.equal(m.seed, undefined)
  assert.deepEqual(m.route, [])
  assert.equal(markVisit(m, 'secret'), m)
  assert.equal(markVisit(m, a), m)
  assert.equal(m.variant, 0)
})
test('An active route survives refresh and drops removed works, without rewriting memory', () => {
  const a = all[0]
  const stops = exploreRoute(all, [], [], a, 0)
  const route = stops.map((x) => x.id)
  const old = markVisit({ ...blankAtlas(), route, seed: a.id }, route[1])
  const stored = readAtlas(JSON.stringify(old))
  assert.deepEqual(stored, old)
  assert.deepEqual(resumeRoute(stored, all).route, stops)
  const eligible = stops.slice(1)
  assert.deepEqual(resumeRoute(stored, eligible), { route: eligible, seed: undefined })
  assert.deepEqual(stored.route, route)
  const html = render(true, eligible, stored)
  assert.doesNotMatch(html, new RegExp('art/' + stops[0].id + '\\.webp|art/' + a.id + '\\.webp'))
  assert.match(html, /1 \/ 3 已探索/)
})
for (const zh of [true, false]) {
  test('Region overview and fresh itinerary never invent personal activity ' + zh, () => {
    const html = render(zh)
    assert.equal((html.match(/class="am-pin"/g) ?? []).length, 8)
    assert.equal((html.match(/class="am-stop"/g) ?? []).length, 4)
    assert.match(html, /0 \/ 4/)
    assert.doesNotMatch(html, /NaN|Infinity|data:image|undefined/)
    assert.ok(html.includes(zh ? '审美探索地图' : 'Taste atlas'))
    assert.equal((html.match(/data-new="true"/g) ?? []).length, 8)
    const item = all[0]
    const personal = render(zh, all, blankAtlas(), [item.id])
    assert.ok(
      personal.includes('<h2 aria-live="polite">' + islandTitle(islandOf(item), zh) + '</h2>'),
    )
  })
  test('Empty and single-item map exclusions do not reveal hidden works ' + zh, () => {
    assert.doesNotMatch(render(zh, []), /art\/|am-stop|am-postcard/)
    const selected = all[0]
    const html = render(zh, [selected], blankAtlas(), [selected.id])
    assert.doesNotMatch(html, /class="am-stop"|导出路线卡|Export route/)
    assert.deepEqual(
      [...new Set(Array.from(html.matchAll(/src="art\/(.*?)\.webp"/g), (x) => x[1]))],
      [selected.id],
    )
  })
}
