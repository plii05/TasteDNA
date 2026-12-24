import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { AppState, Entry } from '../lib/archive'
import { all, path, tags } from '../lib/gallery'
import { folioIds, snapshotFolio } from '../lib/folio'
import { yearReport, yearWords, yearFolio } from '../lib/year'
import { paintYear, yearPNG } from '../lib/yearPrint'
require.extensions['.css'] = () => {}
const { default: Year } = require('../app/Year') as typeof import('../app/Year')

const now = new Date(2026, 11, 22, 12).getTime()
const base: AppState = {
  zh: true,
  night: false,
  draft: null,
  done: null,
  boards: [],
  hidden: [],
  history: [],
}
const day = (date: string, n: number) => ({
  day: date,
  id: all[n].id,
  note: 'THIS_IS_A_PRIVATE_NOTE',
})
function snapshot(at: number | null, ...indices: number[]): Entry {
  return {
    at,
    kind: at === null ? 'previous' : 'test',
    ids: indices.map((i) => all[i].id),
    target: all[0].v,
    cats: ['nature'],
    effective: 1,
  }
}
const noop = () => {}
function display(state: AppState, zh = true) {
  return renderToStaticMarkup(
    createElement(Year, {
      state,
      now,
      tools: { zh, saved: [], toggle: noop, open: noop },
      visit: noop,
      portfolio: noop,
    }),
  )
}
test('local year boundaries, leap days and future snapshots do not fabricate a recorded date', () => {
  const first = new Date(2026, 0, 1, 0, 0, 0, 0).getTime()
  const state = {
    ...base,
    history: [
      snapshot(first - 1, 2),
      snapshot(first, 1),
      snapshot(first + 1, 3),
      snapshot(null, 4),
    ],
    calendar: [day('2024-02-29', 5), day('2025-02-29', 6), day('2026-01-02', 7)],
  }
  const report = yearReport(state, first)
  assert.deepEqual(report.years, [2026, 2025, 2024])
  assert.deepEqual(report.works, [all[1]])
  assert.equal(report.dates, 1)
  assert.equal(report.active, 1)
  assert.equal(report.shift, null)
  assert.equal(report.calendar, 0)
  assert.deepEqual(yearReport(state, first, 2025).works, [all[2]])
  assert.deepEqual(yearReport(state, first, 2024).works, [all[5]])
  assert.equal(yearReport({ ...base, history: [snapshot(first - 1, 2)] }, first).year, 2025)
  assert.equal(
    yearReport({ ...base, history: [snapshot(first - 1, 2)] }, first, 2026).analysis,
    null,
  )
})
test('last valid daily snapshot and explicit calendar are combined, with separate year and month deduplication', () => {
  const state = {
    ...base,
    history: [
      snapshot(now, 0, 2),
      snapshot(now - 1, 1, 4),
      snapshot(now, 0, 3),
      snapshot(now + 1, 5),
    ],
    calendar: [day('2026-12-22', 0), day('2026-11-02', 0), day('2026-11-01', 6)],
  }
  const report = yearReport(state, now)
  assert.deepEqual(report.works, [all[6], all[0], all[3]])
  assert.equal(report.dates, 3)
  assert.equal(report.calendar, 3)
  assert.equal(report.snapshots, 1)
  assert.equal(report.active, 2)
  assert.deepEqual(report.months[10].works, [all[6], all[0]])
  assert.deepEqual(report.months[11].works, [all[0], all[3]])
  assert.equal(report.shift?.first, 11)
  assert.equal(report.shift?.last, 12)
  const i = report.shift!.i
  assert.equal(report.shift?.a, Math.round((all[6].v[i] + all[0].v[i]) * 50))
  assert.equal(report.shift?.b, Math.round((all[0].v[i] + all[3].v[i]) * 50))
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE_NOTE/)
})
test('hidden and muted images never surface, and a fully excluded archive stays empty', () => {
  const muted = [tags(all[1])[0]]
  const state = {
    ...base,
    history: [snapshot(now - 1, 4), snapshot(now, 0)],
    calendar: [day('2026-05-02', 1)],
    hidden: [all[0].id],
    muted,
  }
  const report = yearReport(state, now)
  assert.equal(report.example, false)
  assert.equal(report.analysis, null)
  assert.equal(report.dates, 0)
  assert.equal(report.cover.length, 0)
  assert.deepEqual(report.picks, [])
  assert.deepEqual(report.palette, [])
  const html = display(state)
  assert.match(html, /暂无可见记录/)
  assert.doesNotMatch(html, /PRIVATE_NOTE|图库示例|<img|保存年度海报/)
})
test('portfolio balances first appearances across months and never duplicates persistent saves', () => {
  const state = {
    ...base,
    history: Array.from({ length: 12 }, (_, i) =>
      snapshot(new Date(2026, i, 2, 10).getTime(), 0, i * 3 + 1, i * 3 + 2, i * 3 + 3),
    ),
  }
  const report = yearReport(state, now)
  assert.equal(report.works.length, 37)
  assert.equal(report.active, 12)
  assert.equal(report.picks.length, 12)
  assert.equal(new Set(report.picks).size, 12)
  for (const [i, id] of report.picks.entries()) {
    assert.ok(state.history[i].ids.includes(id))
    if (i) assert.notEqual(id, all[0].id)
  }
  assert.equal(report.palette.length, 5)
  for (const color of report.palette) assert.ok(report.works.some((a) => a.palette.includes(color)))
  assert.deepEqual(
    report.picks,
    yearReport({ ...state, history: [...state.history].reverse() }, now).picks,
  )
})
test('bilingual editorial example has no dates and respects feedback', () => {
  const example = yearReport(base, now)
  const hidden = [example.works[0].id]
  const state = { ...base, hidden }
  const report = yearReport(state, now)
  assert.ok(report.example)
  assert.equal(report.active, 0)
  assert.equal(report.dates, 0)
  assert.equal(report.snapshots, 0)
  assert.equal(report.shift, null)
  assert.ok(!report.picks.includes(hidden[0]))
  for (const z of [true, false]) {
    const html = display(state, z)
    assert.ok(html.includes(z ? '图库示例' : 'Gallery example'))
    assert.ok(html.includes(z ? '保存示例海报' : 'Save sample PNG'))
    assert.ok(!html.includes(path(example.works[0])))
    assert.ok(html.includes(yearWords(report.analysis!, z)))
    assert.doesNotMatch(html, /yr-months/)
  }
})
test('annual page and poster use only public works and aggregates for 1, 2 and 3 image compositions', async () => {
  for (const n of [1, 2, 3, 12, 0]) {
    const state = {
      ...base,
      showcase: { name: 'PRIVATE_NAME', bio: 'PRIVATE_BIO', featured: [], folios: [] },
      calendar: Array.from({ length: n }, (_, i) =>
        day('2026-11-' + String(i + 1).padStart(2, '0'), i),
      ),
    }
    const report = yearReport(state, now)
    for (const z of [true, false]) {
      const html = display(state, z)
      assert.doesNotMatch(html, /PRIVATE_/)
      const texts: string[] = []
      const drawn: number[][] = []
      const ctx = {
        fillText(s: string) {
          texts.push(s)
        },
        fillRect: noop,
        drawImage(_: unknown, ...args: number[]) {
          drawn.push(args)
        },
      } as unknown as CanvasRenderingContext2D
      const images = report.cover.map(
        (a) => ({ naturalWidth: a.w, naturalHeight: a.h }) as HTMLImageElement,
      )
      paintYear(ctx, report, z, images)
      assert.equal(drawn.length, Math.min(n || 3, 3))
      assert.equal(texts.includes(yearWords(report.analysis!, z)), true)
      assert.equal(
        texts.some((s) => s.includes(z ? '图库示例' : 'EXAMPLE')),
        !n,
      )
      assert.ok(texts.includes('2026'))
      assert.doesNotMatch(texts.join(' '), /PRIVATE_/)
      for (const [i, box] of drawn.entries()) {
        const [x, y, w, h, dx, dy, dw, dh] = box
        assert.ok(box.every((v) => Number.isFinite(v) && v >= -1e-6))
        assert.ok(x + w <= images[i].naturalWidth + 1e-6 && y + h <= images[i].naturalHeight + 1e-6)
        assert.ok(dx + dw <= 1200 && dy + dh <= 1600)
        assert.ok(texts.includes(report.cover[i].credit))
      }
    }
    const abort = new AbortController()
    abort.abort()
    await assert.rejects(yearPNG(report, true, abort.signal), { name: 'AbortError' })
  }
})

test('annual portfolios preserve chronological picks, month labels and privacy in the editor and share snapshot', () => {
  for (const zh of [true, false]) {
    const report = yearReport(
      {
        ...base,
        calendar: Array.from({ length: 12 }, (_, i) =>
          day('2026-' + String(i + 1).padStart(2, '0') + '-01', i),
        ),
      },
      now,
    )
    const book = yearFolio(report, zh)!
    assert.equal(book.sections.length, 3)
    assert.deepEqual(folioIds(book), report.picks)
    assert.match(book.title, /2026/)
    assert.ok(book.sections[0].title.includes(zh ? '1 月' : 'Jan'))
    assert.doesNotMatch(
      JSON.stringify(snapshotFolio(book, false)),
      /THIS_IS_A_PRIVATE_NOTE|2026-01-01/,
    )
    const example = yearFolio(yearReport(base, now), zh)!
    assert.doesNotMatch(example.title, /2026/)
    assert.equal(
      yearFolio(yearReport({ ...base, calendar: [day('2027-01-01', 0)] }, now), zh),
      null,
    )
  }
})
