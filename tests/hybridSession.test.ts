import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, byId, tags } from '../lib/gallery'
import { methods } from '../lib/hybrid'
import { visualIntent } from '../lib/visualIntent'
import { atTen } from '../lib/searchMetrics'
import { searchFrame, startFrame, galleryReference, advise } from '../lib/advisorSearch'
import {
  learn,
  measures,
  record,
  report,
  replay,
  schedule,
  nextBatch,
  reward,
  type Round,
} from '../lib/sessionRank'
require.extensions['.css'] = () => {}
const { default: SessionLab } = require('../app/SessionLab') as typeof import('../app/SessionLab')
const { TextMethods, TextEvidence } =
  require('../app/TextMethods') as typeof import('../app/TextMethods')
const ctx = { zh: true, hidden: [all[0].id], muted: [], positive: [all[1]], target: all[1].v }
const query = '低饱和、清冷、有电影感的城市雨夜'
test('all search modes preserve exclusions, conflicts, and the identical eligible set', () => {
  for (const query of [
    '安静的蓝色海边照片，不要人物',
    'minimal forest without people',
    '竖图 横图',
    'unicornxyz',
    '莫奈',
    '复古 海报',
  ]) {
    const input = { ...ctx, query, muted: [tags(all[0])[0]] }
    const baseline = visualIntent(input)
      .items.map((a) => a.id)
      .sort()
    for (const method of methods) {
      const result = visualIntent({ ...input, method })
      assert.deepEqual(result.items.map((a) => a.id).sort(), baseline)
      assert.ok(
        result.items.every((a) => !tags(a).includes(input.muted[0]) && !ctx.hidden.includes(a.id)),
      )
      if (['竖图 横图', 'unicornxyz'].includes(query)) assert.equal(result.items.length, 0)
    }
  }
})
test('hybrid rank channels are finite, normalized and inspectable in both languages', () => {
  const results = searchFrame({ ...startFrame(query), method: 'hybrid' }, ctx)
  const info = results.breakdown!
  assert.ok(results.works.length > 1)
  assert.ok(Math.abs(Object.values(info.weights).reduce((s, n) => s + n, 0) - 1) < 1e-9)
  for (const row of info.rows.values()) assert.ok(Number.isFinite(row.score) && row.score > 0)
  for (const zh of [true, false]) {
    const html = renderToStaticMarkup(
      createElement(TextMethods, { zh, method: 'hybrid', results, choose() {} }),
    )
    assert.ok(html.includes(zh ? '关键词' : 'Keywords'))
    assert.ok(html.includes('aria-pressed="true"'))
    assert.ok(
      renderToStaticMarkup(
        createElement(TextEvidence, { zh, results, id: results.works[0].id }),
      ).includes('#'),
    )
  }
})
test('no contrast falls back to the original order; follow-up preserves the method and excludes the reference', () => {
  const original = visualIntent({ ...ctx, query: '竖图' })
  const attempt = visualIntent({ ...ctx, query: '竖图', method: 'vector' })
  assert.deepEqual(attempt.items, original.items)
  assert.equal(attempt.breakdown?.weights.vector, 0)
  const frame = {
    ...startFrame(query),
    method: 'hybrid' as const,
    source: galleryReference(byId.a14802),
  }
  const r = searchFrame(frame, ctx)
  assert.ok(r.works.length && !r.evidence.has('a14802'))
  const next = advise(frame, '再亮一点', r, true)
  assert.equal(next.issue, undefined)
  assert.equal(next.frame.method, 'hybrid')
})
test('Recall@10 and NDCG include misses and reject duplicate rankings', () => {
  const m = atTen(['a', 'b', 'c'], ['b', 'd'])
  assert.equal(m.recall, 0.5)
  assert.ok(Math.abs(m.ndcg - 1 / (Math.log2(3) + 1)) < 1e-9)
  assert.throws(() => atTen(['a', 'a'], ['a']))
  assert.equal(atTen([], ['a']).ndcg, 0)
})
const first = () => nextBatch(all, [], 'warmup')
test('paired schedule balances both arms, rounds never repeat even on a duplicate input', () => {
  for (const chance of [0, 0.9]) {
    const order = schedule(() => chance)
    assert.equal(order[0], 'warmup')
    assert.equal(order.filter((a) => a === 'B').length, 3)
    const past: Round[] = []
    for (const arm of order) {
      const r = nextBatch([all[0], ...all], past, arm)
      past.push(record(r, r.picks[0].art.id, 'more'))
    }
    assert.equal(new Set(past.flatMap((r) => r.picks.map((p) => p.art.id))).size, 42)
    assert.equal(nextBatch(all, past, 'B').picks.length, 0)
  }
})
test('only actions train. explicit reactions override a save, undo restores it and unsave removes it', () => {
  const id = all[0].id,
    r = record(first(), id, 'view')
  assert.equal(record(r, id, 'view'), r)
  assert.equal(record(r, 'absent', 'open'), r)
  assert.equal(learn([r])(all[0]).prediction, 0)
  const saved = record(r, id, 'save'),
    rejected = record(saved, id, 'less')
  assert.ok(learn([saved])(all[0]).prediction > 0)
  assert.ok(learn([rejected])(all[0]).prediction < 0)
  assert.equal(reward(record(rejected, id, 'less').picks[0]), 1)
  assert.equal(reward(record(saved, id, 'unsave').picks[0]), 0)
  assert.equal(reward(record(saved, id, 'skip').picks[0]), -0.12)
  assert.equal(measures([r]).negatives, 0)
})
test('adaptive ranking learns from prior rounds without changing the base ordering or the current slate', () => {
  const r = record(first(), all[0].id, 'less')
  const a = nextBatch(all, [r], 'A'),
    b = nextBatch(all, [r], 'B')
  assert.deepEqual(
    a.picks.map((p) => p.art),
    all.slice(6, 12),
  )
  assert.notDeepEqual(
    a.picks.map((p) => p.art.id),
    b.picks.map((p) => p.art.id),
  )
  assert.deepEqual(b, nextBatch(all, [r], 'B'))
  assert.ok(
    b.picks.every((p) => p.before <= 72 && Number.isFinite(p.exploration) && p.exploration > 0),
  )
  assert.deepEqual(
    r.picks.map((p) => p.art),
    all.slice(0, 6),
  )
})
test('net saves can occur without opens, arm counts omit warm-up and export has no item data', () => {
  let r = nextBatch(all, [], 'B')
  for (const a of ['open', 'open', 'save'] as const) r = record(r, all[0].id, a)
  r = record(r, all[1].id, 'save')
  r = record(r, all[2].id, 'skip')
  const stats = report([r], all.length)
  assert.equal(stats.total.views, 3)
  assert.equal(stats.B.opens, 1)
  assert.equal(stats.B.saves, 2)
  assert.equal(stats.B.fromOpen, 1)
  assert.equal(stats.B.openAndSaveRate, 1)
  assert.equal(stats.A.openRate, null)
  assert.equal(stats.B.skipRate, 1 / 3)
  assert.equal(report([record(first(), all[0].id, 'view')], 6).A.views, 0)
  const json = JSON.stringify(stats)
  for (const token of [all[0].id, all[0].credit, 'http', 'prediction', 'palette', '"art"', '"id"'])
    assert.ok(!json.includes(token))
})
test('replay compares the same viewed subset and reports no score for uninformative batches', () => {
  const r = record(record(nextBatch(all, [], 'B'), all[0].id, 'more'), all[1].id, 'view')
  assert.equal(replay([first()]).adaptive, null)
  const result = replay([{ arm: 'B', picks: r.picks.slice().reverse() }])
  assert.equal(result.compared, 1)
  assert.equal(result.base, 1)
  assert.ok(result.adaptive! < 1)
})
test('session renders six distinguishable cards and a local export with both languages', () => {
  for (const zh of [true, false]) {
    const html = renderToStaticMarkup(
      createElement(SessionLab, {
        pool: all,
        exit() {},
        tools: { zh, saved: [], toggle() {}, open() {} },
      }),
    )
    assert.equal(html.match(/data-pulse-id=/g)?.length, 6)
    assert.ok(html.includes(zh ? '导出汇总 JSON' : 'Export totals'))
    assert.ok(html.includes(zh ? '少看' : 'Less'))
  }
})
