import test from 'node:test'
import assert from 'node:assert/strict'
import { type AppState, snapshot } from '../lib/archive'
import { all } from '../lib/gallery'
import { nextPair } from '../lib/engine'
import { readLocal, BACKUP_LIMIT, BackupError, exportBackup, readBackup } from '../lib/transfer'

const prefs = { zh: false, night: true }
function state(): AppState {
  const done: NonNullable<AppState['done']> = { cats: ['photo'], votes: [], seed: 1234 }
  for (let i = 0; i < 20; i++) {
    const [a, b] = nextPair(all, done.votes, done.cats, done.seed)
    done.votes.push({ a: a.id, b: b.id, choice: i % 2 ? 'a' : 'both' })
  }
  const s: AppState = {
    done,
    draft: { ...done, votes: done.votes.slice(0, 6) },
    zh: true,
    night: false,
    boards: [
      { id: 'main', name: '', ids: [all[0].id] },
      { id: '1740000000000', name: '街景', ids: [all[1].id] },
      { id: 'board-1740000000001', name: 'Patterns', ids: [] },
    ],
    hidden: [all[2].id],
    history: [],
  }
  s.history = [snapshot(s, 'previous', 30)!, snapshot(s, 'manual', 40)!]
  return s
}

test('full backup keeps choices, progress, boards and frozen history but uses local settings', () => {
  const saved = state()
  const json = exportBackup({ ...saved, ...{ image: 'private.png', code: 'secret' } }, 2000)
  assert.doesNotMatch(json, /private\.png|secret|"night"|"zh"/)
  const raw = JSON.parse(json)
  raw.data.boards[0].injected = 'junk'
  raw.data.history[0].unknown = 'junk'
  raw.data.done.votes[0].url = 'example'
  raw.data.zh = true
  const result = readBackup(JSON.stringify(raw), prefs)
  assert.equal(result.at, 2000)
  assert.deepEqual(result.state, { ...saved, ...prefs })
  assert.deepEqual(
    nextPair(all, result.state.draft!.votes, result.state.draft!.cats, 1234),
    nextPair(all, saved.draft!.votes, ['photo'], 1234),
  )
})

test('rejects broken or unknown backups, unsupported files and excessive data', () => {
  const valid = JSON.parse(exportBackup(state()))
  const invalid = (json: string, code: string) =>
    assert.throws(
      () => readBackup(json, prefs),
      (e: unknown) => e instanceof BackupError && e.code === code,
    )
  for (const x of [
    '{',
    'null',
    '[]',
    '{}',
    JSON.stringify({ ...valid, version: 2 }),
    JSON.stringify({ ...valid, data: undefined }),
  ])
    invalid(x, 'invalid')
  invalid('片'.repeat(Math.floor(BACKUP_LIMIT / 3) + 1), 'large')
  invalid('{"version":1,"target":[],"votes":[]}', 'profile')
})

test('malformed IDs, board keys, votes, dates and history vectors never become restorable state', () => {
  const json = exportBackup(state())
  const edits: Array<(s: AppState) => void> = [
    (s) => s.boards.shift(),
    (s) => s.boards.push(s.boards[0]),
    (s) => (s.boards[1].name = ''),
    (s) => s.boards[0].ids.push('constructor'),
    (s) => (s.hidden = ['bogus']),
    (s) => (s.draft!.seed = -1),
    (s) => (s.draft!.votes = s.done!.votes),
    (s) => s.done!.votes.pop(),
    (s) => (s.done!.votes[0].a = s.done!.votes[0].b),
    (s) => (s.done!.votes[0].choice = 'invalid' as 'a'),
    (s) => (s.done!.cats = ['space']),
    (s) => s.history[0].target.pop(),
    (s) => (s.history[1].target[0] = 1.2),
    (s) => (s.history[1].at = null),
    (s) => (s.history[1].effective = -10),
    (s) => (s.history = Array(31).fill(s.history[0])),
  ]
  for (const edit of edits) {
    const raw = JSON.parse(json)
    edit(raw.data)
    assert.throws(() => readBackup(JSON.stringify(raw), prefs), BackupError)
  }
})

test('older local data migrates once, while explicit deletions and theme survive a reload', () => {
  const saved = state()
  const legacy = JSON.stringify({ ...saved, history: undefined })
  const result = readLocal(legacy)
  assert.deepEqual(result.history, [saved.history[0]])
  assert.deepEqual(readLocal(JSON.stringify(result)), result)
  assert.deepEqual(readLocal(JSON.stringify({ ...result, history: [] })).history, [])
  assert.throws(() => readLocal(JSON.stringify({ ...saved, boards: [] })), BackupError)
})

test('all catalog slots fit in a free canvas and the first invalid slot is rejected', () => {
  const s = state()
  const ids = all.map((x) => x.id)
  const layout = ids.map((_, i) => [i, 50, 40, 4000, 2800, i % 6])
  s.boards[0] = { id: 'main', name: '', ids, template: 'free', layout }
  const copy = readBackup(exportBackup(s), prefs)
  assert.deepEqual(copy.state.boards[0], s.boards[0])
  layout.at(-1)![0] = ids.length
  assert.throws(() => exportBackup(s), BackupError)
})

test('four-category snapshots and current eight-category collections survive the same backup', () => {
  const previous = state()
  previous.history[0].cats = ['photo', 'fashion', 'space', 'architecture']
  const old = structuredClone(previous.history[0])
  const current = readBackup(exportBackup(previous), prefs).state
  assert.deepEqual(current.history[0], old)
  const additions = ['r136510', 'g9367027', 'n61058', 'l10028']
  current.boards[0].ids.push(...additions)
  const updated = readBackup(exportBackup(current), prefs).state
  assert.deepEqual(updated.boards[0].ids, [all[0].id, ...additions])
  assert.deepEqual(updated.history[0], old)
  assert.deepEqual(updated.draft, previous.draft)
})
