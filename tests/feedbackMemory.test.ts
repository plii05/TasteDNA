import test from 'node:test'
import assert from 'node:assert/strict'
import gallery from '../lib/art.json'
import {
  type FeedbackEntry,
  type FeedbackMemory,
  reasons,
  feedbackFileLimit,
  feedbackKey,
  emptyFeedback,
  withFeedback,
  withoutFeedback,
  encodeFeedback,
  decodeFeedback,
} from '../lib/feedbackMemory'
import { createFeedbackController } from '../app/useFeedbackMemory'

const row: FeedbackEntry = {
  id: gallery[0].id,
  at: 1700000000000,
  marks: { color: 1, mood: -1 },
}
const sample: FeedbackMemory = { enabled: true, entries: [row] }
const sampleText = encodeFeedback(sample)

function storage(raw: string | null = null) {
  return {
    raw,
    blocked: false,
    full: false,
    getItem(key: string) {
      assert.equal(key, feedbackKey)
      if (this.blocked) throw Error('access')
      return this.raw
    },
    setItem(key: string, text: string) {
      assert.equal(key, feedbackKey)
      if (this.blocked || this.full) throw Error('access or quota')
      this.raw = text
    },
    removeItem(key: string) {
      assert.equal(key, feedbackKey)
      if (this.blocked) throw Error('access')
      this.raw = null
    },
  }
}

test('feedback replaces a whole work without accumulating old marks or mutating previous states', () => {
  const original = emptyFeedback()
  const one = withFeedback(original, row)
  const two = withFeedback(one, { ...row, id: gallery[1].id, at: row.at + 1 })
  const edited = withFeedback(two, { ...row, at: row.at + 2, marks: { mood: 1 } })
  assert.deepEqual(original, { enabled: true, entries: [] })
  assert.deepEqual(one, sample)
  assert.deepEqual(
    edited.entries.map((r) => r.id),
    [row.id, gallery[1].id],
  )
  assert.deepEqual(edited.entries[0].marks, { mood: 1 })
  assert.equal(withFeedback(edited, row), edited)
  assert.equal(withFeedback(edited, { ...row, id: 'unknown' }), edited)
  assert.equal(withoutFeedback(edited, 'unknown'), edited)
  assert.deepEqual(withoutFeedback(one, row.id), original)
  assert.deepEqual(decodeFeedback(encodeFeedback(edited)), edited)
})

test('all 608 mixed feedback entries and a paused setting fit in a dedicated portable file', () => {
  const entries = gallery.map(({ id }, i) => ({
    id,
    at: row.at - i,
    marks: Object.fromEntries(reasons.map((key, j) => [key, j % 2 ? -1 : 1])),
  }))
  const full = { enabled: false, entries }
  assert.equal(entries.length, 608)
  const text = encodeFeedback(full)
  assert.ok(Buffer.byteLength(text) < feedbackFileLimit)
  assert.deepEqual(decodeFeedback(text), full)
  assert.deepEqual(decodeFeedback(encodeFeedback(emptyFeedback())), emptyFeedback())
  assert.deepEqual(
    decodeFeedback(encodeFeedback({ ...full, entries: [...entries].reverse() })),
    full,
  )
})

test('import rejects bad versions, non-gallery IDs, invalid dates, duplicate fields and unknown data', () => {
  const file = JSON.parse(sampleText)
  for (const value of [
    null,
    [],
    'other',
    sample,
    { ...file, version: 2 },
    { ...file, format: 'TasteDNA/backup' },
    { ...file, added: true },
    { ...file, memory: { ...sample, enabled: 1 } },
    { ...file, memory: { ...sample, secret: [] } },
    { ...file, memory: { ...sample, entries: [row, row] } },
    { ...file, memory: { ...sample, entries: Array(gallery.length + 1).fill(row) } },
  ])
    assert.equal(decodeFeedback(JSON.stringify(value)), null)
  for (const bad of [
    null,
    {},
    [],
    { ...row, id: '__proto__' },
    { ...row, id: 'constructor' },
    { ...row, id: 12 },
    { ...row, secret: 'test' },
    ...[0, -1, null, 1.1, Date.now() + 86400000, 'yesterday'].map((at) => ({ ...row, at })),
    ...[
      null,
      [],
      {},
      { color: 0 },
      { mood: 2 },
      { light: true },
      { overall: '-1' },
      { topic: 1 },
      { color: 1, tag: 1 },
    ].map((marks) => ({ ...row, marks })),
  ]) {
    const memory = { ...sample, entries: [bad] }
    assert.throws(() => encodeFeedback(memory as FeedbackMemory))
    assert.equal(decodeFeedback(JSON.stringify({ ...file, memory })), null)
  }
  for (const text of [
    '',
    '{',
    ' '.repeat(feedbackFileLimit) + sampleText,
    sampleText.replace('"mood":-1', '"mood":1,"mood":-1'),
    sampleText.replace('"version":1', '"version":2,"version":1'),
  ])
    assert.equal(decodeFeedback(text), null)
})

