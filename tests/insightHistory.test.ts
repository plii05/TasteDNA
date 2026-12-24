import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  adjacentPeriods,
  historySummary,
  dateSelection,
  manualSelection,
  importPeriods,
  assign,
  alternating,
} from '../lib/insightHistory'
import { samplePhotos } from '../lib/photoShelf'
import type { PersonalPhoto } from '../lib/photoTypes'

require.extensions['.css'] = () => {}
const { default: InsightHistory } =
  require('../app/InsightHistory') as typeof import('../app/InsightHistory')
const samples = samplePhotos((ids) => ids)
const at = (year: number, month: number, day: number, hour = 0, minute = 0) =>
  new Date(year, month - 1, day, hour, minute).getTime()
const photo = (index: number, when: number): PersonalPhoto => ({
  ...samples[index],
  id: 'local-' + index,
  at: when,
})
const render = (photos: PersonalPhoto[], guest = false, zh = true) =>
  renderToStaticMarkup(createElement(InsightHistory, { photos, guest, zh, study: () => {} }))

test('local dates merge imports on one day and preserve calendar boundaries across months and years', () => {
  const rows = [
    photo(0, at(2026, 1, 1, 0, 1)),
    photo(1, at(2025, 12, 31, 23, 59)),
    photo(2, at(2026, 1, 1, 23, 59)),
    photo(3, at(2026, 1, 7)),
  ]
  const before = structuredClone(rows)
  assert.deepEqual(historySummary(rows), {
    first: '2025-12-31',
    last: '2026-01-07',
    days: 3,
    months: 2,
  })
  const daily = importPeriods(rows, 'day')
  assert.deepEqual(
    daily.map((r) => r.key),
    ['2025-12-31', '2026-01-01', '2026-01-07'],
  )
  assert.deepEqual(daily[1].photos, [rows[0], rows[2]])
  const monthly = importPeriods(rows, 'month')
  assert.deepEqual(
    monthly.map((r) => r.key),
    ['2025-12', '2026-01'],
  )
  assert.deepEqual(monthly[1].photos, [rows[0], rows[2], rows[3]])
  assert.deepEqual(rows, before)
})

test('samples and missing dates cannot manufacture a history', () => {
  const invalid = [
    ...samples,
    { ...samples[0], at: at(2026, 1, 1) },
    photo(1, 0),
    photo(2, NaN),
    photo(3, -1),
    photo(4, Infinity),
    photo(5, Number.MAX_SAFE_INTEGER),
  ]
  assert.deepEqual(historySummary(invalid), { days: 0, months: 0, first: '', last: '' })
  assert.equal(dateSelection(importPeriods(invalid, 'day')), null)
  const one = [...invalid, photo(6, at(2024, 2, 29))]
  assert.deepEqual(historySummary(one), {
    days: 1,
    months: 1,
    first: '2024-02-29',
    last: '2024-02-29',
  })
  assert.equal(dateSelection(importPeriods(one, 'day')), null)
})

test('earlier and later periods can be non-adjacent, never overlap and drop old selections after filtering', () => {
  const rows = [1, 2, 4, 9, 11].map((month, i) => photo(i, at(2026, month, 7)))
  const buckets = importPeriods(rows, 'month')
  const span = dateSelection(buckets)
  assert.deepEqual(span, {
    a: '2026-01',
    b: '2026-11',
    first: [rows[0]],
    second: [rows[4]],
    manual: false,
  })
  const inside = dateSelection(buckets, '2026-02', '2026-09')
  assert.deepEqual(inside, {
    a: '2026-02',
    b: '2026-09',
    first: [rows[1]],
    second: [rows[3]],
    manual: false,
  })
  assert.equal(dateSelection(buckets, '2026-09', '2026-04')!.b, '2026-11')
  assert.equal(dateSelection(buckets, '2026-04', '2026-04')!.b, '2026-11')
  assert.deepEqual(
    dateSelection(importPeriods([rows[0], rows[4]], 'month'), inside!.a, inside!.b),
    span,
  )
})

