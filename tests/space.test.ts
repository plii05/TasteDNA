import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  defaultWall,
  exhibitBook,
  findWorks,
  placeWork,
  projectName,
  spaceIndex,
  wallBoard,
  wallLayouts,
  workPair,
} from '../lib/space'
import { edits } from '../lib/edits'
import { all, byId, tags, path } from '../lib/gallery'
import { portrait, type AppState } from '../lib/archive'
import { exportBackup, readBackup } from '../lib/transfer'
import { matchColor } from '../lib/colorMatch'
import { readBook } from '../lib/book'
import type { Vote } from '../lib/engine'
import type { Board } from '../app/Boards'
require.extensions['.css'] = () => {}
const { default: Space } = require('../app/Space') as typeof import('../app/Space')
const empty = {
  boards: [{ id: 'main', name: '', ids: [] }] as Board[],
  votes: [] as Vote[],
  hidden: [] as string[],
  muted: [] as string[],
  shortlist: [] as string[],
  opened: [] as string[],
}
const ids = ['r136510', 'g141146', 'n61023', 'r135185', 'n61021', 'g9367027', 'f13887']
const [a, b, c, d, e, f, g] = ids
const boards = [
  { id: 'main', name: '', ids: [a, b] },
  { id: 'set-1', name: 'Saved work', ids: [e, a], projectOnly: true },
]
const sample = {
  ...empty,
  boards,
  shortlist: [d, a],
  opened: [g, f, c],
  votes: [
    { a: b, b: c, choice: 'both' },
    { a: e, b: f, choice: 'skip' },
  ] as Vote[],
}
test('space groups have distinct works and never promote viewing, skips or project boards to likes', () => {
  const idx = spaceIndex(sample)
  assert.deepEqual(idx.groups.works, [a, b, c, d, e])
  assert.deepEqual(idx.groups.recent, [c, f, g])
  assert.deepEqual(idx.groups.selected, [b, c])
  assert.deepEqual(idx.groups.shelf, [d, a])
  assert.deepEqual(idx.groups.projects, [e, a])
  assert.deepEqual(portrait({ boards, hidden: [], done: null }).ids, [a, b])
  const hidden = spaceIndex({ ...sample, hidden: [a, c, f], muted: [tags(byId[e])[0]] })
  for (const group of Object.values(hidden.groups)) {
    assert.ok(group.every((id) => ![a, c, f, e].includes(id)))
  }
  assert.deepEqual(boards[1].ids, [e, a])
})
test('a visitor sees a complete featured edition in curatorial order, even with exclusions', () => {
  const bloom = edits.find((s) => s.slug === 'bloom')!
  const visitor = defaultWall(spaceIndex(empty), true)
  assert.deepEqual(visitor.ids, bloom.ids)
  assert.equal(visitor.title, bloom.zh)
  const other = defaultWall(spaceIndex({ ...empty, hidden: [bloom.ids[0]] }), false)
  assert.ok(!other.ids.includes(bloom.ids[0]))
  assert.deepEqual(other.ids, edits.find((s) => s.en === other.title)?.ids)
  const hidden = edits.flatMap((s) => s.ids)
  const fallback = defaultWall(spaceIndex({ ...empty, hidden }), true)
  assert.equal(fallback.title, '图库选集')
  assert.equal(fallback.ids.length, 6)
  assert.ok(fallback.ids.every((id) => !hidden.includes(id)))
})
test('gallery sample is explicitly separate, uses available art, and never pads personal works', () => {
  const visitor = defaultWall(spaceIndex({ ...empty, hidden: [a] }), true)
  assert.equal(visitor.example, true)
  assert.equal(visitor.ids.length, 6)
  assert.ok(!visitor.ids.includes(a))
  const single = defaultWall(spaceIndex({ ...empty, shortlist: [a] }), false)
  assert.equal(single.example, false)
  assert.deepEqual(single.ids, [a])
  assert.deepEqual(
    defaultWall(spaceIndex({ ...empty, hidden: all.map((x) => x.id) }), false).ids,
    [],
  )
  assert.deepEqual(workPair(ids.map((id) => byId[id])), [a, g])
})
test('search intersects title, credit and category before matching colors', () => {
  assert.deepEqual(findWorks(ids, 'art', '睡莲 Monet', ''), [byId[a]])
  assert.deepEqual(findWorks(ids, 'art', 'WATER lilies', ''), [byId[a]])
  assert.deepEqual(findWorks(ids, 'nature', 'monet', ''), [])
  assert.deepEqual(
    findWorks(ids, '', '', '#516854'),
    matchColor(
      ids.map((id) => byId[id]),
      '#516854',
    ),
  )
})
test('wall editing preserves ordering, uniqueness, capacity and invalid boundaries', () => {
  const start = ids.slice(0, 6)
  assert.deepEqual(placeWork(start, g), start)
  assert.deepEqual(placeWork(start, f, 0), [f, a, b, c, d, e])
  assert.deepEqual(placeWork(start, a, 5), [b, c, d, e, f, a])
  assert.deepEqual(placeWork(start, b), [a, c, d, e, f])
  assert.deepEqual(placeWork(start, a, -1), start)
  assert.deepEqual(placeWork(start, 'constructor'), start)
  assert.deepEqual(start, ids.slice(0, 6))
  assert.equal(projectName(' saved WORK ', 'fallback', boards), 'saved WORK 2')
  assert.equal(wallBoard({ title: '', ids: [], layout: 'grid' }, boards, false, 1), null)
})
test('old format backups retain project-only wall versions, themes, artwork order and private scores', () => {
  const state: AppState = {
    boards,
    hidden: [],
    history: [],
    zh: true,
    night: false,
    done: null,
    draft: null,
  }
  const prefs = { zh: false, night: true }
  const old = readBackup(exportBackup(state, 1), prefs).state
  const before = portrait(old)
  assert.deepEqual(spaceIndex({ ...sample, boards: old.boards }).walls, [])
  const latest = wallLayouts.map((layout, i) => {
    const wall = wallBoard(
      { title: 'Forest', ids: ids.slice(i, i + 4), layout },
      old.boards,
      true,
      1000,
    )!
    old.boards.push(wall)
    return wall
  })
  const restored = readBackup(exportBackup(old, 2), prefs).state
  assert.deepEqual(portrait(restored), before)
  const idx = spaceIndex({ ...empty, boards: restored.boards })
  assert.equal(idx.walls.length, 3)
  assert.equal(defaultWall(idx, true).title, 'Forest 3')
  for (const row of latest) {
    assert.equal(row.projectOnly, true)
    const result = defaultWall(idx, false, row.id)
    assert.deepEqual(result.ids, row.ids)
    assert.equal(result.layout, row.template)
  }
  assert.equal(defaultWall(idx, false, 'auto').id, 'auto')
  const book = exhibitBook(latest[0].ids, 'Gardens', 'a'.repeat(260))
  assert.equal(book.intro.length, 240)
  assert.deepEqual(readBook(book, latest[0].ids), book)
  assert.deepEqual(book.order, latest[0].ids)
})
test('bilingual spaces render visitors and hidden works safely without a browser', () => {
  const noop = () => {}
  for (const zh of [true, false]) {
    const props = {
      ...empty,
      tools: { zh, toggle: noop, open: noop, saved: [] },
      profile: false,
      visit: noop,
      board: noop,
      begin: noop,
      save: () => undefined,
      makeBook: noop,
    }
    const html = renderToStaticMarkup(createElement(Space, props))
    assert.ok(html.includes(zh ? '示例展墙' : 'Sample wall'))
    assert.ok(html.includes(zh ? '我的空间' : 'My space'))
    const own = renderToStaticMarkup(
      createElement(Space, { ...props, boards, profile: true, hidden: [a, e] }),
    )
    assert.ok(!own.includes(path(byId[a])))
    assert.ok(own.includes(path(byId[b])))
    if (!zh) assert.ok(own.includes('1 work in 1 category.') && own.includes('1 result<'))
    assert.ok(own.includes(zh ? '好友匹配' : 'Taste match'))
    const zero = renderToStaticMarkup(
      createElement(Space, { ...props, hidden: all.map((a) => a.id) }),
    )
    assert.ok(!zero.includes('<img'))
  }
})
