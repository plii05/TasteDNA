import test from 'node:test'
import assert from 'node:assert/strict'
import { all, byId } from '../lib/gallery'
import { createDoc, fromSeries, notes, parseMood, pics } from '../lib/moodProject'
import { designPaint, designTheme } from '../lib/designTheme'
import { moodStyle } from '../lib/moodStyle'

const initial = fromSeries(0, all, true)
const works = pics(initial).map((l) => byId[l.id])

test('subject, art direction and copy follow bilingual prompts without printing raw instructions', () => {
  const examples = [
    ['清冷 复古 旅行', 'Chilly vintage travel', '旅行剪影', 'Travel notes'],
    ['暖色 自然光 咖啡馆', 'Warm natural light café', '午后小憩', 'Café study'],
    ['低饱和 雨夜 城市', 'Muted city on a rainy night', '雨夜街景', 'Night scenes'],
    ['极简奶油色家居', 'Minimal cream interior', '家居一隅', 'Interiors'],
    ['海边 日落', 'coastal sunset', '海岸黄昏', 'Coastal dusk'],
    ['森林', 'forest', '森林笔记', 'Woodlands'],
    ['复古电影感城市', 'Vintage cinematic city', '城市片段', 'City studies'],
    ['蓝色极简建筑', 'Blue minimalist architecture', '建筑习作', 'Architecture'],
  ]
  for (const [query, en, caption, description] of examples) {
    const local = designTheme(query, works, true, 0)
    const translated = designTheme(en, works, false, 0)
    assert.ok(local.subtitle.startsWith(caption))
    assert.ok(translated.subtitle.startsWith(description))
    assert.equal(local.layout, translated.layout)
    assert.equal(local.paper, translated.paper)
    assert.ok(local.title.length <= 7 && translated.title.length <= 15)
    assert.notEqual(local.title, translated.title)
  }
  const copy = designTheme('不要森林 旅行 清冷 复古 私密备注', works, true, 0)
  assert.match(copy.subtitle, /旅行剪影.*清冷.*复古/)
  assert.ok(!JSON.stringify(copy).includes('私密备注'))
  assert.deepEqual(copy, designTheme('清冷 复古 旅行', works, true, 0))
})

test('alternate editions choose distinct headings and fit the images to actual layout geometry', () => {
  const variants = [0, 1, 2].map((i) => designTheme('旅行', works, true, i))
  assert.equal(new Set(variants.map((v) => v.title)).size, 3)
  assert.ok(new Set(variants.map((v) => v.layout)).size >= 2)
  const vertical = works.map((a) => ({ ...a, w: 400, h: 800 }))
  const wide = works.map((a) => ({ ...a, w: 800, h: 400 }))
  const plan = (selected: typeof works) => designTheme('architecture', selected, false, 0)
  assert.notDeepEqual(plan(vertical), plan(wide))
  for (const n of [0, 1, 3, 5, 7, 12]) {
    const items = all.slice(0, n)
    const { title, subtitle, layout, paper } = plan(items)
    assert.ok(parseMood(createDoc(items, title, subtitle, layout, paper)))
  }
  const fallback = designTheme('', works, true, 0)
  assert.ok(moodStyle(works, [], true).tags.some((tag) => fallback.subtitle.includes(tag)))
})

function luminance(hex: string) {
  const values = hex
    .slice(1)
    .match(/../g)!
    .map((component) => {
      const v = parseInt(component, 16) / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
  return values.reduce((n, v, i) => n + [0.2126, 0.7152, 0.0722][i] * v, 0)
}
function checkContrast(bg: string, ink: string) {
  const sorted = [luminance(bg), luminance(ink)].sort((a, b) => b - a)
  assert.ok((sorted[0] + 0.05) / (sorted[1] + 0.05) >= 4.5, bg + ' ' + ink)
}

test('tones are palette-driven, distinguishable, and readable on actual gallery samples', () => {
  const tones = ['warm', 'cool', 'auto', 'light', 'dark', 'muted', 'vivid'] as const
  const backgrounds = tones.map((t) => designPaint(initial, works, t).bg)
  assert.equal(new Set(backgrounds).size, tones.length)
  assert.equal(backgrounds[2], moodStyle(works, [], true).background)
  assert.notEqual(backgrounds[2], designPaint(initial, all.slice(-6)).bg)
  for (let i = 0; i < all.length; i += 6) {
    const group = all.slice(i, i + 6)
    const colors = tones.map((t) => {
      const doc = designPaint(initial, group, t)
      for (const n of notes(doc)) checkContrast(doc.bg, n.color)
      return doc.bg
    })
    const warmth = (hex: string) => parseInt(hex.slice(1, 3), 16) - parseInt(hex.slice(-2), 16)
    assert.ok(warmth(colors[0]) > warmth(colors[1]))
    assert.ok(luminance(colors[3]) > luminance(colors[4]))
  }
})

test('custom paper overrides the suggestion and preserves every locked layer and image', () => {
  const source = structuredClone(initial)
  notes(source)[0].locked = true
  const old = structuredClone(source)
  for (const bg of ['#000000', '#ffffff', '#757575', '#777777', '#0a2b4c', '#ee4488']) {
    const painted = designPaint(source, works, 'cool', bg)
    assert.equal(painted.bg, bg)
    assert.deepEqual(notes(painted)[0], notes(source)[0])
    checkContrast(bg, notes(painted)[1].color)
    assert.deepEqual(pics(painted), pics(source))
    assert.deepEqual(old, source)
  }
  assert.ok(parseMood(designPaint(initial, [], 'auto', 'bad css')))
})