test('feedback storage persists across reloads, supports one-step undo, and never revives cleared data', () => {
  const db = storage()
  const first = createFeedbackController(() => db)
  const stop = first.subscribe(() => {})
  assert.equal(first.getSnapshot(), first.getSnapshot())
  assert.equal(first.getSnapshot().update(sample), true)
  assert.equal(db.raw, sampleText)
  const b = createFeedbackController(() => db)
  let calls = 0
  const unsubscribe = b.subscribe(() => calls++)
  assert.deepEqual(b.getServerSnapshot().memory, emptyFeedback())
  assert.deepEqual(b.getSnapshot().memory, sample)
  assert.equal(b.getSnapshot().canUndo, false)
  assert.equal(b.getSnapshot().update({ ...sample, enabled: false }), true)
  assert.equal(b.getSnapshot().undo(), true)
  assert.equal(b.getSnapshot().undo(), false)
  assert.equal(db.raw, sampleText)
  assert.equal(b.getSnapshot().update({ ...sample, enabled: false }), true)
  const old = b.getSnapshot()
  assert.equal(old.clear(), true)
  assert.equal(old.undo(), false)
  assert.equal(old.update(sample), false)
  assert.equal(db.raw, null)
  assert.equal(calls, 5)
  assert.equal(b.getSnapshot().canUndo, false)
  assert.deepEqual(b.getSnapshot().memory, emptyFeedback())
  unsubscribe()
  stop()
})

test('two tabs reject stale writes and undo after external changes, even before storage events fire', () => {
  const db = storage()
  const a = createFeedbackController(() => db),
    b = createFeedbackController(() => db)
  a.refresh()
  b.refresh()
  const stale = b.getSnapshot()
  a.getSnapshot().update(sample)
  assert.equal(stale.update({ enabled: false, entries: [] }), false)
  assert.deepEqual(b.getSnapshot().memory, sample)
  assert.equal(db.raw, sampleText)
  a.getSnapshot().update({ ...sample, enabled: false })
  b.refresh()
  assert.equal(stale.update(sample), false)
  assert.equal(b.getSnapshot().memory.enabled, false)
  b.getSnapshot().clear()
  assert.equal(a.getSnapshot().undo(), false)
  assert.equal(db.raw, null)
  assert.deepEqual(a.getSnapshot().memory, emptyFeedback())
})

test('invalid input never commits, malformed stored bytes are not overwritten by temporary edits', () => {
  const db = storage('corrupt')
  const store = createFeedbackController(() => db)
  store.refresh()
  const before = store.getSnapshot()
  assert.equal(before.writable, false)
  assert.equal(before.update({ ...sample, entries: [row, row] }), false)
  assert.equal(before, store.getSnapshot())
  assert.equal(before.update(sample), true)
  store.refresh()
  assert.equal(db.raw, 'corrupt')
  assert.deepEqual(store.getSnapshot().memory, sample)
  assert.equal(store.getSnapshot().writable, false)
  assert.equal(store.getSnapshot().clear(), true)
  assert.equal(db.raw, null)
  assert.equal(store.getSnapshot().writable, true)
})

test('quota and unavailable storage retain in-session changes with explicit persistence status', () => {
  const db = storage()
  db.blocked = true
  const store = createFeedbackController(() => db)
  store.refresh()
  assert.equal(store.getSnapshot().writable, false)
  assert.equal(store.getSnapshot().update(sample), true)
  assert.equal(store.getSnapshot().writable, false)
  db.blocked = false
  store.refresh()
  assert.deepEqual(store.getSnapshot().memory, sample)
  const paused = { ...sample, enabled: false }
  assert.equal(store.getSnapshot().update(paused), true)
  assert.equal(store.getSnapshot().writable, true)
  db.full = true
  assert.equal(store.getSnapshot().update(sample), true)
  assert.equal(store.getSnapshot().writable, false)
  assert.equal(db.raw, encodeFeedback(paused))
  store.refresh()
  assert.deepEqual(store.getSnapshot().memory, sample)
  db.full = false
  assert.equal(store.getSnapshot().undo(), true)
  assert.equal(store.getSnapshot().writable, true)
  db.blocked = true
  assert.equal(store.getSnapshot().clear(), false)
  assert.equal(store.getSnapshot().canUndo, false)
  assert.deepEqual(store.getSnapshot().memory, emptyFeedback())
})
