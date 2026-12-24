import test from 'node:test'
import assert from 'node:assert/strict'
import { all } from '../lib/gallery'
import {
  append,
  changed,
  differences,
  finish,
  historyLimit,
  migrate,
  portrait,
  snapshot,
  type AppState,
} from '../lib/archive'
import type { Session } from '../app/ui'
import type { Vote } from '../lib/engine'
const state: AppState = {
  zh: true,
  night: false,
  draft: null,
  done: null,
  boards: [{ id: 'main', name: '', ids: [] }],
  hidden: [],
  history: [],
}
function session(choice: Vote['choice']): Session {
  return {
    seed: 77,
    cats: [],
    votes: Array.from({ length: 20 }, (_, i) => ({
      a: all[i * 2].id,
      b: all[i * 2 + 1].id,
      choice,
    })),
  }
}
test('archiving an older profile cannot fabricate a date or reinsert removed history', () => {
  const legacy = { ...state, done: session('a'), history: undefined }
  const migrated = migrate(legacy)
  assert.equal(migrated.history.length, 1)
  assert.equal(migrated.history[0].at, null)
  assert.equal(migrated.history[0].kind, 'previous')
  assert.equal(migrate(migrated).history.length, 1)
  assert.equal(migrate({ ...migrated, history: [] }).history.length, 0)
  assert.equal(migrate({ ...legacy, done: null }).history.length, 0)
})
test('real retakes freeze at completion and empty retakes preserve prior results', () => {
  const first = finish(state, session('a'), 100)
  assert.equal(first.history[0].ids.length, 20)
  assert.equal(first.history[0].cats.length, 8)
  assert.deepEqual(first.history[0].target, portrait(first).target)
  const second = finish(first, session('b'), 200)
  assert.equal(second.history.length, 2)
  assert.deepEqual(second.history[0], first.history[0])
  assert.ok(changed(first.history[0], second.history[1]))
  for (const choice of ['none', 'skip'] as const) {
    const keep = finish({ ...second, draft: session(choice) }, session(choice), 300)
    assert.deepEqual(keep, second)
  }
})
test('saving a new preference counts once and does not rewrite older eight-axis values', () => {
  const first = finish(state, session('both'), 11)
  const updated = {
    ...first,
    hidden: [all[0].id],
    boards: [{ ...state.boards[0], ids: [all[48].id] }],
  }
  const entry = snapshot(updated, 'manual', 66)!
  const history = append(first.history, entry)
  assert.equal(history.length, 2)
  assert.equal(history[0].ids.includes(all[0].id), true)
  assert.equal(history[1].ids.includes(all[0].id), false)
  assert.equal(history[1].ids.includes(all[48].id), true)
  assert.equal(append(history, snapshot(updated, 'manual', 70)), history)
  const comparison = differences(history[0], history[1])
  assert.equal(comparison.length, 8)
  assert.ok(
    comparison.every(
      (v, i) =>
        v.end - v.start === v.delta &&
        (!i || Math.abs(v.delta) <= Math.abs(comparison[i - 1].delta)),
    ),
  )
})
test('only the most recent thirty completed records are kept in order', () => {
  const first = finish(state, session('a'), 1)
  let history = first.history
  for (let time = 2; time <= historyLimit + 5; time++)
    history = append(history, { ...first.history[0], at: time })
  assert.equal(history.length, historyLimit)
  assert.equal(history[0].at, 6)
})

test('an all-hidden retake cannot use unrelated saves to replace a previous profile', () => {
  const saved = finish(state, session('b'), 100)
  const retake = session('skip')
  retake.votes[0].choice = 'a'
  const next = {
    ...saved,
    boards: [{ ...state.boards[0], ids: [all[66].id] }],
    hidden: [retake.votes[0].a],
  }
  assert.deepEqual(finish(next, retake, 200), next)
  retake.votes[1].choice = 'b'
  assert.equal(finish(next, retake, 200).history.length, 2)
})

test('empty legacy tests retain board saves without fabricating a profile', () => {
  for (const choice of ['skip', 'none'] as const) {
    const legacy = {
      ...state,
      history: undefined,
      done: session(choice),
      boards: [{ ...state.boards[0], ids: [all[52].id] }],
    }
    const restored = migrate(legacy)
    assert.equal(snapshot(restored, 'manual', 100), null)
    assert.equal(restored.history.length, 0)
    assert.deepEqual(restored.boards, legacy.boards)
    assert.deepEqual(restored.done, legacy.done)
  }
})
