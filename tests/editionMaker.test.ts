import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, tags } from '../lib/gallery'
import { type AppState, tasteBoards } from '../lib/archive'
import { readBook, readBookFile, writeBookFile, bookPhotos, sequence } from '../lib/book'
import { pageCount } from '../lib/bookPages'
import { eligible } from '../lib/recipes'
import { exportBackup, readBackup } from '../lib/transfer'
import { briefSearch } from '../lib/briefSearch'
import { makeEdition, visibleWorks, type EditionOptions } from '../lib/editionMaker'
require.extensions['.css'] = () => {}
const {
  default: Assistant,
  prompts,
  modeFrom,
} = require('../app/Assistant') as typeof import('../app/Assistant')
const empty: AppState = {
  zh: true,
  night: false,
  boards: [{ id: 'main', ids: [], name: '' }],
  hidden: [],
  draft: null,
  done: null,
  history: [],
}
const opts: EditionOptions = { zh: true, paper: 'auto', layout: 'album', thread: 'original' }
const target = Array(8).fill(0.5)
const noop = () => {}
const base = { target, positive: [], hidden: [], muted: [], personal: false }
const sea = briefSearch({ ...base, query: prompts[0][0], zh: true }).works.slice(0, 6)
test('the four bilingual prompts can produce real editable books and subject titles', () => {
  const subject = ['潮汐之间', '林间光隙', '花开的形状', '夜色渐起']
  for (const [i, row] of prompts.entries()) {
    const zh = briefSearch({ ...base, zh: true, query: row[0] })
    const en = briefSearch({ ...base, zh: false, query: row[1] })
    assert.deepEqual(zh.works, en.works)
    assert.ok(zh.works.length >= 6)
    const cn = makeEdition(zh.works, opts)!,
      english = makeEdition(en.works, { ...opts, zh: false })!
    assert.deepEqual(cn.order, english.order)
    assert.ok(cn.cover.title.startsWith(subject[i]))
    assert.ok(!english.cover.title.includes(subject[i]))
    assert.equal(pageCount(cn), cn.order.length + 3)
    assert.equal(new Set(Object.values(cn.captions)).size, cn.order.length)
    assert.deepEqual(readBookFile(writeBookFile(cn)), cn)
  }
})
test('all layouts, themes and order choices round-trip. Choosing the jacket does not move inside pages', () => {
  const ids = sea.map((a) => a.id)
  for (const thread of ['color', 'light', 'original'] as const)
    for (const layout of ['album', 'poster', 'spread'] as const)
      for (const paper of ['night', 'paper', 'linen', 'auto'] as const) {
        const book = makeEdition(sea, { ...opts, thread, layout, paper, hero: ids[4] })!
        assert.equal(book.cover.ids[0], ids[4])
        assert.equal(book.cover.ids.length, layout === 'poster' ? 1 : 3)
        assert.deepEqual(book.order, thread === 'original' ? ids : sequence(ids, thread))
        if (paper !== 'auto') assert.equal(book.theme, paper)
        assert.deepEqual(Object.keys(book.captions), book.order)
        assert.deepEqual(readBook(book, ids), book)
      }
})
test('filter before limiting, deduplicate candidates and remove hidden items from text and cover', () => {
  const pool = all.slice(0, 140)
  const hidden = pool.slice(0, 7).map((a) => a.id),
    muted = tags(pool[7]).slice(0, 1)
  const visible = visibleWorks(
    ['__proto__', 'constructor', '', ...pool.flatMap((a) => [a.id, a.id])],
    hidden,
    muted,
  )
  assert.deepEqual(visible, eligible(pool, hidden, muted))
  const book = makeEdition(visible, {
    ...opts,
    hero: pool[0].id,
    title: '  Test\n' + '松'.repeat(85),
  })!
  assert.ok(book.cover.title.length <= 64)
  assert.equal(book.order.length, 24)
  assert.deepEqual(
    bookPhotos(book),
    visible.slice(0, 24).map((a) => a.id),
  )
  assert.deepEqual(readBookFile(writeBookFile(book)), book)
  assert.equal(makeEdition([], opts), undefined)
})
test('single prints are valid publications for every subject, without invalid crop, order or text data', () => {
  for (const art of all) {
    const book = makeEdition([art, art], opts)!
    assert.deepEqual(book.order, [art.id])
    assert.equal(pageCount(book), 4)
    assert.deepEqual(readBook(book, [art.id]), book)
  }
})
test('book handoff stores exact captions in backup with no extra taste vote or search string', () => {
  const book = makeEdition(sea, opts)!
  const board = {
    id: 'set-12345',
    name: book.cover.title,
    ids: book.order,
    book,
    projectOnly: true,
  }
  const state = { ...empty, boards: [...empty.boards, board] }
  const source = exportBackup(state)
  assert.ok(!source.includes(prompts[0][0]))
  const restored = readBackup(source, empty).state
  assert.deepEqual(restored.boards[1].book, book)
  assert.deepEqual(tasteBoards(restored.boards), empty.boards)
})
test('all four assistant destinations have usable guest states. A private query is never printed on the jacket', () => {
  const hidden = [sea[0].id]
  for (const zh of [true, false]) {
    const session = {
      picks: sea.map((a) => a.id),
      anchor: hidden[0],
      query: 'private-sample-phrase',
      handoff: { ids: sea.map((a) => a.id), title: 'Tidal notes' },
    }
    for (const mode of ['find', 'lens', 'pair', 'book'] as const) {
      const content = renderToStaticMarkup(
        createElement(Assistant, {
          mode,
          state: { ...empty, hidden, zh },
          positive: [byId[hidden[0]]],
          session,
          target,
          start: noop,
          visit: noop,
          create: noop,
          save: noop,
          patch: noop,
          tools: { zh, saved: [], toggle: noop, open: noop },
        }),
      )
      assert.ok(content.includes(zh ? '审美助手' : 'Taste assistant'))
      assert.ok(!content.includes(hidden[0] + '.webp'))
      if (mode === 'book') {
        assert.ok(content.includes('Tidal notes'))
        assert.ok(!content.includes(session.query))
      }
      assert.equal(modeFrom('#assistant/' + mode), mode)
    }
  }
  assert.equal(modeFrom('#assistant/unknown'), 'find')
})
