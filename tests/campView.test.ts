import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all } from '../lib/gallery'
import { answerIndex } from '../lib/campPlan'
import { changeAnswer, newRound, submit, type Round } from '../lib/campJournal'

require.extensions['.css'] = () => {}
const Camp = (require('../app/Camp') as typeof import('../app/Camp')).default
const noop = () => {}
const now = new Date(2026, 9, 10, 13).getTime()
const first = newRound(all, [], [], 'balance', 0)!
const render = (
  r?: Round,
  zh = true,
  items = all,
  status: 'local' | 'blocked' | 'conflict' = 'local',
) =>
  renderToStaticMarkup(
    createElement(Camp, {
      tools: { zh, open: noop, toggle: noop, saved: [] },
      items,
      likes: [],
      seen: [],
      today: now,
      journal: { version: 1, runs: r ? [r] : [] },
      status,
      replace: noop,
      atlas: noop,
      save: noop,
    }),
  )

test('A newcomer can pick immediately without seeing the answer key or a simulated record', () => {
  const html = render()
  assert.match(html, /七日审美训练营/)
  assert.match(html, /今天完成 0 课/)
  assert.match(html, /偏好选图 A/)
  assert.doesNotMatch(html, /选择答案 A|判断正确|导出结营卡/)
  assert.match(render(undefined, false), /Choose image B/)
})

test('Resuming after a pick shows a new pair and no prefilled judgment', () => {
  const picked = submit(first, 0, first.plan[0].pick[0], now)
  const html = render(picked)
  assert.match(html, /选择答案 A/)
  assert.match(html, /重新选图/)
  assert.doesNotMatch(html, /判断正确|答案是|导出结营卡/)
  assert.match(render(picked, false), /Choose answer B/)
})

test('A finished report includes escaped notes, the seven picks and real practice days', () => {
  let r = first
  for (const [i, d] of r.plan.entries()) {
    r = submit(r, i, d.pick[0], now)
    r = submit(r, i, d.quiz[answerIndex(d)], now)
  }
  const html = render({ ...changeAnswer(r, 0, { note: '<i>光</i>' }), focus: 7 })
  assert.match(html, /今天完成 7 课 · 已练习 1 天/)
  assert.match(html, /七道辨析题全部答对/)
  assert.match(html, /&lt;i&gt;光&lt;\/i&gt;/)
  assert.match(html, /导出结营卡/)
  assert.match(html, /存入灵感板/)
  for (const a of r.answers) assert.ok(html.includes(a.pick!))
})

test('Hidden work cannot leak via a saved course thumbnail and empty libraries offer recovery', () => {
  const id = first.plan[0].pick[0]
  const html = render(
    first,
    true,
    all.filter((a) => a.id !== id),
  )
  assert.match(html, /更换受影响的课程/)
  assert.ok(!html.includes(id))
  assert.match(render(undefined, false, []), /Too few contrasting works/)
})

test('Storage conflicts and unavailable storage show recovery guidance in both languages', () => {
  assert.match(render(first, true, all, 'conflict'), /其他页面修改了训练记录/)
  assert.match(render(first, false, all, 'blocked'), /Storage unavailable/)
})
