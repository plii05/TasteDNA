import test from 'node:test'
import assert from 'node:assert/strict'
import { refineText } from '../lib/refineText'
import { visualIntent } from '../lib/visualIntent'

const rain = '低饱和、清冷、有电影感的城市雨夜'
const read = (query: string) => visualIntent({ query, zh: true, hidden: [], muted: [] })
const keys = (query: string) =>
  read(query)
    .chips.map((c) => (c.negative ? '-' : '') + c.id)
    .sort()
const apply = (query: string, message: string, zh = true) => {
  const result = refineText(query, message, zh)
  assert.equal(result.issue, undefined, message + ' ' + result.unknown.join(', '))
  assert.deepEqual(result.unknown, [])
  return result
}

test('relative refinements are repeatable, bilingual ranking requests without new hard tone cutoffs', () => {
  for (const [cn, en, n, sign] of [
    ['再冷一点', 'A bit cooler', 1, -1],
    ['再暖些', 'Warmer', 1, 1],
    ['亮一点', 'Brighter', 2, 1],
    ['再暗一些', 'Darker', 2, -1],
    ['更简洁', 'Simpler', 3, -1],
    ['更鲜艳一点', 'More vivid', 0, 1],
    ['低饱和', 'Less saturated', 0, -1],
    ['更安静', 'Calmer', 7, -1],
    ['更有活力', 'More energetic', 7, 1],
  ] as const) {
    for (const q of [apply(rain, cn), apply(rain, en, false)]) {
      assert.deepEqual(q.axes, { [n]: sign })
      assert.deepEqual(new Set(read(q.query).items), new Set(read(rain).items))
      assert.deepEqual(apply(q.query, cn).axes, q.axes)
    }
  }
  assert.deepEqual(apply('', 'lighter and cooler').axes, { 1: -1, 2: 1 })
})

test('changing a direction removes contradictory positives and preserves other requirements and exclusions', () => {
  const old = rain + '，不要人物'
  const changed = apply(old, '保留构图，换成暖色')
  assert.equal(changed.keep, 'layout')
  assert.equal(changed.index, undefined)
  assert.deepEqual(changed.axes, { 1: 1 })
  assert.deepEqual(
    keys(changed.query),
    keys(old).filter((k) => k !== 'chilly'),
  )
  const vivid = apply(changed.query, 'more vivid, please', false)
  assert.deepEqual(
    keys(vivid.query),
    keys(changed.query).filter((k) => k !== 'mutedTone'),
  )
  const phone = apply(vivid.query, '更适合做手机壁纸')
  assert.deepEqual(keys(phone.query), [...keys(vivid.query), 'phone'].sort())
  assert.ok(read(phone.query).items.length)
  assert.ok(read(phone.query).items.every((a) => read('手机壁纸 不要人物').items.includes(a)))
})

test('replacing layout and medium never turns an earlier exclusion into a positive', () => {
  const next = apply(
    'Desktop wallpaper, landscape, city photos without people',
    'for a phone wallpaper, illustration',
    false,
  )
  assert.deepEqual(keys(next.query), ['-people', 'city', 'illustration', 'phone'])
  assert.deepEqual(keys(apply('海边，人物', '不要人物，再亮一点').query), ['-people', 'beach'])
  assert.deepEqual(keys(apply('森林 不要红色', '更安静，不要人物').query), [
    '-people',
    '-red',
    'forest',
  ])
  assert.deepEqual(keys(apply('竖图，不要人物', '桌面壁纸').query), ['-people', 'desktop'])
  assert.deepEqual(keys(apply('城市', 'No people and brighter').query), ['-people', 'city'])
  assert.deepEqual(apply('城市', 'No people and brighter').axes, { 2: 1 })
})

test('references support explicit result numbers, focus and image-only sessions', () => {
  for (const [message, number, keep] of [
    ['以第 2 张为参考', 2, 'balanced'],
    ['像第二张一样', 2, 'balanced'],
    ['like #3', 3, 'balanced'],
    ['保留第二十四张的配色', 24, 'color'],
    ['Keep the composition of the second image and make it warmer', 2, 'layout'],
    ['keep colors', undefined, 'color'],
    ['Keep #2’s layout', 2, 'layout'],
    ['给我看第2张类似的', 2, 'balanced'],
    ['构图不变', undefined, 'layout'],
    ['Use #2 as reference', 2, 'balanced'],
    ['像第一张那样的配色', 1, 'color'],
    ['use the 11th image', 11, 'balanced'],
  ] as const) {
    const r = apply('', message)
    assert.equal(r.index, number, message)
    assert.equal(r.keep, keep, message)
    assert.equal(r.query, '')
  }
})

test('unsupported turns, unknown exclusions, ambiguous references and conflicting instructions never mutate a query', () => {
  for (const [query, message, issue] of [
    ['森林', '暖一点，不要独角兽', 'unknown'],
    ['城市', '不要第2张', 'unknown'],
    ['夜景', '像第0张一样', 'unknown'],
    ['森林', 'warmer, no Eiffel tower', 'unknown'],
    ['城市', '换成鲸鱼星球', 'unknown'],
    ['城市', 'keep layout, no unicorns', 'unknown'],
    ['城市', '参考第1张和第2张', 'conflict'],
    ['城市 不要人物', '有人物', 'conflict'],
    ['城市 不要竖图', '手机壁纸', 'conflict'],
    ['城市 不要暖色', '更暖一些', 'conflict'],
    ['城市', '不要暖色，暖色', 'conflict'],
    ['城市', 'cooler and warmer', 'conflict'],
    ['城市', '横图，竖图', 'conflict'],
    ['城市', '暖'.repeat(181), 'long'],
  ] as const) {
    const r = refineText(query, message, true)
    assert.equal(r.issue, issue, message)
    assert.equal(r.query, query)
    assert.equal(r.keep, undefined)
    assert.equal(r.index, undefined)
    assert.deepEqual(r.axes, {})
  }
})
