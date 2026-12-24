import assert from 'node:assert/strict'
import test from 'node:test'
import type { AppState, Entry } from '../lib/archive'
import {
  changeAnswer,
  emptyJournal,
  newRound,
  readJournal,
  submit,
  type Round,
} from '../lib/campJournal'
import { all } from '../lib/gallery'
import type { Attempt } from '../lib/practice'
import { readPractice, serializePractice } from '../lib/practiceLog'
import { BackupError, exportBackup, readBackup } from '../lib/transfer'
import {
  CLOUD_LIMIT,
  counts,
  isEmpty,
  makeCloud,
  mergePart,
  parts,
  validateCloud,
} from '../lib/cloudData'

const [x, y, z, w] = all.slice(0, 4).map((a) => a.id)
function device(ids: string[] = []): AppState {
  return {
    zh: false,
    night: true,
    muted: ['industrial'],
    draft: null,
    done: null,
    hidden: [],
    history: [],
    boards: [{ id: 'main', name: '', ids }],
  }
}
function entry(at: number): Entry {
  return { at, kind: 'manual', target: Array(8).fill(0.5), ids: [x], cats: ['photo'], effective: 1 }
}
const raw = (state: AppState) => exportBackup(state, 0)
const blank = makeCloud(device(), emptyJournal(), [])
const run = newRound(all, [], [], 'balance', 0)!
const day = new Date(2026, 11, 23, 10).getTime()
function answer(round: Round, i: number, now = day) {
  const lesson = round.plan[i]
  return submit(submit(round, i, lesson.pick[0], now), i, lesson.quiz[0], now)
}
const journal = (...runs: Round[]) => makeCloud(device(), { version: 1, runs }, []).camp
const measured: Attempt = {
  level: 1,
  day: 0,
  at: day,
  before: [10, 20, 30, 40, 50],
  after: [10, 35, 30, 40, 50],
}
const miss: Attempt = { ...measured, at: day - 1, after: [10, 21, 30, 40, 50] }

test('all three cloud modules round-trip and report visitor progress without device-only records', () => {
  const local = device([x, y])
  local.history = [entry(day)]
  local.draft = { seed: 1, cats: [], votes: [{ a: x, b: y, choice: 'a' }] }
  local.boards.push({ id: 'local1', name: '海外', ids: [z], note: '自然光' })
  local.calendar = [{ day: '2026-12-23', id: x, note: 'test' }]
  const r = changeAnswer(answer(answer(run, 0), 1), 0, { note: '两次练习', practice: true })
  const data = makeCloud(
    { ...local, ...{ photos: ['private.jpg'], pulse: { views: 33 }, token: 'secret' } },
    { version: 1, runs: [r] },
    [miss, measured],
  )
  assert.deepEqual(validateCloud(data), data)
  assert.deepEqual(counts(data), { profile: [2, 1, 1, 1, 0, 1], camp: [1, 2, 1], practice: [2, 1] })
  assert.doesNotMatch(data.profile, /private|pulse|token|muted|night|"zh"/)
  const { muted, ...exported } = local
  assert.deepEqual(readBackup(data.profile, device()).state, exported)
  assert.equal(readJournal(data.camp).runs[0].answers[0].note, '两次练习')
  assert.deepEqual(readPractice(data.practice), [measured, miss])
  assert.deepEqual(counts({}), { profile: [0, 0, 0, 0, 0, 0], camp: [0, 0, 0], practice: [0, 0] })
  for (const p of parts) {
    const part = { [p]: data[p] }
    assert.deepEqual(validateCloud(part), part)
    assert.equal(isEmpty(p, blank[p]), true)
    assert.equal(isEmpty(p, data[p]), false)
    assert.equal(mergePart(p, blank[p], data[p]), data[p])
    assert.equal(mergePart(p, data[p], blank[p]), data[p])
    assert.equal(mergePart(p, data[p], data[p]), data[p])
    assert.equal(mergePart(p, 'broken', data[p]), null)
  }
})

test('non-counted changes still protect an existing local record', () => {
  for (const delta of [
    { showcase: { name: 'studio', bio: '', featured: [], folios: [] } },
    { draft: { seed: 3, cats: [], votes: [] } },
    { hidden: [x] },
    { shortlist: [y] },
    { boards: [{ id: 'main', name: '', ids: [], note: '保存这条说明' }] },
  ]) {
    const profile = raw({ ...device(), ...delta })
    assert.deepEqual(counts({ profile }).profile, counts(blank).profile)
    assert.equal(isEmpty('profile', profile), false)
  }
  assert.equal(isEmpty('camp', journal(run)), false)
  assert.throws(() => isEmpty('practice', '{}'))
})

test('cloud boundary rejects unknown fields, local image references, preference keys and noncanonical records', () => {
  const invalid = (edit: (a: any) => void) => {
    const data = JSON.parse(blank.profile)
    edit(data)
    return { profile: JSON.stringify(data) }
  }
  for (const input of [
    {},
    null,
    1,
    false,
    [],
    { profile: '' },
    { profile: null },
    { practice: {} },
    { camp: 'null' },
    { profile: blank.profile, pulse: '{}' },
    { ...blank, photo: '123' },
    { ...blank, practice: undefined },
    JSON.parse('{"__proto__":{},"camp":"{}"}'),
    invalid((v) => (v.unknown = 'x')),
    invalid((v) => (v.at = day)),
    invalid((v) => (v.data.zh = true)),
    invalid((v) => (v.data.boards[0].ids = ['local-photo'])),
    invalid((v) => (v.data.boards[0].photo = 'private.png')),
    invalid((v) => (v.data.events = [{ id: x }])),
    invalid((v) => (v.data.muted = [])),
    { camp: JSON.stringify({ ...emptyJournal(), blob: 'secret' }) },
    { practice: JSON.stringify({ version: 1, attempts: [{ ...miss, filename: 'private.jpg' }] }) },
    { practice: JSON.stringify({ version: 1, attempts: [{ ...miss, before: [-1, 3, 3, 3, 3] }] }) },
  ])
    assert.throws(() => validateCloud(input))
})

