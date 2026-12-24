import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { arrange, suggest } from '../lib/curate'
import { all, tags, categories } from '../lib/gallery'
import { seedRecipe } from '../lib/recipes'

require.extensions['.css'] = () => {}
const { default: BoardCurate } = require('../app/BoardCurate') as typeof import('../app/BoardCurate')
const { default: Boards } = require('../app/Boards') as typeof import('../app/Boards')

test('order previews are deterministic permutations without changing the source or saved artwork', () => {
  const board = all.slice().reverse()
  const before = structuredClone(board)
  for (const sequence of ['original', 'colors', 'light', 'alternate'] as const) {
    const result = arrange(board, sequence)
    assert.deepEqual(arrange([], sequence), [])
    assert.deepEqual(arrange([board[0]], sequence), [board[0]])
    assert.deepEqual(new Set(result), new Set(board))
    assert.equal(result.length, board.length)
    assert.deepEqual(arrange(board, sequence), result)
    assert.deepEqual(board, before)
  }
  assert.deepEqual(arrange(board, 'original'), board)
  assert.deepEqual(
    arrange(board, 'light').map((a) => a.v[2]),
    board.map((a) => a.v[2]).sort((x, y) => x - y),
  )
  const [r, b, o] = ['#ff2200', '#0000ff', '#ff4400'].map((c, i) => ({
    ...all[i],
    palette: [c],
    v: all[0].v,
  }))
  assert.deepEqual(arrange([r, b, o], 'colors'), [r, o, b])
})

test('alternation separates successive categories when possible and preserves order within each one', () => {
  const groups = categories.map((c) => all.filter((a) => a.cat === c))
  for (const board of [all, [...groups[0].slice(0, 5), ...groups[1].slice(0, 3), groups[2][0]]]) {
    const sequence = arrange(board, 'alternate')
    assert.ok(sequence.every((a, i) => !i || a.cat !== sequence[i - 1].cat))
    for (const c of categories) {
      assert.deepEqual(
        sequence.filter((a) => a.cat === c),
        board.filter((a) => a.cat === c),
      )
    }
  }
  assert.deepEqual(arrange(groups[0], 'alternate'), groups[0])
})

test('both directions respect board membership, hidden photos, muted styles and evidence provenance', () => {
  const photos = categories.map((c) => all.find((a) => a.cat === c)!)
  const hidden = all.slice(10, 20).map((a) => a.id)
  const muted = tags(all[3]).slice(0, 2)
  const expected = all.filter(
    (a) => !photos.includes(a) && !hidden.includes(a.id) && !tags(a).some((tag) => muted.includes(tag)),
  )
  for (const direction of ['echo', 'across'] as const) {
    const result = suggest(photos, hidden, muted, direction)
    assert.deepEqual(new Set(result.map((row) => row.art)), new Set(expected))
    assert.equal(result.length, expected.length)
    for (const { art, anchor, tag, axis, score } of result) {
      assert.ok(photos.includes(anchor))
      if (direction === 'across') assert.notEqual(art.cat, anchor.cat)
      if (tag) assert.ok(tags(art).includes(tag) && tags(anchor).includes(tag))
      const gaps = art.v.map((n, i) => Math.abs(n - anchor.v[i]))
      assert.equal(gaps[axis], Math.min(...gaps))
      assert.ok(Number.isFinite(score))
    }
    assert.ok(result.every((row, i) => !i || result[i - 1].score >= row.score))
    assert.deepEqual(suggest([], [], [], direction), [])
    assert.deepEqual(suggest(all, [], [], direction), [])
    assert.deepEqual(suggest(photos, [], [...new Set(all.flatMap(tags))], direction), [])
  }
})

test('cross-category results start with absent categories and never use an anchor of their own kind', () => {
  const [a, b] = categories.map((c) => all.find((photo) => photo.cat === c)!)
  const single = suggest([a], [], [], 'across')
  assert.equal(single.length, all.filter((photo) => photo.cat !== a.cat).length)
  const mixed = suggest([a, b], [], [], 'across')
  const absent = all.filter((photo) => photo.cat !== a.cat && photo.cat !== b.cat)
  assert.deepEqual(new Set(mixed.slice(0, absent.length).map((row) => row.art)), new Set(absent))
  assert.ok(mixed.every((row) => row.art.cat !== row.anchor.cat))
})

test('long-board preview renders six at a time and no changes are applied automatically', () => {
  const noop = () => assert.fail('Render must not apply or close a draft')
  const html = renderToStaticMarkup(
    createElement(BoardCurate, {
      title: 'My board',
      photos: all,
      zh: false,
      hidden: [],
      muted: [],
      apply: noop,
      close: noop,
    }),
  )
  assert.equal(html.match(/<img /g)?.length, 6)
  assert.equal(html.match(/<option /g)?.length, Math.ceil(all.length / 6))
  assert.match(html, /No more matches/)
  assert.match(html, /disabled=""[^>]*>Apply/)
  const start = renderToStaticMarkup(
    createElement(BoardCurate, {
      title: '我的收藏',
      photos: all.slice(0, 1),
      zh: true,
      hidden: [],
      muted: [],
      apply: noop,
      close: noop,
    }),
  )
  assert.match(start, /换一批/)
  assert.equal(start.match(/class="bc-photo"/g)?.length, 4)
  assert.match(start, /#1/)
})

test('studio shortcut distinguishes saved recipes from ordinary boards, including an emptied recipe board', () => {
  const noop = () => {}
  const saved = seedRecipe()
  saved.ids = all.slice(0, 6).map((x) => x.id)
  function render(ids: string[], recipe?: typeof saved) {
    return renderToStaticMarkup(
      createElement(Boards, {
        boards: [{ id: 'main', name: '', ids, recipe }],
        change: noop,
        zh: true,
        open: noop,
        explore: noop,
        hidden: [],
        muted: [],
        studio: noop,
      }),
    )
  }
  assert.doesNotMatch(render([]), /整理与补图|重开方案/)
  assert.match(render(saved.ids), /风格实验室/)
  assert.match(render(saved.ids, saved), /整理与补图/)
  assert.match(render([], saved), /重开方案/)
})
