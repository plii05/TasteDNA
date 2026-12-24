import test from 'node:test'
import assert from 'node:assert/strict'
import type { AppState } from '../lib/archive'
import { campKey, emptyJournal, newRound } from '../lib/campJournal'
import { makeCloud } from '../lib/cloudData'
import { assertCurrent, captureLocal, restoreLocal } from '../lib/cloudLocal'
import { styleOptions } from '../lib/discovery'
import { all } from '../lib/gallery'
import { practiceKey, serializePractice } from '../lib/practiceLog'
import { exportBackup, readLocal } from '../lib/transfer'

const main = 'tastedna.v1'
const study = 'tastedna.pulse.v1'
const blank: AppState = {
  zh: false,
  night: true,
  muted: [styleOptions[0]],
  boards: [{ id: 'main', name: '', ids: [] }],
  done: null,
  draft: null,
  history: [],
  hidden: [],
}
const saved: AppState = {
  ...blank,
  zh: true,
  night: false,
  muted: [styleOptions[1]],
  boards: [{ id: 'main', name: '', ids: [all[0].id] }],
}
const remote = makeCloud(saved, { version: 1, runs: [newRound(all, [], [], 'balance', 6)!] }, [
  { day: 1, at: 100, level: 1, before: [5, 10, 20, 30, 40], after: [6, 10, 20, 30, 40] },
])

class Memory implements Storage {
  data = new Map<string, string>([[study, 'keep locally']])
  count = 0
  beforeWrite?: (n: number, key: string) => void
  afterWrite?: (n: number, key: string) => void
  get length() {
    return this.data.size
  }
  key(n: number) {
    return [...this.data.keys()][n] ?? null
  }
  getItem(k: string) {
    return this.data.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.count++
    this.beforeWrite?.(this.count, k)
    this.data.set(k, v)
    this.afterWrite?.(this.count, k)
  }
  removeItem(k: string) {
    this.count++
    this.beforeWrite?.(this.count, k)
    this.data.delete(k)
  }
  clear() {
    throw Error('unrelated keys must never be cleared')
  }
}

test('a fresh browser can recover all three modules and keep its own preferences', () => {
  const store = new Memory()
  const local = captureLocal(store, blank)
  assert.deepEqual(local.raw, { profile: null, camp: null, practice: null })
  assert.deepEqual(local.data, makeCloud(blank, emptyJournal(), []))
  restoreLocal(store, local, remote)
  const profile = readLocal(store.getItem(main)!)
  assert.deepEqual(profile, { ...blank, boards: saved.boards })
  const again = captureLocal(store, profile)
  assert.deepEqual(again.data, remote)
  assert.throws(() => assertCurrent(store, local), { message: 'stale' })
  restoreLocal(store, again, remote)
  assert.equal(store.count, 3)
  assert.equal(store.getItem(study), 'keep locally')
})

test('selection touches only the requested module, even with older JSON formatting', () => {
  const store = new Memory()
  const before = JSON.stringify(blank, null, 2)
  store.data.set(main, before)
  store.data.set(campKey, JSON.stringify(emptyJournal(), null, 2))
  const local = captureLocal(store, blank)
  restoreLocal(store, local, { practice: remote.practice })
  assert.equal(store.count, 1)
  assert.equal(store.getItem(main), before)
  assert.equal(store.getItem(campKey), local.raw.camp)
  assert.equal(store.getItem(practiceKey), remote.practice)
  restoreLocal(store, captureLocal(store, blank), { profile: remote.profile })
  assert.deepEqual(readLocal(store.getItem(main)!), { ...blank, boards: saved.boards })
  assert.equal(store.count, 2)
})

test('missing, replaced or reconfigured React profiles must be refreshed before syncing', () => {
  const store = new Memory()
  assert.throws(() => captureLocal(store, saved), { message: 'stale' })
  for (const profile of [{ ...blank, boards: saved.boards }, { ...blank, night: false }, saved]) {
    store.data.set(main, JSON.stringify(profile))
    assert.throws(() => captureLocal(store, blank), { message: 'stale' })
  }
  assert.equal(store.count, 0)
})