test('manual grouping can move or remove photos without altering records or counting the same photo twice', () => {
  const previous = structuredClone(samples)
  const alternatingGroups = alternating(samples)
  const move = assign(alternatingGroups, samples[0].id, 'B')
  const cleared = assign(move, samples[2].id, 'A')
  const result = manualSelection(samples, cleared)
  assert.equal(alternatingGroups.get(samples[0].id), 'A')
  assert.equal(result.manual, true)
  assert.equal(result.a, 'A')
  assert.equal(result.b, 'B')
  assert.ok(result.second.includes(samples[0]))
  assert.ok(!result.first.some((p) => result.second.includes(p)))
  assert.ok(![...result.first, ...result.second].includes(samples[2]))
  assert.equal(result.first.length + result.second.length, samples.length - 1)
  assert.deepEqual(manualSelection(samples.slice(0, 2), cleared).first, [])
  assert.deepEqual(samples, previous)
})

test('date view offers two ordered selectors, real counts, palette and the five visual measures', () => {
  const rows = [
    photo(0, at(2025, 12, 31)),
    photo(1, at(2026, 4, 7)),
    photo(2, at(2026, 4, 8)),
    photo(3, 0),
  ]
  const html = render(rows)
  assert.match(html, /按月/)
  assert.match(html, /按日/)
  assert.match(html, /按本地导入日期/)
  assert.match(html, /1 张缺少有效日期/)
  assert.match(html, /2025\.12/)
  assert.match(html, /2026\.04/)
  assert.equal(html.match(/<select /g)?.length, 2)
  assert.equal(html.match(/<tr data-high=/g)?.length, 5)
  assert.match(html, /B − A/)
  assert.match(html, /明暗对称/)
  assert.match(html, /主色/)
  assert.doesNotMatch(html, /1970/)
  const daily = render(rows.slice(1, 3), false, false)
  assert.match(daily, /Daily/)
  assert.match(daily, /2026\.04\.08/)
  assert.doesNotMatch(daily, /Monthly/)
})

test('same-day photographs and guest samples support comparison without implying chronological change', () => {
  const rows = [photo(0, at(2025, 1, 1)), photo(1, at(2025, 1, 1, 4))]
  const same = render(rows)
  assert.match(same, /只有一个导入日/)
  assert.match(same, /调整分组/)
  assert.match(same, /不代表时间先后/)
  assert.doesNotMatch(same, /<select /)
  const guest = render(samples, true, false)
  assert.match(guest, /Samples have no import dates/)
  assert.match(guest, /Edit groups/)
  assert.match(guest, /Brightness/)
  assert.doesNotMatch(guest, /1970|<select /)
  assert.doesNotMatch(render([rows[0]]), /<table |<select /)
  assert.doesNotMatch(render([]), /NaN|Infinity|<table /)
})

test('the palette timeline uses every populated period and pairs a click with a valid neighbor', () => {
  const rows = [11, 1, 2, 6].map((month, i) => photo(i, at(2026, month, 8)))
  const months = importPeriods(rows, 'month')
  assert.deepEqual(adjacentPeriods(months, '2026-01'), { a: '2026-01', b: '2026-02' })
  assert.deepEqual(adjacentPeriods(months, '2026-06'), { a: '2026-02', b: '2026-06' })
  assert.deepEqual(adjacentPeriods(months, '2026-11'), { a: '2026-06', b: '2026-11' })
  assert.equal(adjacentPeriods(months, '2026-05'), null)
  assert.equal(adjacentPeriods(months.slice(0, 1), '2026-01'), null)
  const html = render(rows)
  assert.match(html, /4 个月的配色/)
  assert.equal(html.match(/class="ih21-swatches"/g)?.length, 6)
  assert.doesNotMatch(html, /2026\.05/)
  assert.doesNotMatch(render(rows.slice(0, 2)), /ih21-chronicle/)
  assert.doesNotMatch(render(rows, true), /ih21-chronicle/)
})
