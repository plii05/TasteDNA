import assert from 'node:assert/strict'
import test from 'node:test'
import {
  alternatives,
  calendarFolio,
  calendarLimit,
  calendarPlan,
  dateKey,
  dayLabel,
  dayNoteLength,
  monthDays,
  monthLabel,
  putDay,
  readCalendar,
  resolveMonth,
  stepMonth,
  validDay,
  type CalendarTile,
  type DayEntry,
} from '../lib/calendar'
import { all, byId, tags } from '../lib/gallery'
import { folioCode, folioIds, readFolioCode } from '../lib/folio'
import { portrait, type AppState } from '../lib/archive'
import { BackupError, exportBackup, readBackup, readLocal } from '../lib/transfer'

const guest: Parameters<typeof calendarPlan>[1] = {
  positive: [],
  target: Array(8).fill(0.5),
  muted: [],
  hidden: [],
}
const december = '2026-12'
const entry: DayEntry = {
  day: '2026-12-22',
  id: 'n61021',
  note: '只在日历保存 · one private note 🌙',
}
const state: AppState = {
  zh: true,
  night: false,
  draft: null,
  done: null,
  boards: [{ id: 'main', name: '', ids: [] }],
  hidden: [],
  history: [],
}
const visible = (tiles: CalendarTile[]) => tiles.flatMap((t) => (t.art ? [t.art.id] : []))

test('civil dates use local day boundaries while month lengths and Monday offsets stay time-zone independent', () => {
  assert.equal(dateKey(new Date(2027, 0, 1, 0, 0, 0).getTime() - 1), '2026-12-31')
  assert.equal(dateKey(new Date(2027, 0, 1, 0, 0, 0).getTime()), '2027-01-01')
  for (const [month, count, offset] of [
    ['1900-02', 28, 3],
    ['2000-02', 29, 1],
    ['2024-02', 29, 3],
    ['2026-02', 28, 6],
    ['2026-06', 30, 0],
    ['2026-12', 31, 1],
    ['2100-02', 28, 0],
  ] as const) {
    const result = monthDays(month)
    assert.equal(result.offset, offset)
    assert.equal(result.days.length, count)
    assert.equal(result.days[0], month + '-01')
    assert.equal(result.days.at(-1), month + '-' + count)
    assert.ok(result.days.every(validDay))
  }
  assert.equal(stepMonth('2026-12-31', 1), '2027-01-31')
  assert.equal(stepMonth('2024-03-31', -1), '2024-02-29')
  assert.equal(stepMonth('2024-02-29', 12), '2025-02-28')
  assert.equal(stepMonth('2026-01-09', -1), '2025-12-09')
  assert.equal(stepMonth('2199-12-12', 1), '2199-12-12')
  assert.equal(stepMonth('1900-01-31', -1), '1900-01-31')
  assert.equal(dayLabel('2026-12-01', true), '12 月 1 日')
  assert.equal(dayLabel('2026-12-01', false), 'Dec 1')
  assert.equal(monthLabel('2026-12-01', false), 'December 2026')
})

test('calendar rejects impossible, non-canonical, out-of-range or non-civil inputs', () => {
  for (const bad of [
    undefined,
    null,
    20261201,
    '1899-12-31',
    '2200-01-01',
    '2026-04-31',
    '2026-02-29',
    '1900-02-29',
    '2026-12-00',
    '2026-13-01',
    '2026-1-01',
    '2026-12-01Z',
    '2026-12-01T00:00:00Z',
    ' 2026-12-01',
  ]) {
    assert.equal(validDay(bad), false)
    assert.throws(() => readCalendar([{ ...entry, day: bad }]))
  }
  for (const m of ['2026-00', '2026-13', '2025-2', '2025-07-01']) assert.throws(() => monthDays(m))
  assert.throws(() => stepMonth('2025-02-29', 1))
  assert.throws(() => stepMonth('2025-02-28', 1.5))
})

