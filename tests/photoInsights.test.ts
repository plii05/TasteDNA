import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { samplePhotos } from '../lib/photoShelf'
import {
  coverIds,
  scoped,
  summaryData,
  insightText,
  lightPattern,
  focusSummary,
  toneName,
} from '../lib/photoInsights'
import { signals, shares, visualAxes } from '../lib/insightSignals'
import { spaceIndex } from '../lib/space'
import {
  dateSelection,
  importPeriods,
  manualSelection,
  alternating,
  type HistorySelection,
} from '../lib/insightHistory'
import type { PersonalPhoto } from '../lib/photoTypes'

require.extensions['.css'] = () => {}
const { default: PhotoInsights } =
  require('../app/PhotoInsights') as typeof import('../app/PhotoInsights')
const demo = samplePhotos((ids) => ids)
const photos = demo.map((p, i) => ({
  ...p,
  id: 'local-test-' + i,
  src: 'data:image/jpeg;base64,PrivateTest',
  label: 'Private name ' + i,
  album: i < 7 ? 'Secret' : 'Other album',
  at: new Date(2026, 9 + Math.floor(i / 4), 1 + (i % 4), 12).getTime(),
  favorite: !!(i % 2),
}))
const index = spaceIndex({
  boards: [],
  opened: [],
  votes: [{ a: 'n61032', b: 'n61021', choice: 'both' }],
  hidden: [],
  muted: [],
  shortlist: [],
})
const active = signals(photos)
const periods = importPeriods(photos, 'month')
const pair = dateSelection(periods, '2026-10', '2026-12')!
const output = (period: HistorySelection | null, zh = true, items: PersonalPhoto[] = photos) =>
  summaryData(items, signals(items), zh, false, 'album', 'selected', index.groups.selected, period)
