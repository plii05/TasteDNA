import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, tags, path } from '../lib/gallery'
import { visualIntent } from '../lib/visualIntent'
import { fuseVisual, visibleSource, type VisualSource } from '../lib/visualFusion'
import { fromGallery } from '../app/readVisual'
import { visualRank } from '../lib/reference'
import index from '../lib/reference-index.json'
require.extensions['.css'] = () => {}
const { default: Assistant, rainPrompt } =
  require('../app/Assistant') as typeof import('../app/Assistant')
const { MatchDetails, VisualControls } =
  require('../app/VisualMatch') as typeof import('../app/VisualMatch')
const noop = () => {}
const defaults = {
  hidden: [],
  muted: [],
  zh: true,
  positive: [],
  target: Array(8).fill(0.5),
  mode: 'balanced' as const,
  personal: false,
  mix: 50 as const,
}
const parse = (query: string) => visualIntent({ ...defaults, query })
const run = (query: string, extra: Partial<Parameters<typeof fuseVisual>[0]> = {}) =>
  fuseVisual({ ...defaults, intent: parse(query), ...extra })
const rain = rainPrompt[0]
const reference = fromGallery(byId.p4572)
const fixture = fromGallery(byId.r111654)
const local: VisualSource = { preview: 'data:image/jpeg;base64,LOCAL_PREVIEW', data: fixture.data }
test('text-only preserves every position, including both city rain prompts; irrelevant and empty terms never reveal a default grid', () => {
  for (const q of [rain, rainPrompt[1], '竖版的海边照片，不要人物', '莫奈', 'low saturation']) {
    const intent = parse(q),
      result = run(q)
    assert.deepEqual(result.works, intent.items.slice(0, 24))
    assert.equal(result.candidates, intent.items.length)
    result.works.forEach((a, i) =>
      assert.deepEqual(result.evidence.get(a.id), {
        text: i + 1,
        image: undefined,
        taste: undefined,
        beforeTaste: i + 1,
        place: i + 1,
      }),
    )
  }
  assert.equal(run(rain).works[0].id, 'a14802')
  for (const q of ['', '   ', '独角兽照片', 'thisisdubious']) assert.deepEqual(run(q).works, [])
  assert.deepEqual(run('thisisdubious', { source: local }).works, [])
  assert.deepEqual(run('横图 竖图', { source: local }).works, [])
})
test('an upload uses actual pixels and supports independent palette and layout queries, without any image or filename in evidence', () => {
  for (const mode of ['color', 'balanced', 'layout'] as const) {
    const result = run('', { source: local, mode })
    const expected = visualRank(local.data, index, mode).slice(0, 24)
    assert.deepEqual(
      result.works.map((a) => a.id),
      expected,
    )
    assert.deepEqual(result.weights, { text: 0, image: 1, taste: 0 })
    assert.ok(!JSON.stringify([...result.evidence]).includes('LOCAL_PREVIEW'))
    assert.equal(result.works[0].id, fixture.example!.id)
  }
  assert.notDeepEqual(
    run('', { source: local, mode: 'color' }).works,
    run('', { source: local, mode: 'layout' }).works,
  )
})
test('a gallery reference never recommends itself and blocked references are ignored before any signal is scored', () => {
  const id = reference.example!.id
  const gallery = run('', { source: reference })
  assert.equal(gallery.candidates, all.length - 1)
  assert.ok(!gallery.evidence.has(id))
  assert.equal(visibleSource(reference, [id], []), undefined)
  assert.equal(visibleSource(reference, [], tags(byId[id])), undefined)
  const withHidden = run(rain, {
    source: reference,
    hidden: [id],
    positive: [byId[id]],
    personal: true,
    target: byId[id].v,
  })
  assert.deepEqual(withHidden.evidence, run(rain, { hidden: [id] }).evidence)
  assert.equal(withHidden.source, undefined)
  assert.equal(withHidden.weights.taste, 0)
  assert.ok(!withHidden.evidence.has(id))
})
test('strict subjects and people exclusions survive every image mix; ranks and profile weights are computed on the same eligible works', () => {
  const q = '蓝色海边照片，不要人物'
  const base = run(q)
  const positive = base.works.slice(-4)
  const hidden = [base.works[0].id]
  const safe = base.works.filter((a) => !hidden.includes(a.id))
  const orders: string[] = []
  for (const mix of [25, 50, 75] as const) {
    const r = run(q, {
      source: fixture,
      personal: true,
      positive,
      target: positive[0].v,
      mix,
      hidden,
    })
    assert.equal(r.weights.taste, 0.18)
    assert.ok(Math.abs(r.weights.text + r.weights.image + 0.18 - 1) < 1e-9)
    assert.ok(Math.abs(r.weights.image - (0.82 * mix) / 100) < 1e-9)
    assert.ok(r.candidates > 6)
    assert.equal(r.candidates, base.candidates - 1)
    assert.ok(!r.evidence.has('p1029'))
    assert.ok(!r.evidence.has(hidden[0]))
    for (const [id, e] of r.evidence) {
      assert.ok(base.evidence.has(id))
      for (const rank of [e.text!, e.taste!, e.image!, e.place, e.beforeTaste])
        assert.ok(rank > 0 && rank <= r.candidates)
    }
    assert.equal(new Set(r.works).size, r.works.length)
    orders.push(r.works.map((a) => a.id).join(','))
  }
  assert.ok(safe.length > 0)
  assert.ok(new Set(orders).size > 1)
  assert.deepEqual(
    run(q, { positive, target: positive[0].v, personal: false }).evidence,
    base.evidence,
  )
  assert.ok(
    run(q, { positive, target: positive[0].v, personal: true }).works.some(
      (a, i) => a !== base.works[i],
    ),
  )
})
test('both locales explain image focus, actual channel ranks and weighted preference, and offer the next reference', () => {
  const results = run(rain, {
    source: reference,
    personal: true,
    positive: [all[3]],
    target: all[3].v,
  })
  for (const zh of [true, false]) {
    const html = renderToStaticMarkup(
      createElement(MatchDetails, {
        zh,
        art: results.works[0],
        results,
        useArt: noop,
        close: noop,
      }),
    )
    assert.ok(html.includes(zh ? '匹配依据' : 'Why this match'))
    assert.ok(html.includes(zh ? '用这张作参考' : 'Use this reference'))
    assert.ok(html.includes(path(reference.example!)))
    assert.ok(html.includes('41%') && html.includes('18%'))
    const controls = renderToStaticMarkup(
      createElement(VisualControls, {
        zh,
        results,
        changeMode: noop,
        changeMix: noop,
        solo: noop,
        hasText: true,
      }),
    )
    assert.ok(controls.includes(zh ? '只用参考图' : 'Use image only'))
    assert.equal((controls.match(/aria-pressed="true"/g) ?? []).length, 2)
  }
})
test('search is directly accessible to new visitors and never silently drops impossible constraints', () => {
  function view(query?: string) {
    return renderToStaticMarkup(
      createElement(Assistant, {
        mode: 'find',
        tools: { zh: true, saved: [], toggle: noop, open: noop },
        state: {
          zh: true,
          night: false,
          hidden: [],
          history: [],
          draft: null,
          done: null,
          boards: [],
        },
        session: { query },
        positive: [],
        target: defaults.target,
        patch: noop,
        visit: noop,
        start: noop,
        save: noop,
        create: noop,
        evaluate: noop,
      }),
    )
  }
  const html = view()
  for (const text of [
    '图文找图',
    '必须满足',
    '相似排序',
    '检索评测',
    '雨夜',
    '纽约雨景',
    '添加参考图',
    '用作参考',
    '匹配依据',
  ])
    assert.ok(html.includes(text), text)
  const empty = view('横图，竖图，不要人物')
  assert.ok(empty.includes('没有同时满足条件的作品'))
  assert.ok(empty.includes('可看'))
  assert.ok(!empty.includes('移除「人物」'))
  assert.ok(!empty.includes('class="as-grid"'))
})
