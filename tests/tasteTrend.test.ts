import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Entry } from '../lib/archive'
import { all, path } from '../lib/gallery'
import { sameLocalDate, tasteTrend, trendSummary, trendText } from '../lib/tasteTrend'

require.extensions['.css'] = () => {}
const { default: History } = require('../app/History') as typeof import('../app/History')
const { default: TasteTrend } = require('../app/TasteTrend') as typeof import('../app/TasteTrend')
const [one, two, three, four] = all.map((a) => a.id)
const date = (day: number, hour = 12) => new Date(2024, 2, day, hour, 0).getTime()
const entry = (day: number, value: number = 0.5, ids: string[] = [one], hour = 12): Entry => ({
  at: date(day, hour),
  kind: 'test',
  target: [0.5, value, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
  effective: 16,
  ids,
  cats: ['photo', 'design'],
})
const undated: Entry = { ...entry(1), at: null, kind: 'previous' }
const manual: Entry = { ...entry(1, 0.8, [one, three], 23), kind: 'manual' }
const later = entry(3, 0.1, [one, three, four])

test('daily snapshots use local dates, latest time and save-order tie breaks without changing history', () => {
  const history = [
    later,
    entry(1, 0.4, [one, two], 8),
    manual,
    entry(1, 0.3, [three], 11),
    entry(2, 0.85),
    entry(2, 0.7),
  ]
  const before = structuredClone(history)
  const trend = tasteTrend(history, date(5))
  assert.deepEqual(
    trend.days.map((d) => d.index),
    [2, 5, 0],
  )
  assert.deepEqual(
    trend.days.map((d) => d.count),
    [3, 2, 1],
  )
  assert.deepEqual(trend.traits[0].values, [80, 70, 10])
  assert.equal(trend.edits, 3)
  assert.deepEqual(history, before)
  assert.ok(sameLocalDate(history[1], manual))
  assert.ok(!sameLocalDate(manual, entry(2, 0.3, [one], 0)))
  assert.ok(!sameLocalDate(undated, undated))
})
test('undated, invalid and future snapshots cannot become dated evidence or a fake day-to-day shift', () => {
  const history = [undated, { ...entry(12), at: NaN }, entry(1), manual, later]
  const data = tasteTrend(history, date(2))
  assert.equal(data.skipped, 3)
  assert.equal(data.edits, 1)
  assert.equal(data.days.length, 1)
  assert.deepEqual(data.traits, [])
  assert.deepEqual(data.common, [])
  assert.deepEqual(data.newIds, [])
  assert.match(trendSummary(history, true, date(2)), /不同日期/)
  assert.match(trendSummary([], false), /two different dates/)
  assert.equal(tasteTrend(history, NaN).days.length, 0)
})
test('calendar windows include their last date even if it is not today, and handle daylight saving boundaries', () => {
  const rows = [entry(-59), entry(-58), entry(1), entry(2), entry(31, 0.5, [one], 23)]
  const days = (span: 0 | 30 | 90) => tasteTrend(rows, date(500), span).days.map((d) => d.index)
  assert.deepEqual(days(0), [0, 1, 2, 3, 4])
  assert.deepEqual(days(90), [1, 2, 3, 4])
  assert.deepEqual(days(30), [3, 4])
  const narrow = tasteTrend([entry(1), entry(31)], date(90), 30)
  assert.equal(narrow.totalDays, 2)
  assert.match(trendText(narrow, true), /更长的范围/)
})
test('the largest change uses rounded endpoints while intermediate highs and lows stay visible', () => {
  const first = entry(1, 0.094)
  const middle = entry(2, 0.92)
  const last = entry(3, 0.105)
  last.target[0] = 0.51
  const data = tasteTrend([first, middle, last], date(4))
  assert.equal(data.traits.length, 8)
  assert.deepEqual(data.traits[0], {
    index: 1,
    start: 9,
    end: 11,
    delta: 2,
    values: [9, 92, 11],
    max: 92,
    min: 9,
    spread: 83,
  })
  assert.match(trendText(data, true), /暖色.*2 点/)
  assert.match(trendText(data, false), /2 points toward warm/)
  assert.match(trendSummary([first, middle, entry(3, 0.094)], false), /match/)
})
test('scope changes on intermediate days count, order does not, and retained works require daily presence', () => {
  const mid = entry(2, 0.3, [one, one, two])
  mid.cats.reverse()
  const history = [manual, mid, later]
  const original = tasteTrend(history, date(4))
  assert.equal(original.scopesDiffer, false)
  assert.deepEqual(original.common, [one])
  assert.deepEqual(original.newIds, [four])
  mid.cats = ['design']
  assert.equal(tasteTrend(history, date(4)).scopesDiffer, true)
  assert.match(trendSummary(history, true, date(4)), /测试领域/)
})
function render(history: Entry[], zh: boolean, chartOnly = false) {
  const noop = () => assert.fail('render does not change preferences')
  const tools = { zh, open: noop, toggle: noop, saved: [] }
  return renderToStaticMarkup(
    chartOnly
      ? createElement(TasteTrend, { history, tools, compare: noop })
      : createElement(History, {
          tools,
          history,
          canSave: false,
          hasProfile: true,
          save: noop,
          remove: noop,
          retake: noop,
          resume: false,
          onBack: noop,
          explore: noop,
        }),
  )
}
test('history presents eight selectable series, a keyboard-accessible day control and work evidence in both languages', () => {
  for (const zh of [true, false]) {
    const markup = render([entry(1), manual, entry(2), later, undated], zh)
    assert.equal(markup.match(/<polyline/g)?.length, 9)
    assert.match(markup, /type="range"/)
    assert.match(markup, /max="2"/)
    assert.ok(markup.includes(zh ? '选择记录日' : 'Choose a recorded day'))
    assert.ok(markup.includes(zh ? '年度回顾' : 'Year in color'))
    assert.ok(markup.includes(zh ? '旧版分数' : 'Earlier scores'))
    assert.ok(markup.includes(zh ? '较早的 1 条' : 'same-day records omitted · 1'))
    assert.ok(markup.includes(zh ? '日期未知' : 'Missing, invalid or future dates'))
    assert.ok(markup.includes(path(all[0])))
    assert.ok(markup.includes(path(all[3])))
    assert.ok(!markup.includes(path(all[2])))
  }
})
test('same-day edits and unknown dates keep original record comparison without implying a trend', () => {
  assert.match(render([entry(1), manual], true), /同一天/)
  assert.match(render([undated, manual], false), /missing date/)
  const empty = render([entry(1), manual], true, true)
  assert.match(empty, /对比最近两条记录/)
  assert.doesNotMatch(empty, /type="range"|<polyline/)
  assert.match(render([entry(1), later], true), /只有两个记录日/)
})

test('an intermediate excursion is visible even when rounded endpoints agree across all axes', () => {
  const rows = [entry(1), entry(2, 0.97), entry(3)]
  const data = tasteTrend(rows, date(4))
  assert.equal(data.traits[0].index, 1)
  assert.equal(data.traits[0].delta, 0)
  assert.equal(data.traits[0].spread, 47)
  assert.match(trendSummary(rows, true), /相同。期间.*最低 50 点，最高 97 点/)
  assert.match(trendSummary(rows, false), /widest range was 50–97/)
  assert.doesNotMatch(trendSummary([entry(1), entry(2)], false), /widest range/)
})
