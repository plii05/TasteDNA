import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, tags } from '../lib/gallery'
import { contrast } from '../lib/brandEngine'
import { pics, notes, parseMood, readShelf } from '../lib/moodProject'
import { readSeries, seriesData, addSeries } from '../lib/creativeSeries'
import {
  autoFocus,
  blankBrief,
  matchesForBrief,
  canvas,
  localPlans,
  drafts,
  requestPlans,
  validateDirections,
} from '../lib/creativeBrief'
import {
  portraitLab,
  initialLab,
  baseline,
  commit,
  historyFor,
  restoreLab,
  inScope,
} from '../lib/portraitLab'
import type { AppState } from '../lib/archive'
require.extensions['.css'] = () => {}
const { default: PortraitLab } =
  require('../app/PortraitLab') as typeof import('../app/PortraitLab')
const { default: CreativePilot } =
  require('../app/CreativePilot') as typeof import('../app/CreativePilot')
const asset = all.slice(0, 4)
const allowed = new Set(all.map((a) => a.id))
const plans = localPlans(true, '光的样子', asset)
const data = { schema: 'design-1', provider: 'openai', plans }
const noop = () => {}
const state: AppState = {
  zh: true,
  night: false,
  history: [],
  hidden: [],
  boards: [
    { id: 'main', name: '收藏', ids: [asset[0].id, asset[1].id] },
    { id: 'idea', name: 'project', ids: [asset[2].id], projectOnly: true },
  ],
  draft: null,
  done: { cats: [], seed: 1, votes: [{ a: asset[0].id, b: asset[2].id, choice: 'a' }] },
}
test('all nine formats retain editable layers, legibility, crop and project round trips', () => {
  for (const format of ['poster', 'social', 'magazine'] as const)
    for (const zh of [true, false]) {
      const proposals = drafts(plans, asset, format)
      const docs = proposals.map((d) => canvas(d, zh))
      assert.equal(new Set(docs.map((d) => JSON.stringify(d.layers))).size, 3)
      docs.forEach((doc, i) => {
        assert.ok(parseMood(doc))
        assert.equal(notes(doc)[0].text, plans[i].title)
        assert.ok(notes(doc).every((n) => contrast(n.color, doc.bg) >= 4.5))
        assert.equal(pics(doc)[0].zoom, plans[i].zoom / 100)
        assert.equal(pics(doc)[0].fx, plans[i].focus_x / 100)
      })
      assert.deepEqual(readSeries(seriesData('Test', docs), allowed).docs, docs)
      assert.equal(addSeries(readShelf(null), 'Test', docs, allowed).list.length, 3)
    }
})
test('one image is sufficient and revisions affect only the edited draft', () => {
  const designs = drafts(plans, [asset[0]], 'poster')
  const old = JSON.stringify(designs)
  const edited = canvas(
    { ...designs[0], plan: { ...plans[0], title: '新标题', zoom: 165, focus_y: 92 } },
    true,
  )
  assert.equal(edited.title, '新标题')
  assert.equal(pics(edited)[0].fy, 0.92)
  assert.equal(JSON.stringify(designs), old)
  assert.equal(drafts(plans, [], 'social').length, 0)
  assert.ok(designs.every((d) => pics(canvas(d, true)).length === 1))
})
test('creative matching respects exclusions, empty and restricted pools and optional local reranking', () => {
  for (const zh of [true, false]) {
    const q = blankBrief(zh)
    const normal = matchesForBrief(q, all, zh)
    assert.ok(normal.items.length > 3)
    const kept = normal.items.slice(1, 8)
    const tuned = matchesForBrief(q, kept, zh, kept.at(-1)!.v)
    assert.deepEqual(new Set(tuned.items), new Set(kept))
    assert.equal(matchesForBrief('zzxxyy', all, zh).items.length, 0)
    assert.equal(matchesForBrief(q, [], zh).items.length, 0)
  }
})
test('malformed AI plans cannot enter the canvas', () => {
  assert.deepEqual(validateDirections(data, 'openai'), plans)
  for (const change of [
    { layout: 2 },
    { title: '' },
    { paper: 'red' },
    { zoom: 171 },
    { focus_x: -1 },
    { focus_y: 2.2 },
    { center: 0 },
    { serif: 'false' },
    { accent: 'url(x)' },
    { subtitle: 's'.repeat(101) },
  ]) {
    assert.throws(() =>
      validateDirections(
        { ...data, plans: [{ ...plans[0], ...change }, ...plans.slice(1)] },
        'openai',
      ),
    )
  }
  assert.throws(() => validateDirections(data, 'anthropic'))
  assert.throws(() => validateDirections({ ...data, plans: [] }, 'openai'))
})
test('creative request requires an account and opt-in and sends only text settings', async () => {
  const before = global.fetch
  let calls = 0
  try {
    global.fetch = async (url, opt) => {
      calls++
      assert.equal(url, '/api/v1/design-plans')
      assert.deepEqual(JSON.parse(String(opt?.body)), {
        brief: '海',
        format: 'poster',
        language: 'zh',
        provider: 'openai',
        consent: true,
      })
      assert.equal(new Headers(opt?.headers).get('X-Profile-Owner'), 'test')
      return Response.json(data)
    }
    const run = (owner: string, consent: boolean) =>
      requestPlans('海', 'poster', true, 'openai', owner, consent, new AbortController().signal)
    await assert.rejects(run('', true))
    await assert.rejects(run('test', false))
    assert.equal(calls, 0)
    assert.deepEqual(await run('test', true), plans)
    assert.equal(calls, 1)
  } finally {
    global.fetch = before
  }
})
test('positive quiz votes and preference boards deduplicate. private projects and hidden works stay out', () => {
  const { scope } = initialLab()
  const result = portraitLab(
    state,
    asset.map((a) => a.id),
    scope,
    baseline(),
  )
  assert.equal(result.saved, 2)
  assert.equal(result.voted, 1)
  assert.deepEqual(result.explicit, asset.slice(0, 2))
  assert.ok(result.recent.every((a) => !result.explicit.includes(a)))
  assert.equal(result.recentShare, 0)
  const hidden = portraitLab(
    { ...state, hidden: [asset[1].id], muted: [tags(asset[0])[0]] },
    asset.map((a) => a.id),
    scope,
    baseline(),
  )
  assert.equal(hidden.explicit.length, 0)
  assert.equal(hidden.ready, false)
  assert.deepEqual(hidden.preview, [])
})
test('views are opt-in, capped, recency weighted, and never inflate explicit support', () => {
  const ids = all.slice(0, 35).map((a) => a.id)
  const a = portraitLab(state, ids, initialLab().scope, baseline())
  const b = portraitLab(state, ids, initialLab().scope, { ...baseline(), recent: true })
  assert.equal(b.recent.length, 12)
  assert.equal(b.recent[0], byId[ids.at(-1)!])
  assert.ok(b.recentShare > 0 && b.recentShare <= 0.2)
  assert.deepEqual(
    a.rows.map((r) => r.reliability),
    b.rows.map((r) => r.reliability),
  )
  assert.notDeepEqual(a.values, b.values)
})
test('empty scopes stay neutral; sparse evidence shrinks, manual corrections are exact', () => {
  const scope = initialLab().scope
  const result = portraitLab({ ...state, boards: [], done: null }, [], scope, baseline())
  assert.deepEqual(result.values, Array(8).fill(0.5))
  assert.ok(result.rows.every((r) => r.mean === null && r.reliability === 0))
  const manual = baseline()
  manual.axes[1] = 0
  manual.axes[7] = 100
  const next = portraitLab(state, [], scope, manual)
  assert.equal(next.values[1], 0)
  assert.equal(next.values[7], 1)
  assert.ok(next.rows.every((r) => r.reliability >= 0 && r.reliability <= 1))
  assert.equal(next.rows[2].inferred, 0.5 + (next.rows[2].mean! - 0.5) / 3)
})
test('scopes match both domain and native aspect and never share manual overrides', () => {
  const s = initialLab(),
    v = baseline()
  v.axes[0] = 91
  const edited = commit(s, v)
  for (const use of ['poster', 'social', 'magazine'] as const) {
    const scope = { cat: asset[0].cat, use }
    assert.equal(historyFor({ ...edited, scope }).cursor, 0)
    const result = portraitLab(
      state,
      all.map((a) => a.id),
      scope,
      v,
    )
    assert.ok(
      [...result.preview, ...result.explicit, ...result.recent].every((a) => inScope(a, scope)),
    )
  }
  for (const a of all)
    assert.equal(
      (['poster', 'social', 'magazine'] as const).filter((use) => inScope(a, { cat: '', use }))
        .length,
      1,
    )
})
test('profile snapshots keep original plus ten edits, support branching and reject out-of-bounds values', () => {
  let lab = initialLab()
  const draft = baseline()
  for (let i = 0; i < 16; i++) {
    draft.axes[3] = i
    lab = commit(lab, draft)
  }
  assert.equal(historyFor(lab).steps.length, 11)
  assert.equal(historyFor(lab).steps[0].axes[3], null)
  assert.equal(historyFor(lab).steps[1].axes[3], 6)
  const old = restoreLab(lab, 2)
  const branch = commit(old, { ...baseline(), recent: true })
  assert.equal(historyFor(branch).steps.length, 4)
  assert.equal(restoreLab(branch, -1), branch)
  assert.equal(commit(branch, { ...baseline(), axes: [999] }), branch)
})
test('both languages render controls, opt-in stays absent from offline builds', () => {
  for (const zh of [true, false]) {
    const props = { zh, pool: asset, images: [], allowed, message: '', close: noop, store: noop }
    const html = renderToStaticMarkup(createElement(CreativePilot, props))
    assert.ok(html.includes(zh ? '本机生成三款' : 'Create locally'))
    assert.ok(!html.includes('OpenAI'))
    const cloud = renderToStaticMarkup(
      createElement(CreativePilot, { ...props, owner: 'test', provider: 'anthropic' }),
    )
    assert.ok(cloud.includes('Anthropic') && cloud.includes('disabled'))
    const profile = renderToStaticMarkup(
      createElement(PortraitLab, {
        state: { ...state, zh },
        opened: [],
        lab: initialLab(),
        set: noop,
        create: noop,
        apply: noop,
        open: noop,
      }),
    )
    assert.equal(profile.match(/type="range"/g)?.length, 8)
    assert.ok(profile.includes(zh ? '带入 AI 辅助创作' : 'Use for design'))
  }
})
test('all gallery images have a bounded contrast focus and every creative preset supports a one-click draft', () => {
  for (const a of all) {
    const { focus_x, focus_y } = autoFocus(a)
    for (const n of [focus_x, focus_y]) assert.ok(Number.isInteger(n) && n >= 20 && n <= 80)
  }
  for (const q of [
    '森林 柔光',
    '咖啡店',
    '城市 雨夜',
    '花卉',
    'Forest soft light',
    'Café',
    'City rainy night',
    'Flowers',
  ]) {
    const zh = /\p{Script=Han}/u.test(q)
    const result = matchesForBrief(q, all, zh)
    assert.ok(result.items.length >= 3)
    const options = localPlans(zh, result.terms.join(' '), result.items)
    assert.equal(new Set(options.map((o) => o.title)).size, 3)
    assert.equal(validateDirections({ ...data, plans: options }, 'openai').length, 3)
  }
})