test('UTF-8 envelope limit applies to selected modules without blocking large local archives', () => {
  const large = device()
  large.boards.push(
    ...Array.from({ length: 950 }, (_, i) => ({
      id: 'b' + i,
      name: '例',
      ids: [x],
      note: '稿'.repeat(280),
    })),
  )
  const data = makeCloud(large, emptyJournal(), [])
  assert.ok(JSON.stringify(data).length < CLOUD_LIMIT)
  const size = new TextEncoder().encode(JSON.stringify(data)).length
  assert.ok(size > CLOUD_LIMIT)
  assert.throws(
    () => validateCloud(data),
    (e: unknown) => e instanceof BackupError && e.code === 'large',
  )
  assert.deepEqual(validateCloud({ camp: data.camp }), { camp: data.camp })
  assert.equal(validateCloud(data, size).profile, data.profile)
  assert.throws(() => validateCloud(data, size - 1))
  assert.throws(() => validateCloud(data, Infinity))
  assert.equal(mergePart('profile', blank.profile, data.profile), null)
})

test('profile merges preserve ordering, independent additions, board metadata and chronological history', () => {
  const a = device([x, z]),
    b = device([y, z])
  a.boards.push({ id: 'shared', name: 'Warm', ids: [w], note: '同一主题' })
  b.boards.push(
    { id: 'shared', name: 'Warm', ids: [x], note: '同一主题' },
    { id: 'extra', name: 'Other', ids: [y] },
  )
  a.history = [entry(10), entry(25)]
  b.history = [entry(20), entry(25)]
  a.calendar = [{ day: '2026-12-01', id: x, note: '' }]
  b.calendar = [{ day: '2026-12-20', id: y, note: '' }]
  b.shortlist = [w]
  const joined = mergePart('profile', raw(a), raw(b))!
  const result = readBackup(joined, a).state
  assert.deepEqual(result.boards[0].ids, [x, y, z])
  assert.deepEqual(result.boards[1], { ...a.boards[1], ids: [w, x] })
  assert.deepEqual(result.boards[2], b.boards[2])
  assert.deepEqual(
    result.history.map((h) => h.at),
    [10, 20, 25],
  )
  assert.deepEqual(
    result.calendar?.map((c) => c.day),
    ['2026-12-20', '2026-12-01'],
  )
  assert.deepEqual(result.shortlist, [w])
  assert.equal(mergePart('profile', joined, raw(b)), joined)
})

test('profile merge refuses incompatible edits or limits instead of resolving silently', () => {
  const a = device([x, y])
  a.history = [entry(30)]
  a.showcase = { name: 'A', bio: '', folios: [], featured: [] }
  a.draft = { seed: 3, cats: [], votes: [] }
  a.calendar = [{ day: '2026-12-01', id: x, note: '' }]
  for (const b of [
    device([y, x]),
    { ...device(), hidden: [y] },
    { ...a, showcase: { ...a.showcase, name: 'B' } },
    { ...a, draft: { ...a.draft, seed: 4 } },
    { ...a, history: [{ ...entry(30), ids: [y] }] },
    { ...a, history: [entry(30), entry(30)] },
    { ...a, calendar: [{ ...a.calendar[0], note: 'new' }] },
    { ...a, boards: [{ ...a.boards[0], note: 'changed' }] },
    { ...a, history: Array.from({ length: 30 }, (_, i) => entry(i)) },
  ])
    assert.equal(mergePart('profile', raw(a), raw(b)), null)
})

test('camp joins complementary days and notes but rejects conflicting answers and concurrent courses', () => {
  const a = changeAnswer(answer(run, 0), 0, { note: '课后记录' })
  const b = changeAnswer(answer(answer(run, 0), 2, day + 86400000), 0, { practice: true })
  const merged = mergePart('camp', journal(a), journal(b))!
  const result = readJournal(merged).runs[0]
  assert.deepEqual(result.answers[0], { ...a.answers[0], practice: true })
  assert.deepEqual(result.answers[2], b.answers[2])
  assert.deepEqual(counts({ camp: merged }).camp, [1, 2, 2])
  for (const conflict of [
    changeAnswer(a, 0, { note: '另一段' }),
    answer(run, 0, day + 86400000),
    { ...run, seed: 9 },
    submit(run, 0, run.plan[0].pick[1], day),
  ])
    assert.equal(mergePart('camp', journal(a), journal(conflict)), null)
  let complete = run
  for (let i = 0; i < 7; i++) complete = answer(complete, i)
  const archived = mergePart('camp', journal(complete), journal({ ...run, seed: 1 }, complete))!
  assert.deepEqual(counts({ camp: archived }).camp, [2, 7, 1])
})

test('practice merge retains distinct measured attempts, never truncates or rewrites levels or dates', () => {
  const a = serializePractice([measured])
  assert.deepEqual(readPractice(mergePart('practice', a, serializePractice([miss, measured]))!), [
    measured,
    miss,
  ])
  for (const b of [
    { ...measured, level: 2 },
    { ...measured, at: day + 1 },
  ])
    assert.equal(mergePart('practice', a, serializePractice([b])), null)
  const full = Array.from({ length: 200 }, (_, i) => ({
    ...measured,
    day: 1,
    before: [i % 100, Math.floor(i / 100), 0, 0, 0],
  }))
  assert.equal(mergePart('practice', a, serializePractice(full)), null)
})