test('local corruption, blocked storage and an invalid remote selection fail without writes', () => {
  for (const key of [main, campKey, practiceKey]) {
    const store = new Memory()
    store.data.set(key, '')
    assert.throws(() => captureLocal(store, blank), { message: 'invalid' })
    assert.equal(store.count, 0)
  }
  const store = new Memory()
  const local = captureLocal(store, blank)
  for (const changes of [{}, { ...remote, extra: 'forbidden' }, { ...remote, practice: '[]' }]) {
    assert.throws(() => restoreLocal(store, local, changes), { message: 'invalid' })
  }
  store.getItem = () => {
    throw Error('blocked')
  }
  assert.throws(() => captureLocal(store, blank), { message: 'storage' })
  assert.throws(() => restoreLocal(store, local, remote), { message: 'storage' })
  assert.equal(store.count, 0)
})

test('cross-tab changes to any key invalidate a pending selection before the first write', () => {
  for (const key of [main, campKey, practiceKey]) {
    const store = new Memory()
    const local = captureLocal(store, blank)
    store.data.set(key, 'newer record')
    assert.throws(() => restoreLocal(store, local, { practice: remote.practice }), {
      message: 'stale',
    })
    assert.equal(store.count, 0)
    assert.equal(store.getItem(key), 'newer record')
  }
})

test('a failed write rolls back either missing keys or existing byte-for-byte records', () => {
  for (const fresh of [false, true]) {
    for (const failAt of [1, 2, 3]) {
      const store = new Memory()
      if (!fresh) {
        store.data.set(main, JSON.stringify(blank, null, 2))
        store.data.set(practiceKey, serializePractice([]))
        store.data.set(campKey, JSON.stringify(emptyJournal()))
      }
      const local = captureLocal(store, blank)
      const before = new Map(store.data)
      store.beforeWrite = (n) => {
        if (n === failAt) throw Error('quota')
      }
      assert.throws(() => restoreLocal(store, local, remote), { message: 'storage' })
      assert.deepEqual(store.data, before)
      assertCurrent(store, local)
    }
  }
})

test('rollback preserves intervening tab changes including writes to keys already restored', () => {
  const store = new Memory()
  const local = captureLocal(store, blank)
  let first = ''
  store.afterWrite = (n, key) => {
    if (n === 1) first = key
    if (n === 2) store.data.set(first, 'another tab')
  }
  assert.throws(() => restoreLocal(store, local, remote), { message: 'stale' })
  assert.equal(store.getItem(first), 'another tab')
  assert.equal(store.length, 2)
  assert.equal(store.getItem(study), 'keep locally')
})

test('a rollback failure is explicit and does not prevent remaining cleanup', () => {
  const store = new Memory()
  const local = captureLocal(store, blank)
  store.beforeWrite = (n) => {
    if (n === 3 || n === 4) throw Error('blocked')
  }
  assert.throws(() => restoreLocal(store, local, remote), { message: 'rollback' })
  assert.equal(store.count, 5)
  assert.equal(store.length, 2)
  assert.equal(store.getItem(study), 'keep locally')
})

test('file recovery keeps the original profile limit above the cloud upload cap', () => {
  const store = new Memory()
  const state = {
    ...blank,
    boards: [
      ...blank.boards,
      ...Array.from({ length: 1000 }, (_, i) => ({
        id: 'album-' + i,
        name: 'Album',
        note: '作'.repeat(270),
        ids: [],
      })),
    ],
  }
  const profile = exportBackup(state, 0)
  assert.ok(Buffer.byteLength(profile) > 768 * 1024)
  restoreLocal(store, captureLocal(store, blank), { profile })
  assert.equal(captureLocal(store, state).data.profile, profile)
})
