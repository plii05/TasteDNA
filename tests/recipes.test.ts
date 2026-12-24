import { test } from 'node:test'
import assert from 'node:assert/strict'
import { all, attribution, byId, categories, category, tags, workTitle } from '../lib/gallery'
import {
  fill,
  fromBoard,
  compareRecipes,
  looks,
  seedRecipe,
  creativeBrief,
  ideas,
  restoreRecipe,
  nextRecent,
  eligible,
  titleFor,
} from '../lib/recipes'
import { exportBackup, readBackup, readLocal, BackupError } from '../lib/transfer'
import { applyPicks, finish, revise, portrait, type AppState } from '../lib/archive'
import { boardColors } from '../lib/poster'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'

const state: AppState = {
  zh: true,
  night: false,
  boards: [{ id: 'main', name: '', ids: [] }],
  history: [],
  hidden: [],
  draft: null,
  done: null,
}
const outfit = fill(seedRecipe(), all)
test('each look drives real candidate changes, without mutation or repeats', () => {
  const sets = new Set<string>()
  for (const l of looks) {
    const recipe = fill({ ...seedRecipe(), axes: l.values }, all)
    assert.equal(new Set(recipe.ids).size, 6)
    assert.equal(titleFor(recipe, true), l.zh)
    sets.add(recipe.ids.join())
    const single = fill({ ...recipe, cat: 'fashion' }, all)
    assert(single.ids.every((id) => byId[id].cat === 'fashion'))
    assert.equal(ideas(single, true).length, 2)
    assert.equal(ideas(recipe, true).length, categories.length + 1)
  }
  assert.equal(sets.size, looks.length)
  assert.deepEqual(seedRecipe().ids, [])
  assert.notDeepEqual(
    fill({ ...outfit, diversity: 0 }, all).ids,
    fill({ ...outfit, diversity: 100 }, all).ids,
  )
})
test('each category has bilingual directions tied to the axes and credits for its actual works', () => {
  assert.equal(categories.length, 8)
  for (const zh of [true, false]) {
    assert.deepEqual(
      ideas(outfit, zh)
        .slice(1)
        .map(([name]) => name),
      categories.map((cat) => category(cat, zh)),
    )
    for (const cat of categories) {
      const r = fill({ ...seedRecipe(), cat }, all)
      const low = ideas({ ...r, axes: Array(8).fill(0) }, zh)
      const high = ideas({ ...r, axes: Array(8).fill(100) }, zh)
      assert.equal(low.length, 2)
      assert.equal(low[1][0], category(cat, zh))
      assert.notEqual(low[1][1], high[1][1])
      assert.equal(/\p{Script=Han}/u.test(low[1][1]), zh)
      const brief = creativeBrief(r, zh)
      for (const id of r.ids) {
        const work = byId[id]
        assert.equal(work.cat, cat)
        assert(brief.includes(workTitle(work, zh).replace(/[\[\]]/g, '')))
        assert(brief.includes(attribution(work)))
        assert(brief.includes(work.url))
      }
    }
  }
})
test('cross-category locks, local replacements and successive shuffles preserve constraints', () => {
  const locked = outfit.ids[4]
  const cat = categories.find((cat) => cat !== byId[locked].cat)!
  let r = fill({ ...outfit, cat, pinned: [locked] }, all)
  assert.equal(r.ids[4], locked)
  assert(r.ids.every((id) => id === locked || byId[id].cat === cat))
  assert.equal(fill(r, all, r.ids, locked), r)
  const x = fill(r, all, r.ids, r.ids[2])
  assert.deepEqual(
    x.ids.filter((_, i) => i !== 2),
    r.ids.filter((_, i) => i !== 2),
  )
  assert(!r.ids.includes(x.ids[2]))
  let recent: string[] = []
  for (let i = 0; i < 10; i++) {
    recent = nextRecent(recent, r.ids)
    r = fill(r, all, recent)
    assert.deepEqual(
      r.ids.filter((id) => recent.includes(id)),
      [locked],
    )
    assert.equal(r.ids[4], locked)
  }
})
test('hiding a locked photo recovers with the other photos intact, including under exhausted filters', () => {
  const locked = outfit.ids[2]
  const before = { ...outfit, pinned: [locked, outfit.ids[3]] }
  const after = restoreRecipe(before, eligible(all, [locked], []))
  assert.equal(after.ids.length, 6)
  assert.deepEqual(after.pinned, [outfit.ids[3]])
  assert(!after.ids.includes(locked))
  assert.equal(compareRecipes(before, after).shared, 5)
  assert.deepEqual(restoreRecipe(before, []).ids, [])
  const few = eligible(all.slice(0, 6), [all[0].id], [tags(all[1])[0]])
  const small = fill(before, few)
  assert.equal(small.ids.length, few.length)
  assert(!small.ids.includes(all[1].id))
  assert.equal(restoreRecipe(before, all), before)
})
test('custom boards seed all eight dimensions, comparison orders changes and the brief tracks real swatches and sources', () => {
  const r = fromBoard(outfit.ids, all)
  assert.deepEqual(r.pinned, outfit.ids.slice(0, 2))
  const mean = outfit.ids.reduce((s, id) => s + byId[id].v[0], 0) / 6
  assert.equal(r.axes[0], Math.round(mean * 100))
  assert.equal(fromBoard([outfit.ids[1]], all).pinned[0], outfit.ids[1])
  const changed = compareRecipes(
    { ...r, axes: Array(8).fill(50) },
    { ...r, axes: [50, 53, 50, 0, 50, 60, 50, 50] },
  )
  assert.deepEqual(
    changed.changes.map((d) => d.delta),
    [-50, 10, 3],
  )
  for (const z of [true, false]) {
    const brief = creativeBrief(r, z)
    for (const c of boardColors(r.ids.map((id) => byId[id])))
      assert(brief.includes(c.toUpperCase()))
    for (const id of r.ids) assert(brief.includes(byId[id].url))
    for (const [, v] of ideas(r, z)) assert(brief.includes(v))
  }
})
test('recipe survives edits, export and local reload without polluting likes or accepting malformed state', () => {
  const board = { id: 'lab', name: 'Studio', recipe: outfit, ids: [] }
  const next = { ...state, boards: [...state.boards, board] }
  const restored = readBackup(exportBackup(next), state).state
  assert.deepEqual(readLocal(JSON.stringify(next)), restored)
  assert.deepEqual(restored.boards[1], board)
  assert.deepEqual(portrait(restored).ids, [])
  for (const malformed of [
    null,
    {},
    { ...outfit, extra: true },
    { ...outfit, axes: [0, 1] },
    { ...outfit, axes: Array(8).fill(1.5) },
    { ...outfit, axes: Array(8).fill('0') },
    { ...outfit, diversity: 101 },
    { ...outfit, cat: 'invalid' },
    { ...outfit, pinned: [all.find((a) => !outfit.ids.includes(a.id))!.id] },
    { ...outfit, pinned: [outfit.ids[0], outfit.ids[0]] },
    { ...outfit, ids: [] },
    { ...outfit, ids: ['constructor'] },
    { ...outfit, ids: all.slice(0, 7).map((a) => a.id) },
  ]) {
    assert.throws(
      () =>
        readLocal(
          JSON.stringify({ ...next, boards: [...state.boards, { ...board, recipe: malformed }] }),
        ),
      BackupError,
    )
  }
})
test('batch actions and revised votes commit atomically while leaving draft and historic snapshots untouched', () => {
  const [a, b, c] = outfit.ids
  const s = applyPicks({ ...state, hidden: [a, c] }, [a, a, 'bad'], [a, b, b])
  assert.deepEqual(s.hidden, [c, b])
  assert.deepEqual(s.boards[0].ids, [a])
  assert.deepEqual(applyPicks(s, [], []), s)
  const votes = Array.from({ length: 20 }, (_, i) => ({
    a: all[2 * i].id,
    b: all[2 * i + 1].id,
    choice: 'a' as const,
  }))
  const submitted = finish(s, { seed: 3, cats: [], votes }, 50)
  const original = { ...submitted, draft: { seed: 42, cats: [], votes: votes.slice(0, 10) } }
  const revised = revise(
    original,
    votes.map((v) => ({ ...v, choice: 'b' })),
    70,
  )
  assert.equal(revised.draft, original.draft)
  assert.equal(revised.history.length, 2)
  assert.equal(revised.history[0], original.history[0])
  assert.deepEqual(revised.history[1].target, portrait(revised).target)
  assert.equal(original.done?.votes[0].choice, 'a')
  assert.equal(
    revise(
      original,
      votes.map((v) => ({ ...v, choice: 'skip' })),
      60,
    ),
    original,
  )
  assert.equal(
    revise(
      original,
      votes.map((v) => ({ ...v, choice: 'b', a: b })),
      60,
    ),
    original,
  )
  assert.deepEqual(readBackup(exportBackup(revised), state).state, revised)
})
test('studio opens in both languages with a reference and does not render blocked pictures', () => {
  require.extensions['.css'] = () => {}
  const Studio = (require('../app/Studio') as typeof import('../app/Studio')).default
  for (const zh of [true, false]) {
    const html = renderToStaticMarkup(
      createElement(Studio, {
        zh,
        hidden: [outfit.ids[1]],
        muted: [],
        start: { ids: [], recipe: outfit },
        open() {},
        save() {},
      }),
    )
    assert(html.includes(zh ? '风格实验室' : 'Style studio'))
    assert(!html.includes('art/' + outfit.ids[1] + '.webp'))
    assert.equal(html.match(/type="range"/g)?.length, 9)
    assert.equal(html.match(/class="st-main"/g)?.length, 6)
  }
})

test('initial daylight and midnight looks separate brightness and temperature in the real gallery', () => {
  const look = (name: string) =>
    fill({ ...seedRecipe(), axes: looks.find((l) => l.en === name)!.values }, all).ids.map(
      (id) => byId[id],
    )
  assert(look('Midnight').every((a) => a.v[2] < 0.26 && a.v[1] < 0.32))
  assert(look('Daylight').every((a) => a.v[2] > 0.7))
})