test('monthly guest and personal recommendations are reproducible, distinct and filtered', () => {
  const first = calendarPlan(december, guest),
    tiles = resolveMonth(first, [])
  assert.equal(first.personal, false)
  assert.deepEqual(tiles, resolveMonth(calendarPlan(december, guest), []))
  const ids = visible(tiles)
  assert.equal(new Set(ids).size, 31)
  assert.notDeepEqual(ids, visible(resolveMonth(calendarPlan('2027-01', guest), [])))
  const seed = byId[entry.id]
  const user = { ...guest, positive: [seed], target: seed.v }
  const personal = calendarPlan(december, user)
  const picks = visible(resolveMonth(personal, []))
  assert.equal(personal.personal, true)
  assert.equal(new Set(picks).size, 31)
  assert.deepEqual(picks, visible(resolveMonth(calendarPlan(december, user), [])))
  assert.notDeepEqual(picks, ids)
  const distance = (list: string[]) =>
    list.reduce((sum, id) => sum + byId[id].v.reduce((d, v, i) => d + (v - seed.v[i]) ** 2, 0), 0)
  assert.ok(distance(picks) < distance(ids))
  const mute = tags(seed)[0]
  const blocked = calendarPlan(december, { ...user, hidden: [ids[0]], muted: [mute] })
  assert.equal(blocked.personal, false)
  assert.ok(blocked.pool.every((a) => a.id !== ids[0] && !tags(a).includes(mute)))
  assert.equal(new Set(visible(resolveMonth(blocked, []))).size, 31)
})

test('fixed diary days take priority over suggestions without moving unrelated days or other months', () => {
  const plan = calendarPlan(december, guest)
  const baseline = resolveMonth(plan, [])
  const initial = visible(baseline)
  const saved = { ...entry, day: baseline[0].day, id: initial[5] }
  const resolved = resolveMonth(plan, [saved, { ...entry, day: '2027-01-01', id: initial[4] }])
  assert.equal(resolved[0].art?.id, saved.id)
  assert.equal(resolved[0].recorded, true)
  assert.equal(resolved.filter((t) => t.recorded).length, 1)
  assert.notEqual(resolved[5].art?.id, saved.id)
  assert.equal(new Set(visible(resolved)).size, 31)
  for (let i = 1; i < 31; i++) if (i !== 5) assert.deepEqual(resolved[i], baseline[i])
  assert.deepEqual(resolveMonth(plan, []), baseline)
  const duplicate = resolveMonth(plan, [saved, { ...saved, day: baseline[1].day }])
  assert.equal(visible(duplicate).filter((id) => id === saved.id).length, 2)
  assert.equal(new Set(visible(duplicate)).size, 30)
})

test('hidden records cannot be silently replaced or exported, explicit previews remain temporary', () => {
  const plan = calendarPlan(december, { ...guest, hidden: [entry.id] })
  const base = resolveMonth(plan, [entry])
  const tile = base.find((t) => t.day === entry.day)!
  assert.ok(tile.recorded && tile.filtered)
  assert.equal(tile.art, undefined)
  assert.equal(calendarFolio(base, true, true), null)
  assert.ok(!folioIds(calendarFolio(base, true, false)!).includes(entry.id))
  assert.deepEqual(resolveMonth(plan, [entry], { [entry.day]: entry.id }), base)
  const available = alternatives(plan, base, entry.day)
  assert.deepEqual(available, alternatives(plan, base, entry.day))
  assert.ok(available.every((w) => !visible(base).includes(w.id) && w.id !== entry.id))
  const preview = resolveMonth(plan, [entry], { [entry.day]: available[0].id })
  const swapped = preview.find((t) => t.day === entry.day)!
  assert.equal(swapped.art?.id, available[0].id)
  assert.equal(swapped.filtered, false)
  assert.equal(new Set(visible(preview)).size, 31)
  assert.deepEqual(resolveMonth(plan, [entry]), base)
})

test('the shuffle pool excludes neighboring days and the month gracefully exhausts a limited catalog', () => {
  const plan = calendarPlan(december, { ...guest, hidden: all.slice(3).map((w) => w.id) })
  const tiles = resolveMonth(plan, [])
  assert.equal(tiles.length, 31)
  assert.equal(visible(tiles).length, 3)
  assert.equal(new Set(visible(tiles)).size, 3)
  assert.deepEqual(
    alternatives(plan, tiles, tiles[0].day).map((w) => w.id),
    [tiles[0].art?.id],
  )
  assert.equal(alternatives(plan, tiles, tiles[5].day).length, 0)
  const empty = resolveMonth(calendarPlan(december, { ...guest, hidden: all.map((w) => w.id) }), [
    entry,
  ])
  assert.equal(visible(empty).length, 0)
  assert.equal(calendarFolio(empty, false, false), null)
})

