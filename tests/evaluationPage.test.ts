import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all, path, byId } from '../lib/gallery'
import { profile, type Vote } from '../lib/engine'
import report from '../lib/benchmark.json'
require.extensions['.css'] = () => {}
const Evaluation = (require('../app/Evaluation') as typeof import('../app/Evaluation')).default

function page(mine: boolean, zh: boolean, votes: Vote[] = [], logged = false) {
  return renderToStaticMarkup(
    createElement(Evaluation, {
      mine,
      initialPane: 'compare',
      zh,
      votes,
      positive: votes.map((v) => byId[v.a]),
      hidden: [],
      muted: [],
      target: profile(all, votes, [], []),
      chooseMine: () => {},
      start: () => {},
      status: 'Start test',
      open: () => {},
      activity: logged ? { owner: 'test', revision: 1 } : undefined,
    }),
  )
}
test('simulation shows six methods and the exact fixed example, distinct from personal activity', () => {
  const zh = page(false, true),
    en = page(false, false)
  const spec = report.cohorts.all[20]
  for (const html of [zh, en]) {
    assert.equal((html.match(/<img /g) ?? []).length, 10)
    for (const id of spec.example.top.pair) assert.ok(html.includes('src="' + path(byId[id]) + '"'))
    assert.ok(html.includes(spec.models.pair.ndcg.toFixed(4)))
    assert.ok(html.includes(spec.models.pair.ci.low.toFixed(4)))
    assert.doesNotMatch(html, /bt-launch|Start test/)
  }
  assert.ok(
    zh.includes(
      `从 ${report.sampling.heldOut} 张未参与答题的作品中选出最喜欢的 ${report.sampling.relevant} 张`,
    ),
  )
  assert.ok(en.includes(`${report.sampling.relevant} of ${report.sampling.heldOut} held-out works`))
  assert.match(zh, /模拟实验/)
  assert.match(en, /Simulation/)
})
test('personal tab distinguishes a blank profile, local answers, and self-hosted activity', () => {
  const empty = page(true, true)
  assert.match(empty, /Start test/)
  assert.doesNotMatch(empty, /bt-launch|模拟实验|答题回放|我的推荐互动/)
  const votes = Array.from({ length: 20 }, (_, i) => ({
    a: all[2 * i].id,
    b: all[2 * i + 1].id,
    choice: 'a' as const,
  }))
  const local = page(true, true, votes)
  assert.match(local, /bt-launch/)
  assert.match(local, /答题回放/)
  assert.doesNotMatch(local, /模拟实验|我的推荐互动/)
  const hosted = page(true, true, votes, true)
  assert.match(hosted, /我的推荐互动/)
  assert.doesNotMatch(hosted, /模拟实验/)
})