const privateWords = /Private|Secret|local-test-|Other album|data:image|\/art\/|#folio|NaN|Infinity/
test('Scope is bounded to the current library even with a stale or repeated selection', () => {
  assert.equal(scoped(photos, 'all', [], '').length, 12)
  assert.equal(scoped(photos, 'likes', [], '').length, 6)
  assert.equal(scoped(photos, 'album', [], 'Secret').length, 7)
  assert.deepEqual(scoped(photos, 'album', [], ''), [])
  const picked = scoped(
    photos,
    'picked',
    [photos[2].id, photos[2].id, 'local-missing', demo[0].id],
    '',
  )
  assert.deepEqual(picked, [photos[2]])
  assert.deepEqual(scoped(photos, 'picked', [], ''), [])
})
test('Every cover image contributes to its swatch, with distinct photos where possible', () => {
  const ids = coverIds(active.palette)
  assert.equal(new Set(ids).size, 5)
  ids.forEach((id, i) => assert.ok(active.palette[i].ids.includes(id)))
  const candidates = [['a', 'b'], ['a'], ['b', 'c']].map((ids) => ({
    ids,
    share: 1 / 3,
    hex: '#aaaaaa',
  }))
  assert.deepEqual(coverIds(candidates), ['b', 'a', 'c'])
  const single = signals([photos[0]])
  assert.deepEqual([...new Set(coverIds(single.palette))], [photos[0].id])
})
test('Composition uses relative light and distinguishes ties without imaginary subjects', () => {
  assert.match(lightPattern(Array(16).fill(0), true), /均匀/)
  assert.match(
    lightPattern(
      Array.from({ length: 16 }, (_, i) => (i % 4 === 3 ? 0.1 : 0)),
      false,
    ),
    /right/,
  )
  assert.match(
    lightPattern(
      Array.from({ length: 16 }, (_, i) => (i < 4 ? 0.1 : 0)),
      true,
    ),
    /上方/,
  )
  assert.match(
    lightPattern(
      Array.from({ length: 16 }, (_, i) => ([5, 6, 9, 10].includes(i) ? 0.15 : 0)),
      false,
    ),
    /center/,
  )
  assert.match(
    focusSummary({ ...active, formats: { portrait: ['a'], landscape: ['b'], square: [] } }, true),
    /并列/,
  )
  assert.equal(toneName('#000000', false), 'Ink black')
  assert.equal(toneName('#999ea5', true), '蓝灰')
})
test('Monthly export and page agree on colors, percentages, means, signs, dates and group size', () => {
  for (const zh of [true, false]) {
    const report = output(pair, zh),
      text = insightText(report)
    assert.equal(report.count, 12)
    assert.deepEqual(report.formats, [7, 5, 0])
    assert.equal(report.days, 12)
    assert.deepEqual(
      report.colors.map((c) => c.share),
      shares(active.palette),
    )
    assert.equal(
      report.colors.reduce((s, c) => s + c.share, 0),
      100,
    )
    assert.equal(report.target.count, 2)
    assert.ok(text.includes('2026-10 (4) | 2026-12 (4)'))
    assert.ok(text.includes('7 (58%)') && text.includes('5 (42%)'))
    assert.deepEqual(report.history?.first, visualAxes(pair.first.map((p) => p.visual)))
    assert.deepEqual(report.history?.second, visualAxes(pair.second.map((p) => p.visual)))
    for (const p of [pair.first, pair.second])
      for (const color of signals(p).palette) assert.ok(text.includes(color.hex.toUpperCase()))
    report.axes.forEach((a, i) => {
      const b = report.target.axes[i]
      assert.ok(text.includes('| ' + a + ' | ' + b + ' | ' + (a > b ? '+' : '') + (a - b) + ' |'))
    })
    assert.doesNotMatch(JSON.stringify(report) + text, privateWords)
  }
})
test('Excluded photos, overlapping groups, malformed dates or empty groups cannot leak into export', () => {
  const bad = [
    { ...pair, first: [] },
    { ...pair, second: pair.first },
    { ...pair, a: 'Private name' },
  ]
  for (const p of bad) assert.equal(output(p).history, null)
  assert.equal(output(pair, true, photos.slice(3)).history, null)
  const manual = manualSelection(photos, alternating(photos))
  const report = output({ ...manual, a: 'Private', b: 'Secret' })
  assert.equal(report.history?.a, 'A')
  assert.equal(report.history?.b, 'B')
  assert.doesNotMatch(insightText(report), privateWords)
})
test('Guest report never invents dates or test scores. One photo can still export its own features', () => {
  const guest = summaryData(demo, signals(demo), false, true, 'all', 'selected', [], null)
  assert.equal(guest.days, 0)
  assert.equal(guest.target.count, 0)
  assert.deepEqual(guest.target.axes, [])
  assert.match(insightText(guest), /Public sample report/)
  assert.doesNotMatch(insightText(guest), /import day|2026-|NaN|Infinity/)
  const one = output(null, false, photos.slice(0, 1))
  assert.match(insightText(one), /1 photo · 1 import day/)
  assert.equal(one.history, null)
})
for (const zh of [true, false])
  test(
    'Report SSR displays only selected photos, no gallery or personal URL in export links ' +
      (zh ? 'zh' : 'en'),
    () => {
      const noop = () => {}
      const html = renderToStaticMarkup(
        createElement(PhotoInsights, {
          photos,
          zh,
          selected: [photos[2].id],
          index,
          guest: false,
          test: noop,
          library: noop,
          upload: noop,
          editable: true,
          hasOwn: true,
          study: noop,
          color: noop,
          mix: noop,
        }),
      )
      assert.match(html, zh ? /个人审美洞察/ : /Photo insights/)
      assert.ok(html.includes('Private name 2'))
      assert.ok(!html.includes('Private name 1'))
      assert.match(html, zh ? /照片较少/ : /small selection/)
      assert.doesNotMatch(html, /href=.*(?:#folio|data:image)|NaN|Infinity/)
    },
  )
