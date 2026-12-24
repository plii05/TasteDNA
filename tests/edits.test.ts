import { scenes } from '../lib/scenes'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  dailySelection,
  edition,
  edits,
  localDay,
  masonry,
  openRecipe,
  refine,
  related,
} from '../lib/edits'
import { all, byId, categories, path, tags, vectors } from '../lib/gallery'
import { eligible, restoreRecipe } from '../lib/recipes'
import type { Art } from '../lib/engine'

require.extensions['.css'] = () => {}
const { Home, Editions } = require('../app/Edits') as typeof import('../app/Edits')

function ids(photos: Art[]) {
  return photos.map((a) => a.id)
}
const every = ids(all)
const day = 20261221

test('the 16 bilingual edits feature 96 distinct works with five valid inks each', () => {
  assert.equal(edits.length, 16)
  const works = edits.flatMap((e) => e.ids)
  assert.equal(new Set(works).size, 96)
  assert.equal(new Set(edits.map((e) => e.slug)).size, edits.length)
  assert.deepEqual(new Set(edits.map((e) => e.topic)), new Set(['light', 'shape', 'color']))
  for (const entry of edits) {
    assert.match(entry.slug, /^[a-z]+(?:-[a-z]+)*$/)
    assert.equal(edition(entry.slug), entry)
    assert.ok([entry.zh, entry.en, ...entry.copy].every((value) => value.trim().length))
    assert.equal(entry.ids.length, 6)
    for (const id of entry.ids) assert.ok(Object.hasOwn(byId, id), id)
    assert.equal(entry.inks.length, 5)
    assert.equal(new Set(entry.inks).size, 5)
    for (const c of entry.inks) assert.match(c, /^#[0-9a-f]{6}$/i)
  }
  assert.equal(edition('unknown'), undefined)
  assert.equal(edition('__proto__'), undefined)
})

test('daily sets use local dates, reproduce exactly and respect profile, viewing and exclusion rules', () => {
  assert.equal(localDay(new Date(2026, 11, 21, 23, 59, 59, 999)), day)
  assert.equal(localDay(new Date(2026, 11, 22, 0)), day + 1)
  assert.equal(localDay(new Date(2027, 0, 1, 0)), 20270101)
  const first = dailySelection(day, 0, [], [], [], [], [])
  assert.equal(first.length, 8)
  assert.deepEqual(new Set(first.map((a) => a.cat)), new Set(categories))
  assert.deepEqual(ids(dailySelection(day, 0, [], [], [], [], [])), ids(first))
  assert.notDeepEqual(ids(dailySelection(day + 1, 0, [], [], [], [], [])), ids(first))
  const hidden = [first[0].id],
    muted = [tags(first[1])[0]],
    seen = [first[2].id],
    positive = first.slice(3)
  const run = () => dailySelection(day, 0, [], hidden, muted, seen, positive, positive[0].v)
  const next = run()
  assert.equal(new Set(ids(next)).size, 8)
  assert.deepEqual(ids(next), ids(run()))
  assert.ok(next.every((a) => !first.includes(a) && !tags(a).includes(muted[0])))
  assert.deepEqual(dailySelection(day, 0, [], every, [], [], []), [])
})

test('a shuffle spends the remaining unseen works before recycling, even with very few choices', () => {
  const available = every.slice(0, 20)
  const hidden = every.slice(20)
  const history: string[] = []
  for (let round = 0; round < 3; round++) {
    const batch = ids(dailySelection(day, round, history, hidden, [], [], []))
    assert.equal(new Set(batch).size, 8)
    assert.ok(batch.every((id) => available.includes(id)))
    const fresh = batch.filter((id) => !history.includes(id))
    assert.equal(fresh.length, round === 2 ? 4 : 8)
    assert.deepEqual(batch.slice(0, fresh.length), fresh)
    history.push(...batch)
  }
  assert.deepEqual(new Set(history), new Set(available))
  assert.deepEqual(
    new Set(ids(dailySelection(day, 10, history, every.slice(2), [], [], []))),
    new Set(every.slice(0, 2)),
  )
})

test('related photos use the closest reference or a single anchor and exclude blocked photos', () => {
  const edit = edits[0]
  const seeds = edit.ids.map((id) => byId[id])
  const initial = related(edit, [], [])
  const hidden = [initial[0].id],
    muted = [tags(initial[1])[0]]
  for (const anchor of [undefined, seeds[1]]) {
    const result = related(edit, hidden, muted, anchor)
    assert.equal(new Set(ids(result)).size, 12)
    const choices = all.filter(
      (a) => !edit.ids.includes(a.id) && !hidden.includes(a.id) && !tags(a).includes(muted[0]),
    )
    const scores = choices
      .map((a) => ({
        id: a.id,
        score: Math.max(
          ...(anchor ? [anchor] : seeds).map((seed) =>
            vectors[seed.id].reduce((sum, v, k) => sum + v * vectors[a.id][k], 0),
          ),
        ),
      }))
      .sort((x, y) => y.score - x.score)
    assert.deepEqual(
      ids(result),
      scores.slice(0, 12).map((row) => row.id),
    )
  }
  assert.deepEqual(related(edit, every, []), [])
})

test('gallery filters intersect shape, tone and visibility while retaining the source ranking', () => {
  const saved = every.slice(0, 25),
    seen = every.slice(25, 40)
  assert.deepEqual(refine(all, { savedOnly: true }, saved, seen), all.slice(0, 25))
  assert.deepEqual(refine(all, { fresh: true }, saved, seen), all.slice(40))
  assert.deepEqual(refine(all, { savedOnly: true, fresh: true }, saved, seen), [])
  assert.deepEqual(refine(all, {}, saved, seen), all)
  const boundary = (w: number, v: number) => ({ ...all[0], w, h: 100, v: [0, v, v, 0, 0, 0, 0, 0] })
  const samples = [boundary(79, 0.34), boundary(80, 0.35), boundary(125, 0.65), boundary(126, 0.66)]
  assert.deepEqual(refine(samples, { shape: 'square' }, [], []), samples.slice(1, 3))
  assert.deepEqual(refine(samples, { shape: 'tall', tone: 'cool' }, [], []), [samples[0]])
  assert.deepEqual(refine(samples, { shape: 'wide', tone: 'warm' }, [], []), [samples[3]])
  assert.deepEqual(refine(samples, { tone: 'dark' }, [], []), [samples[0]])
  assert.deepEqual(refine(samples, { tone: 'light' }, [], []), [samples[3]])
  const reversed = [...all].reverse()
  assert.deepEqual(
    refine(reversed, { shape: 'tall', tone: 'light', fresh: true }, saved, seen),
    all
      .slice(40)
      .filter((a) => a.w / a.h < 0.8 && a.v[2] >= 0.66)
      .reverse(),
  )
})

test('studio recipes retain ordered selections through restore, fill empty slots and skip exclusions', () => {
  for (const e of edits) {
    const selected = [...e.ids].reverse()
    const recipe = openRecipe(selected, [], [])
    assert.deepEqual(recipe.ids, selected)
    assert.deepEqual(recipe.pinned, selected.slice(0, 2))
    assert.deepEqual(restoreRecipe(recipe, all), recipe)
    for (const [k, x] of recipe.axes.entries()) {
      const m = selected.reduce((sum, id) => sum + byId[id].v[k], 0) / 6
      assert.equal(x, Math.round(m * 100))
    }
  }
  const entry = edits[1],
    subset = entry.ids.slice(1, 4)
  const partial = openRecipe(subset, [], [])
  assert.deepEqual(partial.ids.slice(0, 3), subset)
  assert.equal(new Set(partial.ids).size, 6)
  const hidden = [entry.ids[2]],
    muted = [tags(byId[entry.ids[3]])[0]]
  const pool = eligible(all, hidden, muted)
  const filtered = openRecipe(entry.ids, hidden, muted)
  assert.equal(new Set(filtered.ids).size, 6)
  assert.ok(filtered.ids.every((id) => pool.includes(byId[id])))
  assert.deepEqual(
    filtered.ids.filter((id) => entry.ids.includes(id)),
    entry.ids.filter((id) => pool.includes(byId[id])),
  )
  assert.deepEqual(openRecipe(entry.ids, every, []).ids, [])
})

test('natural and square grids stay inside responsive bounds with no overlap or rank reversal', () => {
  assert.deepEqual(masonry([], 390), { height: 0, rects: [] })
  const epsilon = 1e-7
  for (const width of [280, 390, 599, 600, 768, 939, 940, 1131, 1440]) {
    for (const mode of ['natural', 'contact'] as const) {
      const { height, rects } = masonry(all, width, mode)
      assert.equal(rects.length, all.length)
      const columns = width < 600 ? 2 : width < 940 ? 3 : 4
      const gap = width < 600 ? 10 : 16
      assert.equal(new Set(rects.map((r) => r.left)).size, columns)
      const bottom = new Map<number, number>()
      for (const [i, r] of rects.entries()) {
        assert.ok(r.width > 0 && r.height > 0 && r.top >= 0 && r.left >= 0)
        assert.ok(r.left + r.width <= width + epsilon && r.top + r.height <= height + epsilon)
        assert.ok(
          Math.abs(r.height / r.width - (mode === 'contact' ? 1 : all[i].h / all[i].w)) < epsilon,
        )
        if (i) assert.ok(r.top >= rects[i - 1].top)
        if (i < columns) assert.equal(r.top, 0)
        const prior = bottom.get(r.left)
        if (prior !== undefined) assert.ok(Math.abs(r.top - prior - gap) < epsilon)
        for (const left of bottom.keys()) {
          if (left !== r.left) assert.ok(Math.abs(r.left - left) >= r.width + gap - epsilon)
        }
        bottom.set(r.left, r.top + r.height)
      }
      assert.ok(Math.abs(height - Math.max(...bottom.values())) < epsilon)
    }
  }
})

const noop = () => {}
function base(zh: boolean) {
  return {
    tools: { zh, open: noop, toggle: noop, saved: [] },
    hidden: [],
    muted: [],
    showEdit: noop,
    analyze: noop,
    save: noop,
    colors: noop,
    studio: noop,
  }
}
test('home and edit pages render in both languages without browser APIs or a profile', () => {
  for (const zh of [true, false]) {
    const common = base(zh),
      name = (e: (typeof edits)[number]) => (zh ? e.zh : e.en)
    const home = renderToStaticMarkup(
      createElement(Home, {
        ...common,
        start: noop,
        status: 'Test now',
        visit: noop,
        view: noop,
        positive: [],
        seen: [],
        resume: false,
      }),
    )
    const catalog = renderToStaticMarkup(createElement(Editions, common))
    const detail = renderToStaticMarkup(createElement(Editions, { ...common, entry: edits[0] }))
    assert.ok(home.includes('Test now'))
    assert.ok(home.includes(zh ? '选 3 张看推荐' : 'Pick 3 images'))
    for (const title of zh
      ? ['灵感特辑', '色彩漫游', '主题样图', '探索风格']
      : ['The edits', 'Color journeys', 'Image sets', 'Explore styles'])
      assert.ok(home.includes(title))
    assert.ok(home.includes(name(edits[0]).replaceAll('&', '&amp;')))
    for (const e of edits) assert.ok(catalog.includes(name(e).replaceAll('&', '&amp;')))
    for (const id of edits[0].ids) assert.ok(detail.includes('src="' + path(byId[id]) + '"'))
    for (const ink of edits[0].inks) assert.ok(detail.includes(ink.toUpperCase()))
    for (const text of zh
      ? ['整组存板', '调整搭配', '相似灵感', '分析这组']
      : ['Save as board', 'Remix set', 'More like this', 'Analyze set'])
      assert.ok(detail.includes(text))
    const empty = renderToStaticMarkup(
      createElement(Editions, { ...common, entry: edits[1], hidden: every }),
    )
    assert.ok(
      empty.includes(
        zh ? '没有更多符合隐藏设置的作品' : 'No other works match your visibility settings',
      ),
    )
  }
})

test('home includes all six scene covers and links back to an existing profile report', () => {
  for (const zh of [true, false]) {
    const html = renderToStaticMarkup(
      createElement(Home, {
        ...base(zh),
        start: noop,
        status: 'Continue',
        visit: noop,
        view: noop,
        positive: all.slice(0, 3),
        target: all[0].v,
        seen: [],
        resume: true,
        scene: noop,
        report: noop,
      }),
    )
    assert.ok(html.includes(zh ? '查看我的审美报告' : 'Read my taste report'))
    assert.ok(html.includes(zh ? '按领域探索' : 'Explore by category'))
    for (const scene of scenes) {
      assert.ok(html.includes(zh ? scene.zh : scene.en))
      assert.ok(html.includes(path(byId[scene.cover])))
    }
  }
})

test('home creative prompts use exact gallery works and respect exclusions', () => {
  const render = (hidden: string[]) =>
    renderToStaticMarkup(
      createElement(Home, {
        ...base(true),
        hidden,
        start: noop,
        status: '开始',
        visit: noop,
        view: noop,
        positive: [],
        seen: [],
        resume: false,
        create: noop,
        space: noop,
      }),
    )
  const html = render([])
  assert.match(html, /从一池睡莲开始/)
  assert.match(html, /从山峦到沙浪/)
  assert.ok(html.includes(path(byId.r135185)))
  const empty = render(['r135185', 'r136510'])
  assert.doesNotMatch(empty, /从一池睡莲开始|从山峦到沙浪/)
  assert.match(empty, /灵感策展/)
  assert.match(empty, /灵感漫游/)
})
