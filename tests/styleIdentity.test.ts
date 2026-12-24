import assert from 'node:assert/strict'
import test from 'node:test'
import { byId } from '../lib/gallery'
import { signals } from '../lib/insightSignals'
import { samplePhotos } from '../lib/photoShelf'
import { styleIdentity } from '../lib/styleIdentity'
import catalogue from '../lib/reference-index.json'

const photos = samplePhotos((ids) => ids)
const sample = signals(photos)
const neutral = { ...sample, axes: [50, 50, 50, 50, 50] }

test('a style needs an actual selection, valid color evidence and five finite percentiles', () => {
  for (const empty of [
    signals([]),
    { ...sample, palette: [] },
    { ...sample, axes: [50, 50] },
    { ...sample, axes: [50, 50, 50, NaN, 50] },
    { ...sample, axes: [50, 50, 50, 101, 50] },
    { ...sample, palette: [{ ...sample.palette[0], hex: 'private caption' }] },
    { ...sample, palette: [{ ...sample.palette[0], share: 0 }] },
  ])
    assert.equal(styleIdentity(empty, true), null)
})

test('the public sample keeps the report palette, percentile gap, format counts and light direction', () => {
  const before = structuredClone(sample)
  const zh = styleIdentity(sample, true)!
  const en = styleIdentity(sample, false)!
  assert.equal(zh.name, '雾蓝漫游')
  assert.equal(zh.english, 'Mist Blue Wanderings')
  assert.equal(en.name, zh.english)
  assert.deepEqual(zh.keywords, ['蓝灰', '明暗错落', '偏冷色调', '横向取景'])
  assert.match(zh.statement, /蓝灰与浅灰/)
  assert.match(zh.clues[0].body, /12 张.+36%/)
  assert.match(zh.clues[1].body, /低 12 个百分位点/)
  assert.match(zh.clues[2].body, /横幅 7 张、竖幅 5 张，画面右侧更亮/)
  assert.match(zh.prompt, /窗/)
  assert.deepEqual(
    en.clues.map((c) => c.axis),
    [-1, 4, -1],
  )
  assert.match(en.clues[0].body, /36%.+12 photos/)
  assert.match(en.clues[1].body, /12 percentile points below/)
  assert.match(en.clues[2].body, /7 landscape, 5 portrait.+on the right/)
  assert.deepEqual(sample, before)
  assert.deepEqual(styleIdentity(signals(photos.slice().reverse()), true), zh)
})

test('changes in color and in the strongest axis independently affect the title', () => {
  const names = new Set<string>(),
    shoots = new Set<string>()
  for (let i = 0; i < 5; i++) {
    for (const x of [40, 60]) {
      const axes = neutral.axes.map((n, j) => (j === i ? x : n))
      const id = styleIdentity({ ...neutral, axes }, true)!
      assert.equal(id.clues[1].axis, i)
      assert.match(id.clues[1].body, x < 50 ? /低 10/ : /高 10/)
      assert.match(id.name, /^雾蓝/)
      names.add(id.name)
      shoots.add(id.prompt)
    }
  }
  assert.equal(names.size, 10)
  assert.equal(shoots.size, 10)
  const red = styleIdentity(
    { ...sample, palette: [{ hex: '#ff0000', share: 1, ids: ['test'] }] },
    true,
  )!
  assert.equal(red.name, '绯红漫游')
  assert.match(red.clues[0].body, /1 张.+100%/)
  assert.doesNotMatch(red.statement, /浅灰|蓝灰/)
})

test('a near-gray palette does not get a warmth tag from the gallery distribution alone', () => {
  const gray = styleIdentity(
    { ...neutral, palette: [{ hex: '#aaaaaa', share: 1, ids: ['a'] }], axes: [50, 0, 62, 50, 50] },
    true,
  )!
  assert.equal(gray.clues[1].axis, 2)
  assert.doesNotMatch(JSON.stringify(gray), /偏冷|偏暖|清晨/)
})

test('a central range of ranks falls back to framing and handles ties', () => {
  const endings = ['长卷', '长笺', '方寸', '随笔']
  const groups = [
    { landscape: ['a', 'b'], portrait: [], square: [] },
    { landscape: [], portrait: ['a', 'b'], square: [] },
    { landscape: [], portrait: [], square: ['a', 'b'] },
    { landscape: ['a'], portrait: ['b'], square: [] },
  ]
  groups.forEach((formats, i) => {
    const s = { ...neutral, count: 2, formats }
    assert.equal(styleIdentity(s, true)?.name, '雾蓝' + endings[i])
    assert.equal(
      styleIdentity({ ...s, axes: [50, 50, 41, 50, 50] }, true)?.name,
      '雾蓝' + endings[i],
    )
    assert.match(styleIdentity(s, false)!.clues[1].body, /at the gallery midpoint/)
  })
})

test('identifiers, private titles and photo data never enter the bilingual copy', () => {
  const renamed = photos.map((p, i) => ({
    ...p,
    id: 'secret-id-' + i,
    album: 'secret album',
    label: 'secret label',
    src: 'secret image',
  }))
  for (const zh of [true, false]) {
    const copy = styleIdentity(signals(renamed), zh)
    assert.deepEqual(copy, styleIdentity(sample, zh))
    assert.doesNotMatch(JSON.stringify(copy), /secret|local-sample-|data:image/)
  }
})

test('each gallery image yields a short bilingual title, four different tags, three clues and an exercise', () => {
  const names = new Set<string>()
  for (const [id, visual] of Object.entries(catalogue)) {
    const { w, h } = byId[id]
    const selection = signals([{ ...photos[0], id, visual, w, h }])
    const zh = styleIdentity(selection, true)!
    const en = styleIdentity(selection, false)!
    assert.ok(zh.name.length >= 4 && zh.name.length <= 6)
    assert.equal(en.name, zh.english)
    assert.ok(en.name.length <= 26)
    assert.doesNotMatch(JSON.stringify(en), /\p{Script=Han}/u)
    assert.match(en.clues[0].body, /1 photo\./)
    for (const result of [zh, en]) {
      assert.equal(new Set(result.keywords).size, 4)
      assert.equal(result.keywords.length, 4)
      assert.equal(result.clues.length, 3)
      assert.ok(result.statement && result.prompt)
    }
    names.add(zh.name)
  }
  assert.ok(names.size > 50)
})
