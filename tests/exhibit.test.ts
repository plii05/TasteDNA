import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, tags, path } from '../lib/gallery'
import {
  alternatives,
  arcKeys,
  arcs,
  arrange,
  chapterData,
  lengths,
  sanitizeStory,
  startStory,
  storyPool,
  storyFolio,
  type StoryInput,
} from '../lib/exhibit'
import { folioIds, readFolio } from '../lib/folio'
import { spaceIndex } from '../lib/space'
require.extensions['.css'] = () => {}
const { default: Exhibit } = require('../app/Exhibit') as typeof import('../app/Exhibit')
const guest: StoryInput = { hidden: [], muted: [], target: Array(8).fill(0.5), positive: [] }
const ids = all.map((a) => a.id)
test('three arcs guide chapter averages across all lengths, with honest chapter evidence in both languages', () => {
  const sample = startStory(guest, [])
  assert.equal(sample.source, 'guest')
  assert.deepEqual(startStory(guest, []), sample)
  for (const arc of arcKeys)
    for (const length of lengths) {
      const story = arrange(guest, { ...sample, length, arc })
      assert.equal(new Set(story.ids).size, length)
      for (const z of [true, false]) {
        const data = chapterData(story, z)
        for (const [i, chapter] of data.entries()) {
          const actual =
            chapter.ids.reduce((sum, id) => sum + byId[id].v[arcs[arc].axis], 0) /
            chapter.ids.length
          assert.equal(chapter.mean, Math.round(actual * 100))
          assert.ok(Math.abs(actual - arcs[arc].points[i]) < 0.13)
          assert.ok(
            chapter.note.includes(chapter.key) ||
              chapter.note.toLowerCase().includes(chapter.key.toLowerCase()),
          )
        }
        const folio = storyFolio(guest, story, z)!
        assert.deepEqual(readFolio(folio), folio)
        assert.equal(folio.name + folio.bio, '')
        assert.deepEqual(
          folio.sections.map((x) => x.title),
          data.map((c) => c.title),
        )
        assert.deepEqual(folioIds(folio), story.ids)
      }
    }
})
test('incoming seeds survive changes of arc, length and rerolls without changing order or moving pinned positions at fixed size', () => {
  for (const count of [1, 3, 8, 12, 17, 18]) {
    const seeds = ids.slice(0, count).reverse()
    const original = startStory(guest, [...seeds, ...seeds, 'toString'])
    const redo = arrange(guest, { ...original, arc: 'pulse' }, true)
    assert.deepEqual(redo.locks, seeds)
    assert.deepEqual(
      redo.ids.filter((id) => seeds.includes(id)),
      seeds,
    )
    for (const id of seeds) assert.equal(original.ids.indexOf(id), redo.ids.indexOf(id))
    for (const id of original.ids) if (!seeds.includes(id)) assert.ok(!redo.ids.includes(id))
    const resize = arrange(guest, { ...original, length: 18 })
    assert.deepEqual(
      resize.ids.filter((id) => seeds.includes(id)),
      seeds,
    )
    assert.equal(new Set(resize.ids).size, 18)
  }
})
test('filtering a brief restricts generated works and alternatives, leaving locks intact', () => {
  const seeds = ['n61018']
  const query = '森林'
  const story = arrange(guest, { ...startStory(guest, seeds), query })
  const allowed = storyPool(guest, query, true).works.map((a) => a.id)
  assert.ok(!allowed.includes(seeds[0]))
  assert.ok(story.ids.slice(1).every((id) => allowed.includes(id)))
  assert.deepEqual(alternatives(guest, story, seeds[0]), [])
  const options = alternatives(guest, story, story.ids[1])
  assert.equal(new Set(options).size, 6)
  assert.ok(options.every((id) => allowed.includes(id) && !story.ids.includes(id)))
  assert.deepEqual(arrange(guest, { ...story, query: 'unicorn rocket unicorn' }).ids, seeds)
})
test('new hidden and muted works never leak via locks, alternatives, undo state or export', () => {
  const taste = { ...guest, positive: [byId.n61023], target: byId.n61023.v }
  assert.equal(startStory(taste, []).source, 'personal')
  const original = startStory(taste, ['n61018', 'n61023', 'r135185'])
  const next = { ...taste, hidden: ['r135185'], muted: [tags(byId.n61018)[0]] }
  const visible = sanitizeStory(next, original)
  const check = (id: string) => !next.hidden.includes(id) && !tags(byId[id]).includes(next.muted[0])
  assert.ok(visible.ids.every(check))
  assert.ok(visible.locks.every(check))
  assert.ok(folioIds(storyFolio(next, original, true)!).every(check))
  assert.ok(alternatives(next, original, visible.ids.at(-1)!).every(check))
  assert.ok(arrange(next, original, true).ids.every(check))
})
test('short and exhausted catalogs yield valid small portfolios or an explicit empty state', () => {
  for (let n = 0; n <= 6; n++) {
    const input = { ...guest, hidden: ids.slice(n) }
    const draft = startStory(input, ids.slice(0, 3))
    assert.equal(draft.ids.length, n)
    const folio = storyFolio(input, draft, false)
    assert.equal(folio?.sections.length ?? 0, Math.min(n, 3))
    if (n) assert.deepEqual(folioIds(folio!), draft.ids)
    else assert.equal(folio, null)
  }
})
test('editorial preview renders for visitors and members without exposing filtered art', () => {
  for (const zh of [true, false])
    for (const hidden of [ids, ['n61023']]) {
      const noop = () => {}
      const index = spaceIndex({
        opened: [],
        shortlist: [],
        boards: [],
        votes: [],
        hidden,
        muted: [],
      })
      const html = renderToStaticMarkup(
        createElement(Exhibit, {
          ...guest,
          hidden,
          index,
          seeds: ['n61023'],
          tools: { zh, toggle: noop, saved: [], open: noop, immerse: noop },
          portfolio: noop,
        }),
      )
      assert.ok(html.includes(zh ? '智能策展' : 'Smart curation'))
      assert.ok(html.includes(zh ? '编辑作品集' : 'Edit portfolio'))
      assert.ok(!html.includes(path(byId.n61023)))
      if (hidden.length === ids.length) assert.doesNotMatch(html, /<img/)
      else assert.match(html, /xh-scene/)
    }
})
