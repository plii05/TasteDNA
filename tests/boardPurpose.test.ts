import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Board } from '../app/Boards'
import {
  applyPicks,
  finish,
  hiddenAfterBoardChange,
  portrait,
  snapshot,
  tasteBoards,
  type AppState,
} from '../lib/archive'
import { newBook, reconcileBoard } from '../lib/book'
import { all, byId, personalized } from '../lib/gallery'
import { BackupError, exportBackup, readBackup, readLocal } from '../lib/transfer'

const [favorite, material, hidden, fresh] = all.slice(-4).map((photo) => photo.id)
const main: Board = { id: 'main', name: '', ids: [favorite] }
const project: Board = {
  id: 'work',
  name: 'Exhibition',
  projectOnly: true,
  ids: [material, hidden],
}
const initial: AppState = {
  zh: true,
  night: false,
  draft: null,
  done: null,
  boards: [main],
  hidden: [hidden],
  history: [],
}

function ranking(state: AppState) {
  const { ids, target } = portrait(state)
  return personalized(
    all,
    target,
    ids.map((id) => byId[id]),
    [...state.hidden, ...ids],
    0.4,
  ).map((art) => art.id)
}

test('project-only boards never seed a profile, change recommendations or rewrite test history', () => {
  const fromScratch = {
    ...initial,
    hidden: [],
    boards: [{ ...main, ids: [] }, project],
  }
  assert.deepEqual(portrait(fromScratch).ids, [])
  const done = finish(
    initial,
    {
      seed: 7,
      cats: [],
      votes: Array.from({ length: 20 }, (_, i) => ({
        a: all[2 * i].id,
        b: all[2 * i + 1].id,
        choice: 'a',
      })),
    },
    100,
  )
  const withProject = { ...done, boards: [main, project] }
  assert.deepEqual(portrait(withProject), portrait(done))
  assert.deepEqual(ranking(withProject), ranking(done))
  assert.deepEqual(snapshot(withProject, 'manual', 200), snapshot(done, 'manual', 200))
  const personal = { ...withProject, boards: [main, { ...project, projectOnly: false }] }
  assert.ok(portrait(personal).ids.includes(material))
  assert.ok(!portrait(personal).ids.includes(hidden))
  assert.notDeepEqual(portrait(personal).target, portrait(done).target)
  assert.ok(!personal.history[0].ids.includes(material))
  assert.deepEqual(portrait({ ...personal, boards: [main, project] }), portrait(done))
})

test('a heart or another personal board counts once even when a project uses the same photo', () => {
  const saved = applyPicks({ ...initial, boards: [main, project] }, [material], [])
  const other = { id: 'other', name: 'More', ids: [material] }
  const both = { ...saved, boards: [...saved.boards, other] }
  assert.deepEqual(tasteBoards(both.boards), [saved.boards[0], other])
  assert.deepEqual(portrait(both), portrait(saved))
  assert.deepEqual(portrait(both).ids.sort(), [favorite, material].sort())
  assert.deepEqual(
    portrait({ ...initial, boards: [{ ...main, projectOnly: true }] }),
    portrait(initial),
  )
})

test('project edits and mode changes respect hides, deliberate personal additions restore photos', () => {
  const muted = [hidden, fresh]
  const expanded = { ...project, ids: [...project.ids, fresh] }
  const personal = { ...project, projectOnly: false }
  assert.equal(hiddenAfterBoardChange([main], [main, project], muted), muted)
  assert.equal(hiddenAfterBoardChange([project], [expanded], muted), muted)
  assert.equal(hiddenAfterBoardChange([project], [personal], muted), muted)
  assert.equal(hiddenAfterBoardChange([personal], [project], muted), muted)
  assert.equal(
    hiddenAfterBoardChange([personal], [{ ...personal, ids: [...personal.ids].reverse() }], muted),
    muted,
  )
  assert.deepEqual(hiddenAfterBoardChange([main], [main, personal], muted), [fresh])
  assert.deepEqual(
    hiddenAfterBoardChange(
      [main, project],
      [{ ...main, ids: [favorite, hidden] }, expanded],
      muted,
    ),
    [fresh],
  )
})

test('project purpose survives editing a book, local reload and backup without changing old boards', () => {
  const book = newBook('Keep', project.ids)
  const edited = reconcileBoard({ ...project, ids: [material], book })
  assert.equal(edited.projectOnly, true)
  const data = { ...initial, boards: [main, edited, { id: 'legacy', name: 'Old', ids: [fresh] }] }
  assert.deepEqual(readLocal(JSON.stringify(data)), data)
  assert.deepEqual(readBackup(exportBackup(data), data).state, data)
  assert.deepEqual(portrait(data).ids, [favorite, fresh])
  for (const [index, value] of [
    [0, true],
    [1, 'false'],
    [1, null],
    [1, 1],
  ] as const) {
    const source = JSON.parse(exportBackup(data))
    source.data.boards[index].projectOnly = value
    assert.throws(() => readBackup(JSON.stringify(source), data), BackupError)
    assert.throws(() => readLocal(JSON.stringify(source.data)), BackupError)
  }
})

test('the board purpose selector is bilingual, visibly selected and absent from Saved', () => {
  require.extensions['.css'] = () => {}
  const { default: Boards } = require('../app/Boards') as typeof import('../app/Boards')
  function view(zh: boolean, board: Board) {
    const noop = () => assert.fail('rendering must not modify the board')
    return renderToStaticMarkup(
      createElement(Boards, {
        zh,
        boards: board.id === 'main' ? [board] : [main, board],
        initialBoard: board.id,
        change: noop,
        studio: noop,
        explore: noop,
        open: noop,
        muted: [],
        hidden: [],
      }),
    )
  }
  for (const zh of [true, false]) {
    const output = view(zh, project)
    assert.ok(output.includes(zh ? '灵感板用途' : 'Board purpose'))
    assert.ok(output.includes(zh ? '此板不影响推荐' : 'This board won’t'))
    const labels = output.split('role="group"')[1].split('</div>')[0]
    assert.match(labels, /aria-pressed="false".*aria-pressed="true"/)
    assert.ok(
      view(zh, { ...project, projectOnly: false }).includes(zh ? '已隐藏的除外' : 'except those'),
    )
    assert.doesNotMatch(view(zh, main), /灵感板用途|Board purpose/)
  }
})
