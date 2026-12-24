import test from 'node:test'
import assert from 'node:assert/strict'
import { all, interpretSearch, personalized, tags } from '../lib/gallery'
import { discover, modes, styleOptions, visibleStyles } from '../lib/discovery'
import { readBackup, exportBackup, readLocal, BackupError } from '../lib/transfer'
import type { AppState } from '../lib/archive'

test('advanced modes rerank just the eligible pool and never return excluded styles', () => {
  const picks = all.slice(0, 6),
    prefs = picks[0].v
  const ranked = personalized(
    all,
    prefs,
    picks,
    all.slice(0, 11).map((a) => a.id),
    0.35,
  )
  const key = styleOptions[0]
  const visible = ranked.filter((a) => !tags(a).includes(key))
  const orders = new Set<string>()
  for (const m of modes) {
    const result = discover(ranked, prefs, picks, m, [key], 1)
    assert.deepEqual(new Set(result), new Set(visible))
    assert.deepEqual(result, discover(ranked, prefs, picks, m, [key], 1))
    if (m === 'personal') assert.deepEqual(result, visible)
    orders.add(result.map((x) => x.id).join())
  }
  assert.equal(orders.size, 6)
  assert.notDeepEqual(
    discover(ranked, prefs, picks, 'surprise', [], 3),
    discover(ranked, prefs, picks, 'surprise', [], 4),
  )
  assert.deepEqual(discover(ranked, prefs, picks, 'gems', styleOptions, 4), [])
  assert.deepEqual(visibleStyles([key, key, null, 23, 'constructor']), [key])
})

test('positive and negative concepts keep phrase boundaries across both languages', () => {
  const cn = interpretSearch('复古街头，不要霓虹')
  assert.deepEqual(cn.include, ['vintage', 'street'])
  assert.deepEqual(cn.exclude, ['neon'])
  assert.deepEqual(interpretSearch('Vintage street without neon'), cn)
  assert.deepEqual(interpretSearch('简约，不要工业，保留木质').include, ['minimal', 'wood'])
  assert.deepEqual(interpretSearch('sea -neon').exclude, ['neon'])
  assert.deepEqual(interpretSearch('high-contrast').include, ['high-contrast'])
  assert.equal(interpretSearch('qwerty').vector, null)
  assert.ok(Math.abs(Math.hypot(...cn.vector!) - 1) < 1e-8)
})
const state: AppState = {
  zh: true,
  night: false,
  draft: null,
  done: null,
  hidden: [],
  history: [],
  muted: [styleOptions[0]],
  boards: [
    {
      id: 'main',
      name: '',
      ids: [all[0].id],
      note: '留白 ☺',
      tags: ['蓝色', '影子'],
      template: 'free',
      layout: [[0, 50, 0, 9600, 4500, 3]],
    },
  ],
}
test('board metadata survives backup, while recommendation filters are local', () => {
  const json = exportBackup(state, 1)
  assert.deepEqual(readBackup(json, state).state.boards, state.boards)
  assert.ok(!json.includes('"muted"'))
  assert.deepEqual(readLocal(JSON.stringify(state)), state)
  const old = { ...state, boards: [{ id: 'main', name: '', ids: [] }] }
  assert.deepEqual(readBackup(exportBackup(old), state).state.boards, old.boards)
})
test('malformed metadata and out-of-bounds canvas slots never enter backup state', () => {
  for (const fields of [
    { note: '😃'.repeat(141) },
    { note: 'ABC\0' },
    { tags: ['x', 'x'] },
    { tags: ['  '] },
    { tags: ['山'.repeat(17)] },
    { layout: [[6, 0, 0, 1800, 5000, 6]] },
    { layout: [[0, 5000, 2000, 8000, 4000, 2]] },
    {
      layout: [
        [2, 0, 0, 4000, 6000, 1],
        [2, 9, 3, 2500, 3200, 2],
      ],
    },
    { template: 'bogus' },
  ]) {
    const raw = JSON.parse(exportBackup(state))
    Object.assign(raw.data.boards[0], fields)
    assert.throws(() => readBackup(JSON.stringify(raw), state), BackupError)
  }
})
