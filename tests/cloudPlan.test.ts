import test from 'node:test'
import assert from 'node:assert/strict'
import { type AppState } from '../lib/archive'
import { exportBackup } from '../lib/transfer'
import { type Attempt } from '../lib/practice'
import { emptyJournal } from '../lib/campJournal'
import { makeCloud, counts } from '../lib/cloudData'
import { makePlan, bundle, unpack, differences, fileLimit } from '../lib/cloudPlan'
import { sameVersion, readVault } from '../lib/cloudClient'
import { all } from '../lib/gallery'

function device(n: number): AppState {
  return {
    zh: true,
    night: true,
    draft: null,
    done: null,
    history: [],
    hidden: [],
    boards: [{ id: 'main', name: '', ids: n < 0 ? [] : [all[n].id] }],
  }
}
const row: Attempt = {
  day: 0,
  level: 1,
  at: 10,
  before: [20, 30, 40, 50, 60],
  after: [30, 30, 40, 50, 60],
}
const mine = makeCloud(device(1), emptyJournal(), [])
const other = makeCloud(device(2), emptyJournal(), [row])
const empty = makeCloud(device(-1), emptyJournal(), [])

test('backup files keep only the selected data and support earlier exports', () => {
  assert.deepEqual(unpack(bundle(mine, 22)), { at: 22, data: mine })
  assert.deepEqual(unpack(bundle({ practice: other.practice }, 12)).data, {
    practice: other.practice,
  })
  assert.deepEqual(unpack(exportBackup(device(1), 120)), {
    at: 120,
    data: { profile: mine.profile },
  })
  assert.equal(unpack(other.practice).data.practice, other.practice)
  assert.equal(unpack(other.camp).data.camp, other.camp)
  for (const raw of [
    '{}',
    'null',
    'bad',
    'x'.repeat(fileLimit + 1),
    JSON.stringify({ format: 'TasteDNA/sync', version: 1, data: { secret: 'abc' }, at: 50 }),
  ])
    assert.throws(() => unpack(raw))
})
test('new account permits manual uploads and never infers consent from occupancy', () => {
  assert.equal(differences(mine, {}, true).profile.suggestion, 'upload')
  assert.deepEqual(makePlan(mine, {}, true, {}), {
    patch: {},
    upload: null,
    up: [],
    down: [],
    selected: [],
  })
  assert.deepEqual(makePlan(mine, {}, true, { profile: 'upload' }).upload, {
    profile: mine.profile,
  })
  assert.throws(() => makePlan(empty, other, true, { profile: 'upload' }))
  assert.throws(() => makePlan(mine, empty, true, { profile: 'restore' }))
})
test('mixed directions keep skipped sections and produce the same merged favorites', () => {
  const plan = makePlan(mine, other, true, { profile: 'merge', practice: 'restore' })
  assert.deepEqual(plan.up, ['profile'])
  assert.deepEqual(plan.down, ['profile', 'practice'])
  assert.equal(plan.patch.profile, plan.upload?.profile)
  assert.equal(plan.patch.practice, other.practice)
  assert.equal(plan.upload?.camp, other.camp)
  assert.equal(counts(plan.patch).profile[0], 2)
  assert.equal(counts(plan.patch).practice[0], 1)
})
test('previous version or file never modifies current cloud copy', () => {
  const plan = makePlan(mine, other, false, { profile: 'merge', practice: 'restore' })
  assert.equal(plan.upload, null)
  assert.deepEqual(plan.down, ['profile', 'practice'])
  assert.throws(() => makePlan(mine, other, false, { profile: 'upload' }))
  assert.equal(makePlan(mine, mine, true, { profile: 'restore' }).selected.length, 0)
})
test('restore rechecks the live account and version, including a changed payload', () => {
  const vault = readVault({
    owner: 'a'.repeat(64),
    name: 'Test',
    revision: 1,
    updatedAt: 4,
    previousAt: null,
    data: mine,
  })
  sameVersion(vault, vault)
  for (const changed of [
    { owner: 'b'.repeat(64) },
    { revision: 4 },
    { updatedAt: 20 },
    { data: other },
  ])
    assert.throws(() => sameVersion({ ...vault, ...changed }, vault), /conflict/)
  for (const invalid of [
    { owner: 'Test' },
    { revision: -1 },
    { updatedAt: null },
    { data: {} },
    { data: { profile: 'bad' } },
  ])
    assert.throws(() => readVault({ ...vault, ...invalid }))
})
