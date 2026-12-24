import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { sampleBooks } from '../lib/bookSamples'
import {
  bookFileLimit,
  bookPhotos,
  bookText,
  sequence,
  newBook,
  readBook,
  readBookFile,
  writeBookFile,
  reconcileBoard,
} from '../lib/book'
import { byId, all } from '../lib/gallery'
import { neutral } from '../lib/coverArt'
import { readBackup, exportBackup, readLocal, BackupError } from '../lib/transfer'
import { portrait, type AppState } from '../lib/archive'
require.extensions['.css'] = () => {}
const Books = require('../app/Books').default as typeof import('../app/Books').default
const ids = all.map((a) => a.id)
function saved(): AppState {
  const book = sampleBooks(true)[1]
  return {
    zh: true,
    night: false,
    done: null,
    draft: null,
    history: [],
    hidden: [],
    shortlist: ids.slice(0, 6),
    boards: [
      { id: 'main', name: '', ids: [] },
      {
        id: 'work',
        name: 'private name',
        note: 'board-only',
        tags: ['secret'],
        ids: [...book.order, ids[20]],
        book,
      },
    ],
  }
}
test('all six localized sample books are standalone and all captions belong to actual works', () => {
  for (const lang of [true, false]) {
    const books = sampleBooks(lang)
    assert.equal(books.length, 3)
    const seen = new Set()
    for (const book of books) {
      assert.deepEqual(readBookFile(writeBookFile(book)), book)
      assert.equal(book.order.length, 6)
      for (const id of book.order) {
        assert.ok(book.captions[id])
        assert.ok(Object.hasOwn(byId, id))
        assert.ok(!seen.has(id))
        seen.add(id)
      }
    }
  }
})
test('changes to the board update only invalid pages, crop, cover and captions', () => {
  const board = saved().boards[1]
  const book = board.book!
  book.cover.focus = { x: 0.2, y: 0.8, zoom: 2 }
  const [a, b, c] = book.order
  const swapped = reconcileBoard({ ...board, ids: board.ids.slice().reverse() })
  assert.equal(swapped.book, book)
  const removed = reconcileBoard({ ...board, ids: [a, c, ids[5]] })
  assert.deepEqual(removed.book?.order, [a, c])
  assert.equal(removed.book?.cover.focus.zoom, 2)
  assert.deepEqual(removed.book?.cover.ids, [a])
  assert.deepEqual(removed.book?.captions, { [a]: book.captions[a], [c]: book.captions[c] })
  const replaced = reconcileBoard({ ...board, ids: [b, c] })
  assert.deepEqual(replaced.book?.cover.ids, [b])
  assert.deepEqual(replaced.book?.cover.focus, neutral)
  const emptied = reconcileBoard({ ...board, ids: [] })
  assert.ok(!('book' in emptied))
  const reset = reconcileBoard({ ...board, ids: [ids[20]] })
  assert.deepEqual(reset.book?.order, [ids[20]])
  assert.deepEqual(reset.book?.cover.ids, [ids[20]])
  assert.deepEqual(reset.book?.captions, {})
})
test('reordering uses brightness rather than saturation, never mutates the board and keeps a color opener', () => {
  const set = ids.slice(0, 20),
    old = set.slice()
  const sorted = sequence(set, 'light')
  assert.deepEqual(
    sorted,
    set.slice().sort((a, b) => byId[a].v[2] - byId[b].v[2]),
  )
  assert.deepEqual(sequence(set, 'reverse'), old.slice().reverse())
  const color = sequence(set, 'color')
  assert.equal(color[0], old[0])
  assert.deepEqual(new Set(color), new Set(old))
  assert.deepEqual(set, old)
})
test('reading, editing and saving an ordered shortlist do not change portrait evidence', () => {
  const state = saved()
  const withDraft = portrait(state)
  const base = portrait({ ...state, boards: state.boards.map((b) => ({ ...b, book: undefined })) })
  assert.deepEqual(base, withDraft)
  const old = { ...state, shortlist: undefined }
  assert.equal(JSON.parse(exportBackup(old)).data.shortlist, undefined)
  assert.deepEqual(readLocal(JSON.stringify(state)), state)
  const restored = readBackup(exportBackup(state), state).state
  assert.deepEqual(restored, state)
  state.boards[1].book!.captions = Object.fromEntries(
    Object.entries(state.boards[1].book!.captions).reverse(),
  )
  assert.equal(exportBackup(state, 42), exportBackup(restored, 42))
})
test('one-book exchange keeps no account, parent notes, hidden images or unrelated board photos', () => {
  const state = saved()
  const book = state.boards[1].book!
  book.cover.ids = [ids[4], book.order[0]]
  const file = writeBookFile(book)
  assert.doesNotMatch(file, /board-only|secret|private name|shortlist|history|hidden|profile/)
  assert.ok(!file.includes(ids[20]))
  assert.deepEqual(bookPhotos(readBookFile(file)), [...book.order, ids[4]])
  assert.throws(() => readBookFile(exportBackup(state)))
  assert.throws(() => readBookFile('x'.repeat(bookFileLimit + 1)))
  assert.throws(() => readBookFile(file.replace('photobook', 'backup')))
})
test('malformed book payloads are rejected before they reach local state or a preview', () => {
  const ids0 = ids.slice(0, 25)
  const book = newBook('sunset', ids0)
  assert.equal(book.order.length, 24)
  const c = book.cover
  for (const patch of [
    { order: [] },
    { order: ids0 },
    { order: [ids[0], ids[0]] },
    { order: ['constructor'] },
    { intro: 'x'.repeat(241) },
    { intro: 'bad\n' },
    { captions: { [ids[24]]: 'unselected' } },
    { captions: { [ids[1]]: '🌊'.repeat(61) } },
    { theme: 'dark' },
    { cover: { ...c, focus: { x: 0, y: 1, zoom: 3.5 } } },
    { cover: { ...c, focus: { x: 0, y: NaN, zoom: 2 } } },
    { cover: { ...c, ids: [ids[26]] } },
    { cover: { ...c, format: 'hd' } },
    { cover: { ...c, brand: 'true' } },
    { cover: { ...c, paper: '#bad' } },
    { cover: { ...c, url: 'bad' } },
  ]) {
    assert.throws(() => readBook({ ...book, ...patch }, ids0))
  }
  const state = saved()
  for (const shortlist of [ids.slice(0, 7), ['foo'], [ids[0], ids[0]]])
    assert.throws(() => exportBackup({ ...state, shortlist }), BackupError)
  state.boards[1].ids = []
  assert.throws(() => exportBackup(state), BackupError)
  assert.equal(bookText('x'.repeat(63) + '🌊', 64), 'x'.repeat(63))
})
test('shelf routes render a starter set and saved editor in both languages', () => {
  const boards = saved().boards
  const noop = () => {}
  const render = (id: string, zh: boolean) =>
    renderToStaticMarkup(
      createElement(Books, {
        boards,
        shortlist: [],
        local: true,
        zh,
        id,
        select: noop,
        showBoard: noop,
        create: () => true,
        update: noop,
        explore: noop,
      }),
    )
  assert.match(render('', true), /退潮以后/)
  assert.match(render('work', true), /导出 PDF/)
  assert.match(render('work', false), /Design cover/)
  assert.match(render('gone', false), /local book is unavailable/)
  assert.doesNotMatch(render('work', true), /board-only/)
})
