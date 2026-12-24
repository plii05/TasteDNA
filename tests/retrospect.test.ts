import test from 'node:test'
import assert from 'node:assert/strict'
import { all, style } from '../lib/gallery'
import { boardColors } from '../lib/poster'
import { type Entry } from '../lib/archive'
import { commonStyles, monthName, retrospect, shiftText } from '../lib/retrospect'

const id = all.map((a) => a.id)
const date = (year: number, month: number, day = 1) => new Date(year, month - 1, day).getTime()
const cool = [0.2, 0.5, 0.7, 0.1, 0.6, 0.6, 0.4, 0.2],
  hot = [0.9, 0.6, 0.6, 0.7, 0.4, 0.6, 0.5, 0.9]
function snapshot(at: number | null, target = cool, ids = id.slice(0, 3)): Entry {
  return {
    at,
    target,
    ids,
    kind: at === null ? 'previous' : 'test',
    effective: 17,
    cats: ['photo', 'fashion'],
  }
}

test('year review never assigns a date to legacy entries or fills in missing months', () => {
  assert.deepEqual(retrospect([]), { years: [], unknown: 0 })
  assert.deepEqual(retrospect([snapshot(null)]), { years: [], unknown: 1 })
  const { years, unknown } = retrospect([snapshot(null), snapshot(date(2025, 9))])
  assert.equal(unknown, 1)
  assert.equal(years.length, 1)
  const year = years[0]
  assert.equal(year.coverage, 1)
  assert.equal(year.count, 1)
  assert.equal(year.months.length, 12)
  assert.equal(year.months.filter((x) => x === null).length, 11)
  assert.equal(year.months[8]?.count, 1)
  assert.equal(year.changes.length, 0)
  assert.match(shiftText(year, true), /需要两个不同时间/)
  assert.equal(monthName(8, true), '9 月')
  assert.equal(monthName(8, false), 'Sep')
})

test('local midnight splits years, independent of storage order and UTC date', () => {
  const boundary = date(2026, 1)
  const source = [snapshot(boundary + 1, hot), snapshot(boundary - 1), snapshot(boundary)]
  const original = structuredClone(source)
  const { years } = retrospect(source)
  assert.deepEqual(source, original)
  assert.deepEqual(
    years.map((y) => y.year),
    [2026, 2025],
  )
  assert.equal(years[1].months[11]?.last.at, boundary - 1)
  assert.equal(years[0].months[0]?.first.at, boundary)
  assert.equal(years[0].months[0]?.last.at, boundary + 1)
  assert.equal(years[0].changes.length, 8)
  assert.equal(years[0].changes[0].delta, 70)
  assert.match(shiftText(years[0], false), /70 points toward saturated/)
  assert.match(shiftText(years[0], true), /浓郁/)
})

test('each monthly image contributes once while each snapshot counts for style frequency', () => {
  const rows = [
    snapshot(date(2026, 1), cool, [id[0], id[1]]),
    { ...snapshot(date(2026, 1, 4), hot, [id[1], id[2]]), kind: 'manual' as const },
    snapshot(date(2026, 3), hot, [id[2], id[3]]),
  ]
  const year = retrospect(rows).years[0]
  assert.equal(year.coverage, 2)
  assert.equal(year.count, 3)
  assert.equal(year.works.length, 4)
  const jan = year.months[0]!
  assert.deepEqual(
    jan.works.map((a) => a.id),
    [id[1], id[0], id[2]],
  )
  assert.deepEqual(jan.colors, boardColors([all[1], all[0], all[2]]))
  assert.equal(year.months[1], null)
  assert.deepEqual(commonStyles(jan, true), { labels: [style(cool)[1], style(hot)[1]], count: 1 })
  assert.deepEqual(commonStyles(year, false), { labels: [style(hot)[0]], count: 2 })
})

test('the first and last records carry their own scopes, with no spurious directional change', () => {
  const first = snapshot(date(2026, 4))
  const last: Entry = { ...snapshot(date(2026, 11)), cats: ['fashion', 'photo'] }
  const stable = retrospect([last, first]).years[0]
  assert.equal(stable.differentScopes, false)
  assert.match(shiftText(stable, false), /same/)
  const changed = retrospect([first, { ...last, cats: ['fashion'] }]).years[0]
  assert.equal(changed.differentScopes, true)
  const simultaneous = retrospect([first, { ...first, target: hot }]).years[0]
  assert.equal(simultaneous.changes.length, 0)
  assert.match(shiftText(simultaneous, false), /different times/)
})