test('calendar folios group chronologically, sample both endpoints and omit notes and signatures', () => {
  const plan = calendarPlan(december, guest)
  const entries = plan.base.map(({ day, art }) => ({ ...entry, day, id: art!.id }))
  const tiles = resolveMonth(plan, entries)
  for (const zh of [true, false])
    for (const recordsOnly of [true, false]) {
      const folio = calendarFolio(tiles, zh, recordsOnly)!
      const ids = folioIds(folio)
      assert.equal(folio.sections.length, 3)
      assert.equal(ids.length, recordsOnly ? 18 : 12)
      assert.ok(folio.sections.every((s) => s.ids.length === (recordsOnly ? 6 : 4)))
      assert.equal(ids[0], entries[0].id)
      assert.equal(ids.at(-1), entries.at(-1)?.id)
      const positions = ids.map((id) => entries.findIndex((e) => e.id === id))
      assert.ok(positions.every((p, i) => p >= 0 && (i === 0 || p > positions[i - 1])))
      assert.ok(folio.title.includes(monthLabel(entry.day, zh)))
      assert.equal(folio.name, '')
      assert.equal(folio.bio, '')
      assert.doesNotMatch(JSON.stringify(folio), /one private note|"note"/)
      assert.deepEqual(readFolioCode(folioCode(folio)), folio)
    }
  const limited = resolveMonth(plan, [
    entries[3],
    { ...entries[3], day: entries[5].day },
    entries[10],
  ])
  const diary = calendarFolio(limited, false, true)!
  assert.deepEqual(folioIds(diary), [entries[3].id, entries[10].id])
  assert.equal(diary.sections[0].title, 'Days 4–11')
  const single = calendarFolio(resolveMonth(plan, [entries[10]]), true, true)!
  assert.equal(single.sections[0].title, '11 日')
})

test('record upserts preserve notes, are immutable, and permit replacement at capacity', () => {
  const later = { ...entry, day: '2026-12-30' }
  const early = { ...entry, day: '2026-12-05' }
  const input = [early, later]
  const saved = putDay(input, entry)
  assert.deepEqual(input, [early, later])
  assert.deepEqual(saved, [later, entry, early])
  assert.notEqual(saved[0], later)
  const full = Array.from({ length: calendarLimit }, (_, i) => ({
    ...entry,
    day: new Date(Date.UTC(2000, 0, 1 + i)).toISOString().slice(0, 10),
  }))
  const edited = putDay(full, { ...full[0], note: '🌙'.repeat(dayNoteLength / 2) })
  assert.equal(edited.length, calendarLimit)
  assert.equal(edited.at(-1)?.note.length, dayNoteLength)
  assert.throws(() => putDay(full, entry))
})

test('private local state and full backups retain the journal without treating it as training feedback', () => {
  const saved = { ...state, calendar: [entry] }
  assert.deepEqual(readLocal(JSON.stringify(saved)), saved)
  const data = readBackup(exportBackup(saved, 123), { zh: false, night: true })
  assert.equal(data.at, 123)
  assert.deepEqual(data.state, { ...saved, zh: false, night: true })
  assert.deepEqual(portrait(data.state), portrait(state))
  assert.equal(exportBackup({ ...state, calendar: [] }, 123), exportBackup(state, 123))
  assert.deepEqual(readBackup(exportBackup(state), state).state, state)
})

test('malformed journal fields fail strict validation in local and exported profiles', () => {
  const bad: unknown[] = [
    null,
    'not a list',
    {},
    new Array(1),
    [null],
    [{}],
    [entry, { ...entry, id: 'r136510' }],
    [{ ...entry, extra: 1 }],
    ...['constructor', '__proto__', 'missing', false].map((id) => [{ ...entry, id }]),
    ...[false, undefined, '\n', '\u007f', '\u2028', '\ud800', '🌙'.repeat(51)].map((note) => [
      { ...entry, note },
    ]),
  ]
  const document = JSON.parse(exportBackup(state))
  const invalid = (error: unknown) => error instanceof BackupError && error.code === 'invalid'
  for (const calendar of bad) {
    assert.throws(() => readCalendar(calendar))
    assert.throws(() => readLocal(JSON.stringify({ ...state, calendar })), invalid)
    assert.throws(
      () =>
        readBackup(JSON.stringify({ ...document, data: { ...document.data, calendar } }), state),
      invalid,
    )
  }
})
