import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { all } from '../lib/gallery'
import { samplePhotos } from '../lib/photoShelf'
import { formats, cropArea, measurementSummary, requestCritique } from '../lib/advisorLens'
import { emptyJournal } from '../lib/campJournal'
import { visualAxes } from '../lib/insightSignals'
require.extensions['.css'] = () => {}
const Advisor = (require('../app/Advisor') as typeof import('../app/Advisor')).default
const noop = () => {}
const demo = samplePhotos((ids) => ids)[0]
const basic = {
  items: all,
  tools: { open: noop, toggle: noop, zh: true, saved: [] },
  history: [],
  journal: emptyJournal(),
  likes: [],
  session: {},
  update: noop,
  visit: noop,
  save: noop,
  login: noop,
}
const render = (overrides: Partial<Parameters<typeof Advisor>[0]> = {}) =>
  renderToStaticMarkup(createElement(Advisor, { ...basic, ...overrides }))

test('Static advisor shows a labeled sample, critique, export and next lesson with no cloud prompt', () => {
  const ui = render()
  assert.match(ui, /AI 审美顾问/)
  assert.match(ui, /正在看公开样片/)
  assert.match(ui, /导出点评卡/)
  assert.match(ui, /去练第 /)
  assert.doesNotMatch(ui, /OpenAI|发送给/)
  assert.match(render({ tools: { ...basic.tools, zh: false } }), /Try a sample/)
  assert.match(render({ items: [] }), /选一张照片开始/)
  assert.doesNotMatch(render({ items: all.filter((a) => a.id !== 'n61032') }), /n61032.webp/)
})

test('Cloud requires configured site and a signed-in owner, then remains unchecked', () => {
  assert.match(render({ cloud: true }), /登录后使用/)
  assert.doesNotMatch(render({ cloud: true }), /发送给 OpenAI/)
  const html = render({ cloud: true, owner: 'secretOwner' })
  assert.match(html, /发送给 OpenAI/)
  assert.match(html, /我同意发送/)
  assert.doesNotMatch(html, /secretOwner|checked=""/)
})

test('Only visual measurements may enter the optional cloud summary and no fetch before opt-in', async () => {
  const values = visualAxes([demo.visual])
  const stats = measurementSummary(values, true)
  assert.doesNotMatch(stats, /local-|data:|http:|\.webp/)
  assert.ok(stats.includes('饱和度 ' + values[0]))
  const signal = new AbortController().signal
  for (const [who, allow] of [
    ['abc', false],
    ['', true],
  ] as const) {
    await assert.rejects(
      requestCritique(demo, values, 'light', true, who, '', signal, allow),
      /invalid/,
    )
  }
})

test('Framing stays within landscape, portrait, square and extreme image bounds', () => {
  for (const [w, h] of [
    [800, 534],
    [1, 1500],
    [1080, 1920],
    [120, 120],
    [500, 1],
  ])
    for (const format of formats)
      for (const position of [-5, 0, 35, 50, 100, 300]) {
        const area = cropArea(w, h, format, position)
        assert.ok(area.x >= 0 && area.y >= 0 && area.width >= 1 && area.height >= 1)
        assert.ok(area.x + area.width <= w && area.y + area.height <= h)
        assert.ok(area.width === w || area.height === h)
      }
  assert.deepEqual(cropArea(800, 534, '1:1', 50), { x: 133, y: 0, width: 534, height: 534 })
})

test('Vision lab retains local comparisons offline and asks for provider-specific consent only when configured', () => {
  const offline = render()
  assert.match(offline, /多模态视觉分析/)
  assert.match(offline, /本机图像比较/)
  assert.match(offline, /本版本继续提供本机比较/)
  assert.doesNotMatch(offline, /发送并生成报告|Anthropic/)
  const guest = render({ vision: 'anthropic' })
  assert.match(guest, /登录后使用.*Anthropic/)
  assert.doesNotMatch(guest, /发送并生成报告/)
  const member = render({ vision: 'anthropic', owner: 'private-owner', target: Array(8).fill(0.5) })
  assert.match(member, /附上我的八维审美偏好/)
  assert.match(member, /允许服务端将本次报告缓存/)
  assert.match(member, /我有权提交这些图片/)
  assert.match(member, /disabled="".*发送并生成报告/)
  assert.doesNotMatch(member, /private-owner|checked=""/)
  assert.match(render({ tools: { ...basic.tools, zh: false } }), /Multimodal vision lab/)
})
